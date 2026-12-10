import { createHash, randomBytes } from 'crypto'
import { safeStorage, shell } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import type { AddressInfo } from 'net'
import { dirname, join } from 'path'
import {
  parseGoogleCalendarEvents,
  type GoogleCalendarEventItem
} from '@shared/googleCalendar'
import type { GoogleAuthStatus, ScheduleItem } from '@shared/types'

declare const __GOOGLE_OAUTH_CLIENT_ID__: string | undefined
declare const __GOOGLE_OAUTH_CLIENT_SECRET__: string | undefined

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke'
const GOOGLE_CALENDAR_EVENTS_API =
  'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const OAUTH_SCOPES = 'https://www.googleapis.com/auth/calendar.readonly openid email'
const LOGIN_TIMEOUT_MS = 3 * 60_000

interface StoredGoogleToken {
  refreshToken: string
  accessToken?: string
  expiresAtMs?: number
  email: string | null
}

interface PersistedTokenEnvelope {
  encrypted: boolean
  payload: string
}

function getOAuthCredentials(): { clientId: string; clientSecret: string } {
  const buildId =
    typeof __GOOGLE_OAUTH_CLIENT_ID__ === 'string' ? __GOOGLE_OAUTH_CLIENT_ID__ : ''
  const buildSecret =
    typeof __GOOGLE_OAUTH_CLIENT_SECRET__ === 'string' ? __GOOGLE_OAUTH_CLIENT_SECRET__ : ''
  return {
    clientId: (process.env.GOOGLE_OAUTH_CLIENT_ID || buildId).trim(),
    clientSecret: (process.env.GOOGLE_OAUTH_CLIENT_SECRET || buildSecret).trim()
  }
}

function toBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = toBase64Url(randomBytes(32))
  const challenge = toBase64Url(createHash('sha256').update(verifier).digest())
  return { verifier, challenge }
}

function decodeEmailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null
  try {
    const parts = idToken.split('.')
    if (parts.length < 2) return null
    const json = Buffer.from(parts[1], 'base64url').toString('utf-8')
    const parsed = JSON.parse(json) as { email?: unknown }
    return typeof parsed.email === 'string' ? parsed.email : null
  } catch {
    return null
  }
}

function renderCallbackHtml(ok: boolean, message: string): string {
  const accent = ok ? '#4ade80' : '#f87171'
  const title = ok ? '🎄 TinyTree 구글 캘린더 연결 완료!' : '⚠️ 구글 로그인 실패'
  return `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <title>TinyTree</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #0f172a;
        color: #f8fafc;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      }
      .card {
        max-width: 380px;
        padding: 28px 24px;
        border-radius: 14px;
        background: #1e293b;
        border: 2px solid ${accent};
        text-align: center;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
      }
      h1 { margin: 0 0 10px; font-size: 18px; color: ${accent}; }
      p { margin: 0; font-size: 13.5px; line-height: 1.5; color: #cbd5e1; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${title}</h1>
      <p>${message}</p>
    </div>
  </body>
</html>`
}

export class GoogleCalendarAuth {
  private readonly tokenFilePath: string
  private activeServer: Server | null = null
  private activeLoginReject: ((reason?: unknown) => void) | null = null
  private authGeneration = 0

  constructor(userDataDir: string) {
    this.tokenFilePath = join(userDataDir, 'google-oauth.json')
  }

  private readToken(): StoredGoogleToken | null {
    try {
      if (!existsSync(this.tokenFilePath)) return null
      const raw = readFileSync(this.tokenFilePath, 'utf-8')
      const envelope = JSON.parse(raw) as Partial<PersistedTokenEnvelope>
      if (typeof envelope.payload !== 'string') return null

      let decodedJson: string
      if (envelope.encrypted) {
        if (!safeStorage.isEncryptionAvailable()) return null
        decodedJson = safeStorage.decryptString(Buffer.from(envelope.payload, 'base64'))
      } else {
        decodedJson = envelope.payload
      }

      const parsed = JSON.parse(decodedJson) as Partial<StoredGoogleToken>
      if (typeof parsed.refreshToken !== 'string' || !parsed.refreshToken) return null
      return {
        refreshToken: parsed.refreshToken,
        accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : undefined,
        expiresAtMs: typeof parsed.expiresAtMs === 'number' ? parsed.expiresAtMs : undefined,
        email: typeof parsed.email === 'string' ? parsed.email : null
      }
    } catch {
      return null
    }
  }

  private writeToken(token: StoredGoogleToken): void {
    const serialized = JSON.stringify(token)
    let envelope: PersistedTokenEnvelope
    try {
      if (safeStorage.isEncryptionAvailable()) {
        envelope = {
          encrypted: true,
          payload: safeStorage.encryptString(serialized).toString('base64')
        }
      } else {
        envelope = { encrypted: false, payload: serialized }
      }
    } catch {
      envelope = { encrypted: false, payload: serialized }
    }
    mkdirSync(dirname(this.tokenFilePath), { recursive: true })
    writeFileSync(this.tokenFilePath, JSON.stringify(envelope, null, 2), 'utf-8')
  }

  private clearToken(): void {
    try {
      if (existsSync(this.tokenFilePath)) {
        rmSync(this.tokenFilePath, { force: true })
      }
    } catch {
      // ignore disk cleanup errors
    }
  }

  getStatus(): GoogleAuthStatus {
    const { clientId } = getOAuthCredentials()
    const token = this.readToken()
    return {
      configured: Boolean(clientId),
      connected: Boolean(clientId && token?.refreshToken),
      email: token?.email ?? null
    }
  }

  private closeActiveServer(): void {
    if (this.activeServer) {
      try {
        this.activeServer.close()
        this.activeServer.closeAllConnections?.()
      } catch {
        // ignore
      }
      this.activeServer = null
    }
    if (this.activeLoginReject) {
      const reject = this.activeLoginReject
      this.activeLoginReject = null
      reject(new Error('CANCELLED'))
    }
  }

  cancelSignIn(): void {
    this.authGeneration += 1
    this.closeActiveServer()
  }

  dispose(): void {
    this.cancelSignIn()
  }

  async signIn(): Promise<{ ok: boolean; status?: GoogleAuthStatus; error?: string }> {
    const { clientId, clientSecret } = getOAuthCredentials()
    if (!clientId) {
      return {
        ok: false,
        error: '구글 로그인 설정이 아직 준비되지 않았어요. 아래 .ics 주소로도 연동할 수 있어요'
      }
    }

    // Cancel any previous in-flight login attempt cleanly
    this.closeActiveServer()
    const myGen = ++this.authGeneration

    const { verifier, challenge } = createPkcePair()
    const state = toBase64Url(randomBytes(24))

    let redirectUri = ''
    const codePromise = new Promise<string>((resolve, reject) => {
      let settled = false
      const finish = (fn: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        this.activeLoginReject = null
        if (this.activeServer) {
          try {
            this.activeServer.close()
            this.activeServer.closeAllConnections?.()
          } catch {
            // ignore
          }
          this.activeServer = null
        }
        fn()
      }

      this.activeLoginReject = (err) => finish(() => reject(err))

      const timeout = setTimeout(() => {
        finish(() => reject(new Error('TIMEOUT')))
      }, LOGIN_TIMEOUT_MS)

      const server = createServer((req: IncomingMessage, res: ServerResponse) => {
        let reqUrl: URL
        try {
          reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1')
        } catch {
          res.writeHead(400, { Connection: 'close' })
          res.end('Bad Request')
          return
        }

        if (reqUrl.pathname !== '/oauth2callback') {
          res.writeHead(404, { Connection: 'close' })
          res.end('Not found')
          return
        }

        const returnedState = reqUrl.searchParams.get('state')
        const errorParam = reqUrl.searchParams.get('error')
        const code = reqUrl.searchParams.get('code')

        if (errorParam) {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            Connection: 'close'
          })
          res.end(
            renderCallbackHtml(
              false,
              '로그인이 취소되었거나 권한 승인이 거부되었어요. 이 창을 닫고 다시 시도해 주세요.'
            )
          )
          finish(() => reject(new Error(`OAUTH_ERROR:${errorParam}`)))
          return
        }

        if (!code || returnedState !== state) {
          res.writeHead(400, {
            'Content-Type': 'text/html; charset=utf-8',
            Connection: 'close'
          })
          res.end(
            renderCallbackHtml(
              false,
              '보안 검증에 실패했어요. 이 창을 닫고 TinyTree에서 다시 시도해 주세요.'
            )
          )
          finish(() => reject(new Error('INVALID_STATE')))
          return
        }

        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          Connection: 'close'
        })
        res.end(
          renderCallbackHtml(
            true,
            '구글 캘린더가 TinyTree와 연결되었어요! 이제 이 브라우저 창을 닫으셔도 됩니다.'
          )
        )
        finish(() => resolve(code))
      })

      this.activeServer = server
      server.on('error', (err) => finish(() => reject(err)))
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo | null
        if (!addr) {
          finish(() => reject(new Error('LISTEN_FAILED')))
          return
        }
        redirectUri = `http://127.0.0.1:${addr.port}/oauth2callback`
        const authUrl = new URL(GOOGLE_AUTH_ENDPOINT)
        authUrl.searchParams.set('client_id', clientId)
        authUrl.searchParams.set('redirect_uri', redirectUri)
        authUrl.searchParams.set('response_type', 'code')
        authUrl.searchParams.set('scope', OAUTH_SCOPES)
        authUrl.searchParams.set('access_type', 'offline')
        authUrl.searchParams.set('prompt', 'consent')
        authUrl.searchParams.set('code_challenge', challenge)
        authUrl.searchParams.set('code_challenge_method', 'S256')
        authUrl.searchParams.set('state', state)

        void shell.openExternal(authUrl.toString())
      })
    })

    try {
      const code = await codePromise
      const body = new URLSearchParams({
        client_id: clientId,
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri
      })
      if (clientSecret) {
        body.set('client_secret', clientSecret)
      }

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 12_000)
      let tokenRes: Response
      try {
        tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
          signal: controller.signal
        })
      } finally {
        clearTimeout(timer)
      }

      if (myGen !== this.authGeneration) {
        return { ok: false, error: '구글 로그인이 취소되었어요' }
      }

      const tokenData = (await tokenRes.json().catch(() => ({}))) as {
        access_token?: string
        refresh_token?: string
        expires_in?: number
        id_token?: string
        error?: string
      }

      if (!tokenRes.ok || !tokenData.access_token) {
        return {
          ok: false,
          error: '구글 인증 토큰 발급에 실패했어요. 잠시 후 다시 시도해 주세요'
        }
      }

      const existing = this.readToken()
      const refreshToken = tokenData.refresh_token ?? existing?.refreshToken
      if (!refreshToken) {
        return {
          ok: false,
          error: '로그인 갱신 토큰을 받지 못했어요. 다시 로그인해 주세요'
        }
      }

      const email = decodeEmailFromIdToken(tokenData.id_token) ?? existing?.email ?? null
      const expiresAtMs = Date.now() + Math.max(60, (tokenData.expires_in ?? 3600) - 60) * 1000
      this.writeToken({
        refreshToken,
        accessToken: tokenData.access_token,
        expiresAtMs,
        email
      })

      return { ok: true, status: this.getStatus() }
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg === 'TIMEOUT') {
        return { ok: false, error: '로그인 시간이 초과되었어요. 다시 시도해 주세요' }
      }
      if (msg === 'CANCELLED' || msg.startsWith('OAUTH_ERROR:access_denied')) {
        return { ok: false, error: '구글 로그인이 취소되었어요' }
      }
      if (msg === 'INVALID_STATE') {
        return { ok: false, error: '로그인 보안 검증이 만료되었어요. 다시 시도해 주세요' }
      }
      if (msg.startsWith('OAUTH_ERROR:')) {
        return {
          ok: false,
          error: '회사 계정 정책으로 외부 앱 로그인이 제한되었을 수 있어요'
        }
      }
      return { ok: false, error: '구글 로그인에 실패했어요. 인터넷 연결을 확인해 주세요' }
    }
  }

  async signOut(): Promise<GoogleAuthStatus> {
    this.authGeneration += 1
    this.closeActiveServer()
    const token = this.readToken()
    this.clearToken()
    if (token?.refreshToken) {
      try {
        await fetch(
          `${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(token.refreshToken)}`,
          { method: 'POST' }
        )
      } catch {
        // Best-effort revoke
      }
    }
    return this.getStatus()
  }

  private async getValidAccessToken(
    forceRefresh = false
  ): Promise<
    { ok: true; accessToken: string; fromCache: boolean } | { ok: false; authExpired: boolean; error: string }
  > {
    const { clientId, clientSecret } = getOAuthCredentials()
    const token = this.readToken()
    if (!clientId || !token?.refreshToken) {
      return { ok: false, authExpired: true, error: '구글 계정에 로그인되어 있지 않아요' }
    }

    if (!forceRefresh && token.accessToken && token.expiresAtMs && Date.now() < token.expiresAtMs) {
      return { ok: true, accessToken: token.accessToken, fromCache: true }
    }

    const myGen = this.authGeneration
    try {
      const body = new URLSearchParams({
        client_id: clientId,
        refresh_token: token.refreshToken,
        grant_type: 'refresh_token'
      })
      if (clientSecret) {
        body.set('client_secret', clientSecret)
      }

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 10_000)
      let res: Response
      try {
        res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
          signal: controller.signal
        })
      } finally {
        clearTimeout(timer)
      }

      const data = (await res.json().catch(() => ({}))) as {
        access_token?: string
        expires_in?: number
        error?: string
      }

      if (!res.ok || !data.access_token) {
        if (data.error === 'invalid_grant' || res.status === 400 || res.status === 401) {
          this.clearToken()
          return {
            ok: false,
            authExpired: true,
            error: '구글 로그인이 만료되었어요. 다시 로그인해 주세요'
          }
        }
        return {
          ok: false,
          authExpired: false,
          error: '구글 인증을 갱신할 수 없어요. 잠시 후 자동으로 다시 시도해요'
        }
      }

      if (myGen === this.authGeneration) {
        const expiresAtMs = Date.now() + Math.max(60, (data.expires_in ?? 3600) - 60) * 1000
        this.writeToken({
          ...token,
          accessToken: data.access_token,
          expiresAtMs
        })
      }
      return { ok: true, accessToken: data.access_token, fromCache: false }
    } catch {
      // Preserve stored refresh token on transient offline/network failures
      return {
        ok: false,
        authExpired: false,
        error: '네트워크 연결을 확인해 주세요 (연결되면 자동 동기화돼요)'
      }
    }
  }

  async fetchTodayEvents(
    alertMinutesBefore = 10
  ): Promise<{ ok: boolean; items?: ScheduleItem[]; authExpired?: boolean; error?: string }> {
    let auth = await this.getValidAccessToken(false)
    if (!auth.ok) {
      return { ok: false, authExpired: auth.authExpired, error: auth.error }
    }

    const now = new Date()
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
    const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)

    const url = new URL(GOOGLE_CALENDAR_EVENTS_API)
    url.searchParams.set('singleEvents', 'true')
    url.searchParams.set('orderBy', 'startTime')
    url.searchParams.set('timeMin', dayStart.toISOString())
    url.searchParams.set('timeMax', dayEnd.toISOString())
    url.searchParams.set('maxResults', '100')

    const callEventsApi = async (accessToken: string): Promise<Response> => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 10_000)
      try {
        return await fetch(url.toString(), {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json'
          },
          signal: controller.signal
        })
      } finally {
        clearTimeout(timer)
      }
    }

    try {
      let res = await callEventsApi(auth.accessToken)

      // If a cached access token returned 401 (e.g. after sleep/wake), refresh once and retry
      if (res.status === 401 && auth.fromCache) {
        auth = await this.getValidAccessToken(true)
        if (!auth.ok) {
          return { ok: false, authExpired: auth.authExpired, error: auth.error }
        }
        res = await callEventsApi(auth.accessToken)
      }

      if (res.status === 401) {
        this.clearToken()
        return {
          ok: false,
          authExpired: true,
          error: '구글 로그인이 만료되었어요. 다시 로그인해 주세요'
        }
      }
      if (!res.ok) {
        return {
          ok: false,
          error: `구글 캘린더를 불러올 수 없어요 (HTTP ${res.status})`
        }
      }

      const data = (await res.json()) as { items?: GoogleCalendarEventItem[] }
      const parsed = parseGoogleCalendarEvents(
        Array.isArray(data.items) ? data.items : [],
        now,
        alertMinutesBefore
      )
      return { ok: true, items: parsed }
    } catch {
      return {
        ok: false,
        error: '구글 캘린더 서버에 연결할 수 없어요 (인터넷 복구 시 자동 동기화돼요)'
      }
    }
  }
}
