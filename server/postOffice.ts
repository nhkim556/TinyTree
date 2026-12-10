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
  isValidStamp,
  normalizeMailboxCode
} from '../src/shared/mailboxCode'
import type { Letter, PostOfficeServerEvent } from '../src/shared/types'
import type { FirestorePersistence } from './firestoreStore'

export interface PostOfficeOptions {
  dataFilePath?: string
  /** Minimum ms between anonymous cheer broadcasts per sender (default: 10 min) */
  anonymousCooldownMs?: number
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
const MAX_ANONYMOUS_HISTORY = 20

interface StoredAnonymousBroadcast {
  senderCode: string
  letter: Letter
}

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  setCorsHeaders(res)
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
  const lastAnonymousSentAt = new Map<string, number>()
  const socketsByCode = new Map<string, Set<WebSocket>>()
  const anonymousCooldownMs = options.anonymousCooldownMs ?? DEFAULT_ANONYMOUS_COOLDOWN_MS
  const firestore = options.firestore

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

  const server = createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      setCorsHeaders(res)
      res.statusCode = 204
      res.end()
      return
    }

    const reqUrl = new URL(req.url ?? '/', 'http://localhost')
    const pathname = reqUrl.pathname

    if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      let connectedClients = 0
      for (const set of socketsByCode.values()) connectedClients += set.size
      sendJson(res, 200, {
        service: 'TinyTree PostOffice',
        ok: true,
        clients: connectedClients,
        letters: letters.length,
        anonymousLetters: anonymousBroadcasts.length
      })
      return
    }

    if (req.method === 'GET' && pathname === '/api/letters') {
      const code = normalizeMailboxCode(reqUrl.searchParams.get('code') ?? '')
      const includeAnonymous = reqUrl.searchParams.get('includeAnonymous') !== 'false'
      if (!isValidMailboxCode(code)) {
        sendJson(res, 400, { error: '유효한 우체통 코드가 필요합니다 (예: TREE-4K9M)' })
        return
      }
      const directInbox = letters.filter((l) => l.toCode === code)
      const anonInbox = includeAnonymous
        ? anonymousBroadcasts
            .filter((entry) => entry.senderCode !== code)
            .map((entry) => entry.letter)
        : []
      const inbox = [...directInbox, ...anonInbox].sort(
        (a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime()
      )
      sendJson(res, 200, { letters: inbox })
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

        // Strict server-side preset lookup prevents arbitrary text injection
        const preset = getAnonymousPreset(presetId)
        if (!preset) {
          sendJson(res, 400, { error: '허용된 응원 문구를 선택해 주세요' })
          return
        }

        const nowMs = Date.now()
        const prevMs = lastAnonymousSentAt.get(fromCode)
        if (prevMs !== undefined && nowMs - prevMs < anonymousCooldownMs) {
          const remainMin = Math.max(1, Math.ceil((anonymousCooldownMs - (nowMs - prevMs)) / 60_000))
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

        lastAnonymousSentAt.set(fromCode, nowMs)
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
        if (!text) {
          sendJson(res, 400, { error: '편지 내용을 입력해 주세요' })
          return
        }

        const letter: Letter = {
          id: `ltr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fromCode,
          fromNickname,
          toCode,
          body: text,
          stamp,
          sentAt: new Date().toISOString()
        }

        letters.push(letter)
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

    const readMatch = pathname.match(/^\/api\/letters\/([^/]+)\/read$/)
    if (req.method === 'POST' && readMatch) {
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
      if (!target.readAt) {
        target.readAt = new Date().toISOString()
        persistFile()
        if (firestore) {
          void firestore.markLetterRead(target.id, target.readAt).catch((err) => {
            console.warn('[PostOffice] Firestore markLetterRead failed:', err)
          })
        }
        pushToCode(target.toCode, {
          type: 'letter:read',
          letterId: target.id,
          readAt: target.readAt
        })
      }
      sendJson(res, 200, { letter: target })
      return
    }

    sendJson(res, 404, { error: 'Not found' })
  })

  const wss = new WebSocketServer({ server })
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.ping()
      }
    }
  }, 30_000)
  heartbeat.unref()

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url ?? '/', 'http://localhost')
    const code = normalizeMailboxCode(reqUrl.searchParams.get('code') ?? '')
    if (!isValidMailboxCode(code)) {
      ws.close(1008, 'Invalid mailbox code')
      return
    }

    let set = socketsByCode.get(code)
    if (!set) {
      set = new Set()
      socketsByCode.set(code, set)
    }
    set.add(ws)

    const connectedEvent: PostOfficeServerEvent = { type: 'connected', code }
    ws.send(JSON.stringify(connectedEvent))

    ws.on('close', () => {
      const bucket = socketsByCode.get(code)
      if (!bucket) return
      bucket.delete(ws)
      if (bucket.size === 0) {
        socketsByCode.delete(code)
      }
    })
  })

  return {
    server,
    wss,
    start: async (port = 4310, host = '127.0.0.1') => {
      if (firestore) {
        try {
          const [loadedLetters, loadedAnon] = await Promise.all([
            firestore.loadLetters(),
            firestore.loadAnonymousBroadcasts()
          ])
          letters.push(...loadedLetters)
          anonymousBroadcasts.push(...loadedAnon.slice(-MAX_ANONYMOUS_HISTORY))
        } catch (err) {
          console.warn('[PostOffice] Firestore hydration failed, continuing in-memory:', err)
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
