import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import { dirname } from 'path'
import { URL } from 'url'
import { WebSocket, WebSocketServer } from 'ws'
import { isValidMailboxCode, isValidStamp, normalizeMailboxCode } from '../src/shared/mailboxCode'
import type { Letter, PostOfficeServerEvent } from '../src/shared/types'

export interface PostOfficeOptions {
  dataFilePath?: string
}

export interface PostOfficeInstance {
  server: Server
  wss: WebSocketServer
  start: (port?: number, host?: string) => Promise<{ port: number; url: string; wsUrl: string }>
  close: () => Promise<void>
  getLetterCount: () => number
}

const MAX_BODY_BYTES = 16 * 1024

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
  const socketsByCode = new Map<string, Set<WebSocket>>()

  // Load persisted letters if configured
  if (options.dataFilePath && existsSync(options.dataFilePath)) {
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

  const persist = (): void => {
    if (!options.dataFilePath) return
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
        letters: letters.length
      })
      return
    }

    if (req.method === 'GET' && pathname === '/api/letters') {
      const code = normalizeMailboxCode(reqUrl.searchParams.get('code') ?? '')
      if (!isValidMailboxCode(code)) {
        sendJson(res, 400, { error: '유효한 우체통 코드가 필요합니다 (예: TREE-4K9M)' })
        return
      }
      const inbox = letters
        .filter((l) => l.toCode === code)
        .sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime())
      sendJson(res, 200, { letters: inbox })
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
        persist()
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
        sendJson(res, 404, { error: '편지를 찾을 수 없어요' })
        return
      }
      if (!target.readAt) {
        target.readAt = new Date().toISOString()
        persist()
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
    start: (port = 4310, host = '127.0.0.1') =>
      new Promise((resolve, reject) => {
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
      }),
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
