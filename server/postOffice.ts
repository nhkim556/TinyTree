import { createHash, timingSafeEqual } from 'crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { dirname } from 'path'
import { URL } from 'url'
import { WebSocket, WebSocketServer } from 'ws'
import {
  ANONYMOUS_BROADCAST_TARGET,
  ANONYMOUS_SENDER_CODE,
  getAnonymousPreset,
  isValidMailboxCode,
  isValidMailboxSecret,
  isValidStamp,
  normalizeMailboxCode
} from '../src/shared/mailboxCode'
import type { Letter, PostOfficeServerEvent } from '../src/shared/types'
import type { FirestorePersistence } from './firestoreStore'
import {
  formatKstDate,
  renderStatsHtml,
  sanitizePlatform,
  TelemetryTracker
} from './telemetry'

export interface PostOfficeOptions {
  dataFilePath?: string
  /** Minimum ms between anonymous cheer broadcasts per sender/IP (default: 10 min) */
  anonymousCooldownMs?: number
  /** Max direct letters per sender or IP inside the direct-letter window (default: 20 per 10 min) */
  maxDirectLettersPerWindow?: number
  directLetterWindowMs?: number
  /** Max inbox reads per IP per minute (default: 60) */
  maxInboxReadsPerMinute?: number
  /** Max WebSocket connections per mailbox code (default: 5) */
  maxSocketsPerCode?: number
  /** Max WebSocket connections per IP (default: 20) */
  maxSocketsPerIp?: number
  /** Optional admin key required to view /api/stats and /stats dashboard */
  statsAdminKey?: string
  /** Optional GCP Firestore persistence adapter for Cloud Run durability */
  firestore?: FirestorePersistence
}

export interface PostOfficeInstance {
  server: Server
  wss: WebSocketServer
  start: (port?: number, host?: string) => Promise<{ port: number; url: string; wsUrl: string }>
  close: () => Promise<void>
  getLetterCount: () => number
}

const MAX_BODY_BYTES = 16 * 1024
const DEFAULT_ANONYMOUS_COOLDOWN_MS = 10 * 60 * 1000
const DEFAULT_DIRECT_WINDOW_MS = 10 * 60 * 1000
const DEFAULT_MAX_DIRECT_PER_WINDOW = 20
const DEFAULT_MAX_INBOX_READS_PER_MIN = 60
const DEFAULT_MAX_SOCKETS_PER_CODE = 5
const DEFAULT_MAX_SOCKETS_PER_IP = 20
const MAX_ANONYMOUS_HISTORY = 20
const MAX_TOTAL_LETTERS = 5_000
const MAX_LETTERS_PER_INBOX = 200
const WS_AUTH_GRACE_MS = 3_000

interface StoredAnonymousBroadcast {
  senderCode: string
  letter: Letter
}

class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>()

  public checkAndRecord(key: string, maxRequests: number, windowMs: number, nowMs = Date.now()): boolean {
    const cutoff = nowMs - windowMs
    const prev = this.hits.get(key)
    const active = prev ? prev.filter((ts) => ts > cutoff) : []
    if (active.length >= maxRequests) {
      this.hits.set(key, active)
      return false
    }
    active.push(nowMs)
    this.hits.set(key, active)
    // Prune stale keys periodically to keep memory bounded
    if (this.hits.size > 4_000) {
      for (const [k, list] of this.hits.entries()) {
        if (list.length === 0 || list[list.length - 1] <= cutoff) {
          this.hits.delete(k)
        }
      }
    }
    return true
  }
}

function hashSecret(rawSecret: string): string {
  return createHash('sha256').update(rawSecret.trim()).digest('hex')
}

function hashesEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex')
  const b = Buffer.from(bHex, 'hex')
  if (a.length !== b.length || a.length === 0) return false
  return timingSafeEqual(a, b)
}

function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const parts = forwarded
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    if (parts.length > 0) {
      return parts[parts.length - 1]
    }
  }
  return req.socket.remoteAddress ?? 'unknown'
}

function extractRequestSecret(req: IncomingMessage, body?: Record<string, unknown>): string | null {
  const headerVal = req.headers['x-mailbox-secret']
  const fromHeader = typeof headerVal === 'string' ? headerVal.trim() : ''
  if (isValidMailboxSecret(fromHeader)) return fromHeader
  const fromBody = body && typeof body.secret === 'string' ? body.secret.trim() : ''
  if (isValidMailboxSecret(fromBody)) return fromBody
  return null
}

function setSecurityAndCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Mailbox-Secret')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  setSecurityAndCorsHeaders(res)
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let total = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8')
        const parsed = raw ? JSON.parse(raw) : {}
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          reject(new Error('Invalid JSON object'))
          return
        }
        resolve(parsed as Record<string, unknown>)
      } catch {
        reject(new Error('Invalid JSON'))
      }
    })
    req.on('error', reject)
  })
}

export function createPostOfficeServer(options: PostOfficeOptions = {}): PostOfficeInstance {
  const letters: Letter[] = []
  const anonymousBroadcasts: StoredAnonymousBroadcast[] = []
  const mailboxSecretHashes = new Map<string, string>()
  const lastAnonymousByCode = new Map<string, number>()
  const lastAnonymousByIp = new Map<string, number>()
  const socketsByCode = new Map<string, Set<WebSocket>>()
  const authenticatedDesktopSockets = new Map<string, Set<WebSocket>>()
  const socketsByIp = new Map<string, Set<WebSocket>>()

  const directLimiter = new SlidingWindowLimiter()
  const inboxLimiter = new SlidingWindowLimiter()
  const telemetry = new TelemetryTracker()

  const anonymousCooldownMs = options.anonymousCooldownMs ?? DEFAULT_ANONYMOUS_COOLDOWN_MS
  const maxDirectPerWindow = options.maxDirectLettersPerWindow ?? DEFAULT_MAX_DIRECT_PER_WINDOW
  const directWindowMs = options.directLetterWindowMs ?? DEFAULT_DIRECT_WINDOW_MS
  const maxInboxReadsPerMin = options.maxInboxReadsPerMinute ?? DEFAULT_MAX_INBOX_READS_PER_MIN
  const maxSocketsPerCode = options.maxSocketsPerCode ?? DEFAULT_MAX_SOCKETS_PER_CODE
  const maxSocketsPerIp = options.maxSocketsPerIp ?? DEFAULT_MAX_SOCKETS_PER_IP
  const statsAdminKeyHash = options.statsAdminKey?.trim()
    ? hashSecret(options.statsAdminKey.trim())
    : null
  const firestore = options.firestore

  const verifyStatsAdmin = (req: IncomingMessage, reqUrl: URL): boolean => {
    if (!statsAdminKeyHash) return false
    const authHeader = req.headers.authorization
    const bearer =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : ''
    const headerKey =
      typeof req.headers['x-admin-key'] === 'string' ? req.headers['x-admin-key'].trim() : ''
    const queryKey = reqUrl.searchParams.get('key')?.trim() ?? ''
    const presented = bearer || headerKey || queryKey
    if (!presented) return false
    return hashesEqual(statsAdminKeyHash, hashSecret(presented))
  }

  const trackDevice = (
    code: string,
    meta?: { appVersion?: unknown; platform?: unknown }
  ): void => {
    const { record, shouldPersist } = telemetry.recordActivity(code, meta)
    if (record && shouldPersist && firestore?.saveDevice) {
      void firestore.saveDevice(record).catch((err) => {
        telemetry.markPersistFailed(record.codeHash)
        console.warn('[PostOffice] Firestore saveDevice failed:', err)
      })
    }
  }

  // Load persisted letters from local file if configured (fallback when Firestore is not used)
  if (!firestore && options.dataFilePath && existsSync(options.dataFilePath)) {
    try {
      const raw = readFileSync(options.dataFilePath, 'utf-8')
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        letters.push(...(parsed as Letter[]))
      }
    } catch {
      // Ignore corrupt file and start clean
    }
  }

  const persistFile = (): void => {
    if (firestore || !options.dataFilePath) return
    mkdirSync(dirname(options.dataFilePath), { recursive: true })
    writeFileSync(options.dataFilePath, JSON.stringify(letters, null, 2), 'utf-8')
  }

  /**
   * Claim-on-first-use mailbox ownership check:
   * - If `code` already has a registered secret hash, the caller MUST provide a matching secret.
   * - If `code` is unclaimed and the caller provides a valid secret, claim and persist its SHA-256 hash.
   * - If `code` is unclaimed and no secret is provided, allow cleanly for legacy/upgrade compatibility.
   */
  const verifyOrClaimMailbox = (code: string, presentedSecret: string | null): boolean => {
    const existingHash = mailboxSecretHashes.get(code)
    if (existingHash) {
      if (!presentedSecret) return false
      return hashesEqual(existingHash, hashSecret(presentedSecret))
    }
    if (presentedSecret) {
      const nextHash = hashSecret(presentedSecret)
      mailboxSecretHashes.set(code, nextHash)
      if (firestore?.saveMailboxSecret) {
        void firestore.saveMailboxSecret(code, nextHash).catch((err) => {
          console.warn('[PostOffice] Firestore saveMailboxSecret failed:', err)
        })
      }
    }
    return true
  }

  const pruneLettersIfNeeded = (recipientCode: string): void => {
    // Enforce per-inbox cap
    let inboxCount = 0
    for (const l of letters) {
      if (l.toCode === recipientCode) inboxCount += 1
    }
    if (inboxCount > MAX_LETTERS_PER_INBOX) {
      let toDrop = inboxCount - MAX_LETTERS_PER_INBOX
      for (let i = 0; i < letters.length && toDrop > 0; ) {
        if (letters[i].toCode === recipientCode) {
          letters.splice(i, 1)
          toDrop -= 1
        } else {
          i += 1
        }
      }
    }
    // Enforce global memory cap
    if (letters.length > MAX_TOTAL_LETTERS) {
      letters.splice(0, letters.length - MAX_TOTAL_LETTERS)
    }
  }

  const pushToCode = (code: string, event: PostOfficeServerEvent): void => {
    const sockets = socketsByCode.get(code)
    if (!sockets) return
    const encoded = JSON.stringify(event)
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encoded)
      }
    }
  }

  const broadcastAnonymous = (senderCode: string, letter: Letter): number => {
    const encoded = JSON.stringify({ type: 'letter:new', letter } satisfies PostOfficeServerEvent)
    let recipientCount = 0
    for (const [code, sockets] of socketsByCode.entries()) {
      if (code === senderCode) continue
      let deliveredToUser = false
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(encoded)
          deliveredToUser = true
        }
      }
      if (deliveredToUser) recipientCount += 1
    }
    return recipientCount
  }

  const buildInboxForCode = (code: string, includeAnonymous: boolean): Letter[] => {
    const directInbox = letters.filter((l) => l.toCode === code)
    const anonInbox = includeAnonymous
      ? anonymousBroadcasts
          .filter((entry) => entry.senderCode !== code)
          .map((entry) => entry.letter)
      : []
    return [...directInbox, ...anonInbox].sort(
      (a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime()
    )
  }

  const server = createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      setSecurityAndCorsHeaders(res)
      res.statusCode = 204
      res.end()
      return
    }

    const reqUrl = new URL(req.url ?? '/', 'http://localhost')
    const pathname = reqUrl.pathname
    const clientIp = getClientIp(req)

    if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      sendJson(res, 200, {
        service: 'TinyTree PostOffice',
        ok: true,
        clients: socketsByCode.size,
        letters: letters.length,
        anonymousLetters: anonymousBroadcasts.length
      })
      return
    }

    // Admin-only anonymous usage statistics (JSON API + zero-JS HTML dashboard)
    if (req.method === 'GET' && (pathname === '/api/stats' || pathname === '/stats')) {
      if (!inboxLimiter.checkAndRecord(`stats:${clientIp}`, 30, 60_000)) {
        sendJson(res, 429, { error: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요' })
        return
      }
      if (!statsAdminKeyHash) {
        sendJson(res, 503, { error: 'STATS_ADMIN_KEY 환경변수가 설정되지 않았습니다' })
        return
      }
      if (!verifyStatsAdmin(req, reqUrl)) {
        sendJson(res, 401, { error: '관리자 키가 올바르지 않습니다' })
        return
      }
      const snap = telemetry.buildSnapshot(authenticatedDesktopSockets.size)
      if (pathname === '/api/stats') {
        sendJson(res, 200, {
          ...snap,
          letters: letters.length,
          anonymousLetters: anonymousBroadcasts.length
        })
        return
      }
      const html = renderStatsHtml(snap, {
        letters: letters.length,
        anonymousLetters: anonymousBroadcasts.length
      })
      res.statusCode = 200
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; img-src data:"
      )
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Frame-Options', 'DENY')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Cache-Control', 'no-store')
      res.end(html)
      return
    }

    // Authenticated inbox sync (POST body keeps secret out of URL logs and works cleanly with CORS)
    if (req.method === 'POST' && pathname === '/api/inbox') {
      if (!inboxLimiter.checkAndRecord(`inbox:${clientIp}`, maxInboxReadsPerMin, 60_000)) {
        sendJson(res, 429, { error: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요' })
        return
      }
      try {
        const body = await readJsonBody(req)
        const code = normalizeMailboxCode(String(body.code ?? ''))
        const includeAnonymous = body.includeAnonymous !== false
        if (!isValidMailboxCode(code)) {
          sendJson(res, 400, { error: '유효한 우체통 코드가 필요합니다 (예: TREE-4K9M)' })
          return
        }
        const secret = extractRequestSecret(req, body)
        if (!verifyOrClaimMailbox(code, secret)) {
          sendJson(res, 403, { error: '우체통 인증 정보가 일치하지 않아요' })
          return
        }
        if (secret) {
          trackDevice(code, { appVersion: body.appVersion, platform: body.platform })
        }
        sendJson(res, 200, { letters: buildInboxForCode(code, includeAnonymous) })
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : '요청을 처리할 수 없습니다'
        })
      }
      return
    }

    // Legacy/GET inbox endpoint (protected once mailbox is claimed with a secret)
    if (req.method === 'GET' && pathname === '/api/letters') {
      if (!inboxLimiter.checkAndRecord(`inbox:${clientIp}`, maxInboxReadsPerMin, 60_000)) {
        sendJson(res, 429, { error: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요' })
        return
      }
      const code = normalizeMailboxCode(reqUrl.searchParams.get('code') ?? '')
      const includeAnonymous = reqUrl.searchParams.get('includeAnonymous') !== 'false'
      if (!isValidMailboxCode(code)) {
        sendJson(res, 400, { error: '유효한 우체통 코드가 필요합니다 (예: TREE-4K9M)' })
        return
      }
      const secret = extractRequestSecret(req)
      if (!verifyOrClaimMailbox(code, secret)) {
        sendJson(res, 403, { error: '우체통 인증 정보가 일치하지 않아요' })
        return
      }
      sendJson(res, 200, { letters: buildInboxForCode(code, includeAnonymous) })
      return
    }

    if (req.method === 'POST' && pathname === '/api/letters/anonymous') {
      try {
        const body = await readJsonBody(req)
        const fromCode = normalizeMailboxCode(String(body.fromCode ?? ''))
        const presetId = String(body.presetId ?? '').trim()

        if (!isValidMailboxCode(fromCode)) {
          sendJson(res, 400, { error: '보내는 우체통 코드 형식이 올바르지 않아요' })
          return
        }

        const secret = extractRequestSecret(req, body)
        if (!verifyOrClaimMailbox(fromCode, secret)) {
          sendJson(res, 403, { error: '보내는 우체통 인증 정보가 일치하지 않아요' })
          return
        }

        // Strict server-side preset lookup prevents arbitrary text injection
        const preset = getAnonymousPreset(presetId)
        if (!preset) {
          sendJson(res, 400, { error: '허용된 응원 문구를 선택해 주세요' })
          return
        }

        const nowMs = Date.now()
        const prevCodeMs = lastAnonymousByCode.get(fromCode)
        const prevIpMs = lastAnonymousByIp.get(clientIp)
        const latestPrev = Math.max(prevCodeMs ?? 0, prevIpMs ?? 0)
        if (latestPrev > 0 && nowMs - latestPrev < anonymousCooldownMs) {
          const remainMin = Math.max(1, Math.ceil((anonymousCooldownMs - (nowMs - latestPrev)) / 60_000))
          sendJson(res, 429, {
            error: `익명 응원은 잠시 후(${remainMin}분 뒤) 다시 보낼 수 있어요`
          })
          return
        }

        const letter: Letter = {
          id: `anon-${nowMs}-${Math.random().toString(36).slice(2, 8)}`,
          fromCode: ANONYMOUS_SENDER_CODE,
          fromNickname: '익명의 트리 이웃',
          toCode: ANONYMOUS_BROADCAST_TARGET,
          body: preset.body,
          stamp: preset.stamp,
          sentAt: new Date(nowMs).toISOString(),
          isAnonymous: true
        }

        lastAnonymousByCode.set(fromCode, nowMs)
        lastAnonymousByIp.set(clientIp, nowMs)
        anonymousBroadcasts.push({ senderCode: fromCode, letter })
        if (anonymousBroadcasts.length > MAX_ANONYMOUS_HISTORY) {
          anonymousBroadcasts.splice(0, anonymousBroadcasts.length - MAX_ANONYMOUS_HISTORY)
        }
        if (firestore) {
          void firestore.saveAnonymousBroadcast(fromCode, letter).catch((err) => {
            console.warn('[PostOffice] Firestore saveAnonymousBroadcast failed:', err)
          })
        }

        const deliveredOnlineCount = broadcastAnonymous(fromCode, letter)
        sendJson(res, 201, { letter, deliveredOnlineCount })
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : '요청을 처리할 수 없습니다'
        })
      }
      return
    }

    if (req.method === 'POST' && pathname === '/api/letters') {
      try {
        const body = await readJsonBody(req)
        const fromCode = normalizeMailboxCode(String(body.fromCode ?? ''))
        const toCode = normalizeMailboxCode(String(body.toCode ?? ''))
        const fromNickname = String(body.fromNickname ?? '익명').trim().slice(0, 20) || '익명'
        const text = String(body.body ?? '').trim().slice(0, 300)
        const stamp = isValidStamp(body.stamp) ? body.stamp : 'tree'

        if (!isValidMailboxCode(fromCode) || !isValidMailboxCode(toCode)) {
          sendJson(res, 400, { error: '보내는/받는 우체통 코드 형식이 올바르지 않아요' })
          return
        }

        const secret = extractRequestSecret(req, body)
        if (!verifyOrClaimMailbox(fromCode, secret)) {
          sendJson(res, 403, { error: '보내는 우체통 인증 정보가 일치하지 않아요' })
          return
        }

        if (!text) {
          sendJson(res, 400, { error: '편지 내용을 입력해 주세요' })
          return
        }

        const nowMs = Date.now()
        if (
          !directLimiter.checkAndRecord(`send-code:${fromCode}`, maxDirectPerWindow, directWindowMs, nowMs) ||
          !directLimiter.checkAndRecord(`send-ip:${clientIp}`, maxDirectPerWindow * 2, directWindowMs, nowMs)
        ) {
          sendJson(res, 429, { error: '편지를 너무 빠르게 보내고 있어요. 잠시 후 다시 시도해 주세요' })
          return
        }

        const letter: Letter = {
          id: `ltr-${nowMs}-${Math.random().toString(36).slice(2, 8)}`,
          fromCode,
          fromNickname,
          toCode,
          body: text,
          stamp,
          sentAt: new Date(nowMs).toISOString()
        }

        letters.push(letter)
        pruneLettersIfNeeded(toCode)
        persistFile()
        if (firestore) {
          void firestore.saveLetter(letter).catch((err) => {
            console.warn('[PostOffice] Firestore saveLetter failed:', err)
          })
        }
        pushToCode(toCode, { type: 'letter:new', letter })

        sendJson(res, 201, { letter })
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : '요청을 처리할 수 없습니다'
        })
      }
      return
    }

    // Authenticated sent-box sync (returns direct letters sent by `code`)
    if (req.method === 'POST' && pathname === '/api/sent') {
      if (!inboxLimiter.checkAndRecord(`inbox:${clientIp}`, maxInboxReadsPerMin, 60_000)) {
        sendJson(res, 429, { error: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요' })
        return
      }
      try {
        const body = await readJsonBody(req)
        const code = normalizeMailboxCode(String(body.code ?? ''))
        if (!isValidMailboxCode(code)) {
          sendJson(res, 400, { error: '유효한 우체통 코드가 필요합니다 (예: TREE-4K9M)' })
          return
        }
        const secret = extractRequestSecret(req, body)
        if (!secret || !verifyOrClaimMailbox(code, secret)) {
          sendJson(res, 403, { error: '우체통 인증 정보가 일치하지 않아요' })
          return
        }
        const sent = letters
          .filter((l) => l.fromCode === code)
          .sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime())
        sendJson(res, 200, { letters: sent })
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : '요청을 처리할 수 없습니다'
        })
      }
      return
    }

    const editMatch = pathname.match(/^\/api\/letters\/([^/]+)\/edit$/)
    if (req.method === 'POST' && editMatch) {
      if (!inboxLimiter.checkAndRecord(`edit-ip:${clientIp}`, maxInboxReadsPerMin, 60_000)) {
        sendJson(res, 429, { error: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요' })
        return
      }
      try {
        const body = await readJsonBody(req)
        const letterId = decodeURIComponent(editMatch[1])
        const fromCode = normalizeMailboxCode(String(body.fromCode ?? ''))
        const text = String(body.body ?? '').trim().slice(0, 300)

        if (!isValidMailboxCode(fromCode)) {
          sendJson(res, 400, { error: '보내는 우체통 코드 형식이 올바르지 않아요' })
          return
        }
        if (!text) {
          sendJson(res, 400, { error: '편지 내용을 입력해 주세요' })
          return
        }

        const secret = extractRequestSecret(req, body)
        if (!secret) {
          sendJson(res, 403, { error: '보내는 우체통 인증 정보가 일치하지 않아요' })
          return
        }

        if (anonymousBroadcasts.some((entry) => entry.letter.id === letterId)) {
          sendJson(res, 400, { error: '익명 응원 편지는 수정할 수 없어요' })
          return
        }

        const target = letters.find((l) => l.id === letterId)
        if (!target) {
          sendJson(res, 404, { error: '수정할 편지를 찾을 수 없어요' })
          return
        }
        if (target.fromCode !== fromCode) {
          sendJson(res, 403, { error: '내가 보낸 편지만 수정할 수 있어요' })
          return
        }
        if (!verifyOrClaimMailbox(fromCode, secret)) {
          sendJson(res, 403, { error: '보내는 우체통 인증 정보가 일치하지 않아요' })
          return
        }

        const nowMs = Date.now()
        if (
          !directLimiter.checkAndRecord(`send-code:${fromCode}`, maxDirectPerWindow, directWindowMs, nowMs) ||
          !directLimiter.checkAndRecord(`send-ip:${clientIp}`, maxDirectPerWindow * 2, directWindowMs, nowMs)
        ) {
          sendJson(res, 429, { error: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요' })
          return
        }

        target.body = text
        if (body.stamp !== undefined && isValidStamp(body.stamp)) {
          target.stamp = body.stamp
        }
        target.editedAt = new Date(nowMs).toISOString()

        persistFile()
        if (firestore) {
          void firestore.saveLetter(target).catch((err) => {
            console.warn('[PostOffice] Firestore saveLetter (edit) failed:', err)
          })
        }

        pushToCode(target.toCode, { type: 'letter:updated', letter: target })
        if (target.fromCode !== target.toCode) {
          pushToCode(target.fromCode, { type: 'letter:updated', letter: target })
        }

        sendJson(res, 200, { letter: target })
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : '요청을 처리할 수 없습니다'
        })
      }
      return
    }

    const readMatch = pathname.match(/^\/api\/letters\/([^/]+)\/read$/)
    if (req.method === 'POST' && readMatch) {
      let body: Record<string, unknown> = {}
      try {
        body = await readJsonBody(req)
      } catch {
        // Empty body is valid for legacy callers
      }
      const letterId = decodeURIComponent(readMatch[1])
      const target = letters.find((l) => l.id === letterId)
      if (!target) {
        const anonTarget = anonymousBroadcasts.find((entry) => entry.letter.id === letterId)
        if (anonTarget) {
          sendJson(res, 200, {
            letter: { ...anonTarget.letter, readAt: new Date().toISOString() }
          })
          return
        }
        sendJson(res, 404, { error: '편지를 찾을 수 없어요' })
        return
      }
      const secret = extractRequestSecret(req, body)
      if (!verifyOrClaimMailbox(target.toCode, secret)) {
        sendJson(res, 403, { error: '우체통 인증 정보가 일치하지 않아요' })
        return
      }
      if (!target.readAt) {
        target.readAt = new Date().toISOString()
        persistFile()
        if (firestore) {
          void firestore.markLetterRead(target.id, target.readAt).catch((err) => {
            console.warn('[PostOffice] Firestore markLetterRead failed:', err)
          })
        }
        const readEvent: PostOfficeServerEvent = {
          type: 'letter:read',
          letterId: target.id,
          readAt: target.readAt
        }
        pushToCode(target.toCode, readEvent)
        if (target.fromCode !== target.toCode) {
          pushToCode(target.fromCode, readEvent)
        }
      }
      sendJson(res, 200, { letter: target })
      return
    }

    sendJson(res, 404, { error: 'Not found' })
  })

  const wss = new WebSocketServer({ server, maxPayload: 4 * 1024 })
  let lastHeartbeatKstDate = formatKstDate(new Date())
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.ping()
      }
    }
    const now = new Date()
    telemetry.recordOnlineCount(authenticatedDesktopSockets.size, now)
    const todayKst = formatKstDate(now)
    if (todayKst !== lastHeartbeatKstDate) {
      lastHeartbeatKstDate = todayKst
      for (const connectedCode of authenticatedDesktopSockets.keys()) {
        trackDevice(connectedCode)
      }
    }
  }, 30_000)
  heartbeat.unref()

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url ?? '/', 'http://localhost')
    const code = normalizeMailboxCode(reqUrl.searchParams.get('code') ?? '')
    const clientIp = getClientIp(req)
    if (!isValidMailboxCode(code)) {
      ws.close(1008, 'Invalid mailbox code')
      return
    }

    const existingIpSet = socketsByIp.get(clientIp)
    if (existingIpSet && existingIpSet.size >= maxSocketsPerIp) {
      ws.close(1008, 'Too many connections')
      return
    }
    const existingCodeSet = socketsByCode.get(code)
    if (existingCodeSet && existingCodeSet.size >= maxSocketsPerCode) {
      ws.close(1008, 'Too many connections for mailbox')
      return
    }

    let ipSet = existingIpSet
    if (!ipSet) {
      ipSet = new Set()
      socketsByIp.set(clientIp, ipSet)
    }
    ipSet.add(ws)

    let registeredInMailbox = false
    let authGraceTimer: NodeJS.Timeout | null = null

    const registerSocketForCode = (): void => {
      if (registeredInMailbox) return
      registeredInMailbox = true
      if (authGraceTimer) {
        clearTimeout(authGraceTimer)
        authGraceTimer = null
      }
      let set = socketsByCode.get(code)
      if (!set) {
        set = new Set()
        socketsByCode.set(code, set)
      }
      set.add(ws)
      const connectedEvent: PostOfficeServerEvent = { type: 'connected', code }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(connectedEvent))
      }
    }

    // If this mailbox code is already protected by a secret, require an auth frame before delivering letters
    if (mailboxSecretHashes.has(code)) {
      authGraceTimer = setTimeout(() => {
        authGraceTimer = null
        if (!registeredInMailbox && ws.readyState === WebSocket.OPEN) {
          ws.close(4001, 'Mailbox authentication required')
        }
      }, WS_AUTH_GRACE_MS)
      authGraceTimer.unref()
    } else {
      registerSocketForCode()
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf-8')) as {
          type?: string
          secret?: string
          appVersion?: unknown
          platform?: unknown
        }
        if (msg.type === 'auth') {
          const presented = isValidMailboxSecret(msg.secret) ? msg.secret.trim() : null
          if (!verifyOrClaimMailbox(code, presented)) {
            ws.close(4001, 'Invalid mailbox secret')
            return
          }
          if (!registeredInMailbox) {
            registerSocketForCode()
          }
          // Only record desktop telemetry when authenticated with a valid secret and not web preview
          if (presented && sanitizePlatform(msg.platform) !== 'web') {
            let authSet = authenticatedDesktopSockets.get(code)
            if (!authSet) {
              authSet = new Set()
              authenticatedDesktopSockets.set(code, authSet)
            }
            authSet.add(ws)
            telemetry.recordOnlineCount(authenticatedDesktopSockets.size)
            trackDevice(code, { appVersion: msg.appVersion, platform: msg.platform })
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    })

    ws.on('close', () => {
      if (authGraceTimer) {
        clearTimeout(authGraceTimer)
        authGraceTimer = null
      }
      telemetry.recordOnlineCount(authenticatedDesktopSockets.size)
      const authBucket = authenticatedDesktopSockets.get(code)
      if (authBucket) {
        authBucket.delete(ws)
        if (authBucket.size === 0) {
          authenticatedDesktopSockets.delete(code)
        }
      }
      const bucket = socketsByCode.get(code)
      if (bucket) {
        bucket.delete(ws)
        if (bucket.size === 0) {
          socketsByCode.delete(code)
        }
      }
      const ipBucket = socketsByIp.get(clientIp)
      if (ipBucket) {
        ipBucket.delete(ws)
        if (ipBucket.size === 0) {
          socketsByIp.delete(clientIp)
        }
      }
    })
  })

  return {
    server,
    wss,
    start: async (port = 4310, host = '127.0.0.1') => {
      if (firestore) {
        try {
          const [loadedLetters, loadedAnon, loadedSecrets] = await Promise.all([
            firestore.loadLetters(),
            firestore.loadAnonymousBroadcasts(),
            firestore.loadMailboxSecrets
              ? firestore.loadMailboxSecrets()
              : Promise.resolve(new Map<string, string>())
          ])
          letters.push(...loadedLetters.slice(-MAX_TOTAL_LETTERS))
          anonymousBroadcasts.push(...loadedAnon.slice(-MAX_ANONYMOUS_HISTORY))
          for (const [code, hash] of loadedSecrets.entries()) {
            mailboxSecretHashes.set(code, hash)
          }
        } catch (err) {
          console.warn('[PostOffice] Firestore hydration failed, continuing in-memory:', err)
        }

        if (firestore.loadDevices) {
          try {
            const loadedDevices = await firestore.loadDevices()
            telemetry.hydrate(loadedDevices)
            telemetry.setHydrationComplete(true)
          } catch (err) {
            telemetry.setHydrationComplete(false)
            console.warn('[PostOffice] Firestore loadDevices failed; skipping new device overwrites:', err)
          }
        }
      }
      return await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, host, () => {
          server.removeListener('error', reject)
          const addr = server.address()
          const actualPort = typeof addr === 'object' && addr ? addr.port : port
          resolve({
            port: actualPort,
            url: `http://${host}:${actualPort}`,
            wsUrl: `ws://${host}:${actualPort}`
          })
        })
      })
    },
    close: () =>
      new Promise((resolve, reject) => {
        clearInterval(heartbeat)
        for (const client of wss.clients) {
          client.terminate()
        }
        wss.close(() => {
          server.close((err) => {
            if (err) reject(err)
            else resolve()
          })
        })
      }),
    getLetterCount: () => letters.length
  }
}
