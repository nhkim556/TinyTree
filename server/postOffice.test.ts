import { afterEach, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { createPostOfficeServer, type PostOfficeInstance } from './postOffice'
import type { Letter, PostOfficeServerEvent } from '../src/shared/types'

let instance: PostOfficeInstance | null = null

afterEach(async () => {
  if (instance) {
    await instance.close()
    instance = null
  }
})

function waitForEvent(ws: WebSocket, predicate: (ev: PostOfficeServerEvent) => boolean): Promise<PostOfficeServerEvent> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for WS event')), 3000)
    const onMessage = (raw: Buffer): void => {
      const parsed = JSON.parse(raw.toString('utf-8')) as PostOfficeServerEvent
      if (predicate(parsed)) {
        clearTimeout(timer)
        ws.off('message', onMessage)
        resolve(parsed)
      }
    }
    ws.on('message', onMessage)
    ws.once('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })
}

describe('TinyTree PostOffice server', () => {
  it('delivers letters in real time over WebSocket, persists inbox, and marks letters read', async () => {
    instance = createPostOfficeServer()
    const { url, wsUrl } = await instance.start(0, '127.0.0.1')

    const recipientWs = new WebSocket(`${wsUrl}?code=TREE-2B3C`)
    const connected = await waitForEvent(recipientWs, (ev) => ev.type === 'connected')
    expect(connected).toEqual({ type: 'connected', code: 'TREE-2B3C' })

    const incomingPromise = waitForEvent(recipientWs, (ev) => ev.type === 'letter:new')

    // Sender posts a letter to TREE-2B3C
    const sendRes = await fetch(`${url}/api/letters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        fromNickname: '산타요정',
        toCode: 'TREE-2B3C',
        body: '메리 크리스마스! 따뜻한 코코아 한 잔 어때요?',
        stamp: 'santa'
      })
    })
    expect(sendRes.status).toBe(201)
    const { letter: created } = (await sendRes.json()) as { letter: Letter }
    expect(created.fromNickname).toBe('산타요정')
    expect(created.stamp).toBe('santa')
    expect(created.readAt).toBeUndefined()

    // Recipient gets real-time push!
    const pushed = await incomingPromise
    expect(pushed.type).toBe('letter:new')
    if (pushed.type === 'letter:new') {
      expect(pushed.letter.id).toBe(created.id)
      expect(pushed.letter.body).toContain('메리 크리스마스')
    }

    // Inbox endpoint returns the letter
    const inboxRes = await fetch(`${url}/api/letters?code=TREE-2B3C`)
    expect(inboxRes.status).toBe(200)
    const { letters: inbox } = (await inboxRes.json()) as { letters: Letter[] }
    expect(inbox).toHaveLength(1)
    expect(inbox[0].id).toBe(created.id)

    // Mark as read
    const readRes = await fetch(`${url}/api/letters/${created.id}/read`, { method: 'POST' })
    expect(readRes.status).toBe(200)
    const { letter: readLetter } = (await readRes.json()) as { letter: Letter }
    expect(readLetter.readAt).toBeTruthy()

    recipientWs.close()
  })

  it('rejects invalid mailbox codes and empty letter bodies', async () => {
    instance = createPostOfficeServer()
    const { url } = await instance.start(0, '127.0.0.1')

    const badCodeRes = await fetch(`${url}/api/letters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'INVALID',
        toCode: 'TREE-2B3C',
        body: '안녕'
      })
    })
    expect(badCodeRes.status).toBe(400)

    const emptyBodyRes = await fetch(`${url}/api/letters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        toCode: 'TREE-2B3C',
        body: '   '
      })
    })
    expect(emptyBodyRes.status).toBe(400)
  })
})
