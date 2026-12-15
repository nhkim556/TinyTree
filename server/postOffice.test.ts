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

  it('broadcasts preset-only anonymous cheer letters safely, enforces cooldown, and respects includeAnonymous', async () => {
    instance = createPostOfficeServer({ anonymousCooldownMs: 60_000 })
    const { url, wsUrl } = await instance.start(0, '127.0.0.1')

    const senderWs = new WebSocket(`${wsUrl}?code=TREE-9A8K`)
    const neighborWs = new WebSocket(`${wsUrl}?code=TREE-2B3C`)
    await waitForEvent(senderWs, (ev) => ev.type === 'connected')
    await waitForEvent(neighborWs, (ev) => ev.type === 'connected')

    // Reject unknown preset (no arbitrary text allowed)
    const badPresetRes = await fetch(`${url}/api/letters/anonymous`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        presetId: 'custom-hack',
        body: 'bad text'
      })
    })
    expect(badPresetRes.status).toBe(400)

    const neighborIncoming = waitForEvent(neighborWs, (ev) => ev.type === 'letter:new')

    // Send valid preset cheer
    const sendRes = await fetch(`${url}/api/letters/anonymous`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        presetId: 'cheer-today'
      })
    })
    expect(sendRes.status).toBe(201)
    const sentPayload = (await sendRes.json()) as { letter: Letter; deliveredOnlineCount: number }
    expect(sentPayload.deliveredOnlineCount).toBe(1)
    expect(sentPayload.letter.isAnonymous).toBe(true)
    expect(sentPayload.letter.fromCode).toBe('ANON-0000')
    expect(sentPayload.letter.body).toContain('고생 많았어요')

    // Neighbor receives broadcast over WebSocket
    const pushed = await neighborIncoming
    expect(pushed.type).toBe('letter:new')
    if (pushed.type === 'letter:new') {
      expect(pushed.letter.id).toBe(sentPayload.letter.id)
      expect(pushed.letter.isAnonymous).toBe(true)
    }

    // Immediate second send from same user is rate-limited
    const cooldownRes = await fetch(`${url}/api/letters/anonymous`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        presetId: 'almost-done'
      })
    })
    expect(cooldownRes.status).toBe(429)

    // Neighbor sees anonymous letter when includeAnonymous=true, hides when false, sender does not get own broadcast
    const inboxWithAnon = (await (
      await fetch(`${url}/api/letters?code=TREE-2B3C&includeAnonymous=true`)
    ).json()) as { letters: Letter[] }
    expect(inboxWithAnon.letters).toHaveLength(1)

    const inboxWithoutAnon = (await (
      await fetch(`${url}/api/letters?code=TREE-2B3C&includeAnonymous=false`)
    ).json()) as { letters: Letter[] }
    expect(inboxWithoutAnon.letters).toHaveLength(0)

    const senderInbox = (await (
      await fetch(`${url}/api/letters?code=TREE-9A8K&includeAnonymous=true`)
    ).json()) as { letters: Letter[] }
    expect(senderInbox.letters).toHaveLength(0)

    senderWs.close()
    neighborWs.close()
  })

  it('hydrates and persists letters across restarts via FirestorePersistence adapter', async () => {
    const savedLetters: Letter[] = [
      {
        id: 'ltr-persisted-1',
        fromCode: 'TREE-9A8K',
        fromNickname: '엘프',
        toCode: 'TREE-2B3C',
        body: '서버 재시작 후에도 남아있는 편지!',
        stamp: 'tree',
        sentAt: new Date().toISOString()
      }
    ]
    const savedReads: Array<{ id: string; readAt: string }> = []

    instance = createPostOfficeServer({
      firestore: {
        loadLetters: async () => [...savedLetters],
        saveLetter: async (l) => {
          savedLetters.push(l)
        },
        markLetterRead: async (id, readAt) => {
          savedReads.push({ id, readAt })
        },
        loadAnonymousBroadcasts: async () => [],
        saveAnonymousBroadcast: async () => undefined
      }
    })
    const { url } = await instance.start(0, '127.0.0.1')

    // Preloaded letter from Firestore is immediately returned
    const inboxRes = await fetch(`${url}/api/letters?code=TREE-2B3C`)
    const { letters } = (await inboxRes.json()) as { letters: Letter[] }
    expect(letters).toHaveLength(1)
    expect(letters[0].id).toBe('ltr-persisted-1')

    // New letter persists to Firestore
    const sendRes = await fetch(`${url}/api/letters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        fromNickname: '산타',
        toCode: 'TREE-2B3C',
        body: '새 편지도 영구 저장!',
        stamp: 'santa'
      })
    })
    expect(sendRes.status).toBe(201)
    expect(savedLetters).toHaveLength(2)

    // Marking read persists readAt to Firestore
    const readRes = await fetch(`${url}/api/letters/ltr-persisted-1/read`, { method: 'POST' })
    expect(readRes.status).toBe(200)
    expect(savedReads).toHaveLength(1)
    expect(savedReads[0].id).toBe('ltr-persisted-1')
  })

  it('protects claimed mailboxes with SHA-256 secret auth, blocks snooping/spoofing, and enforces direct-letter rate limits', async () => {
    const aliceSecret = 'a'.repeat(48)
    const bobSecret = 'b'.repeat(48)
    const attackerSecret = 'c'.repeat(48)

    instance = createPostOfficeServer({
      maxDirectLettersPerWindow: 2,
      directLetterWindowMs: 60_000
    })
    const { url, wsUrl } = await instance.start(0, '127.0.0.1')

    // Alice claims TREE-2B3C via POST /api/inbox
    const claimRes = await fetch(`${url}/api/inbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TREE-2B3C', secret: aliceSecret, includeAnonymous: true })
    })
    expect(claimRes.status).toBe(200)
    expect(claimRes.headers.get('x-content-type-options')).toBe('nosniff')
    expect(claimRes.headers.get('x-frame-options')).toBe('DENY')
    expect(claimRes.headers.get('cache-control')).toBe('no-store')

    // Unauthenticated or wrong-secret snooping on Alice's inbox is rejected with 403
    const snoopGet = await fetch(`${url}/api/letters?code=TREE-2B3C`)
    expect(snoopGet.status).toBe(403)
    const snoopPost = await fetch(`${url}/api/inbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TREE-2B3C', secret: attackerSecret })
    })
    expect(snoopPost.status).toBe(403)

    // Spoofing Alice as sender without Alice's secret is rejected with 403
    const spoofSend = await fetch(`${url}/api/letters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-2B3C',
        toCode: 'TREE-9A8K',
        body: '사칭 편지',
        secret: attackerSecret
      })
    })
    expect(spoofSend.status).toBe(403)

    // WebSocket with wrong secret for claimed mailbox closes with 4001
    const badWs = new WebSocket(`${wsUrl}?code=TREE-2B3C`)
    const closeCode = await new Promise<number>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('WS close timeout')), 3000)
      badWs.on('open', () => {
        badWs.send(JSON.stringify({ type: 'auth', secret: attackerSecret }))
      })
      badWs.on('close', (code) => {
        clearTimeout(t)
        resolve(code)
      })
    })
    expect(closeCode).toBe(4001)

    // Legitimate WS auth succeeds and receives real-time letter from Bob
    const aliceWs = new WebSocket(`${wsUrl}?code=TREE-2B3C`)
    aliceWs.on('open', () => {
      aliceWs.send(JSON.stringify({ type: 'auth', secret: aliceSecret }))
    })
    const connected = await waitForEvent(aliceWs, (ev) => ev.type === 'connected')
    expect(connected).toEqual({ type: 'connected', code: 'TREE-2B3C' })

    // Bob sends 2 letters (allowed) and 3rd letter hits 429 rate limit
    for (let i = 1; i <= 2; i++) {
      const r = await fetch(`${url}/api/letters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromCode: 'TREE-9A8K',
          toCode: 'TREE-2B3C',
          body: `안녕 ${i}`,
          secret: bobSecret
        })
      })
      expect(r.status).toBe(201)
    }
    const rateLimited = await fetch(`${url}/api/letters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        toCode: 'TREE-2B3C',
        body: '스팸 3',
        secret: bobSecret
      })
    })
    expect(rateLimited.status).toBe(429)

    aliceWs.close()
  })

  it('lists sent letters, allows authenticated sender to edit sent letters with real-time WS push, and blocks unauthorized edits', async () => {
    const senderSecret = '1'.repeat(48)
    const recipientSecret = '2'.repeat(48)
    const attackerSecret = '3'.repeat(48)
    const savedById = new Map<string, Letter>()

    instance = createPostOfficeServer({
      firestore: {
        loadLetters: async () => Array.from(savedById.values()),
        saveLetter: async (l) => {
          savedById.set(l.id, { ...l })
        },
        markLetterRead: async (id, readAt) => {
          const prev = savedById.get(id)
          if (prev) savedById.set(id, { ...prev, readAt })
        },
        loadAnonymousBroadcasts: async () => [],
        saveAnonymousBroadcast: async () => undefined
      }
    })
    const { url, wsUrl } = await instance.start(0, '127.0.0.1')

    // Claim both mailboxes over WS
    const senderWs = new WebSocket(`${wsUrl}?code=TREE-9A8K`)
    senderWs.on('open', () => {
      senderWs.send(JSON.stringify({ type: 'auth', secret: senderSecret }))
    })
    const recipientWs = new WebSocket(`${wsUrl}?code=TREE-2B3C`)
    recipientWs.on('open', () => {
      recipientWs.send(JSON.stringify({ type: 'auth', secret: recipientSecret }))
    })
    await waitForEvent(senderWs, (ev) => ev.type === 'connected')
    await waitForEvent(recipientWs, (ev) => ev.type === 'connected')

    // Send a letter from TREE-9A8K to TREE-2B3C
    const sendRes = await fetch(`${url}/api/letters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        fromNickname: '산타',
        toCode: 'TREE-2B3C',
        body: '오늘 저녁에 커피 한 잔 할까요?',
        stamp: 'tree',
        secret: senderSecret
      })
    })
    expect(sendRes.status).toBe(201)
    const { letter: created } = (await sendRes.json()) as { letter: Letter }

    // POST /api/sent returns the sent letter for authenticated sender
    const sentRes = await fetch(`${url}/api/sent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TREE-9A8K', secret: senderSecret })
    })
    expect(sentRes.status).toBe(200)
    const { letters: sentList } = (await sentRes.json()) as { letters: Letter[] }
    expect(sentList).toHaveLength(1)
    expect(sentList[0].id).toBe(created.id)

    // Wrong secret and missing secret cannot view sender's sent list
    const snoopSentRes = await fetch(`${url}/api/sent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TREE-9A8K', secret: attackerSecret })
    })
    expect(snoopSentRes.status).toBe(403)
    const secretlessSentRes = await fetch(`${url}/api/sent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TREE-7Z6Y' })
    })
    expect(secretlessSentRes.status).toBe(403)

    // Probing a nonexistent letterId cannot claim an unclaimed mailbox code
    const fakeEditRes = await fetch(`${url}/api/letters/ltr-does-not-exist/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-7Z6Y',
        body: '유령 편지',
        secret: attackerSecret
      })
    })
    expect(fakeEditRes.status).toBe(404)
    const unclaimedStillOpen = await fetch(`${url}/api/inbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TREE-7Z6Y', secret: '4'.repeat(48) })
    })
    expect(unclaimedStillOpen.status).toBe(200)

    // Recipient (non-sender) cannot edit sender's letter
    const nonSenderEdit = await fetch(`${url}/api/letters/${created.id}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-2B3C',
        body: '내가 몰래 수정',
        secret: recipientSecret
      })
    })
    expect(nonSenderEdit.status).toBe(403)

    // Attacker spoofing sender code with wrong secret gets 403
    const spoofEdit = await fetch(`${url}/api/letters/${created.id}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        body: '사칭 수정',
        secret: attackerSecret
      })
    })
    expect(spoofEdit.status).toBe(403)

    // Empty body is rejected with 400
    const emptyEdit = await fetch(`${url}/api/letters/${created.id}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        body: '   ',
        secret: senderSecret
      })
    })
    expect(emptyEdit.status).toBe(400)

    // Legitimate sender edits body & stamp -> recipient gets live letter:updated WS event
    const recipientUpdatedPromise = waitForEvent(recipientWs, (ev) => ev.type === 'letter:updated')
    const editRes = await fetch(`${url}/api/letters/${created.id}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromCode: 'TREE-9A8K',
        body: '오늘 저녁 7시에 코코아 한 잔 어때요?',
        stamp: 'santa',
        secret: senderSecret
      })
    })
    expect(editRes.status).toBe(200)
    const { letter: updated } = (await editRes.json()) as { letter: Letter }
    expect(updated.body).toBe('오늘 저녁 7시에 코코아 한 잔 어때요?')
    expect(updated.stamp).toBe('santa')
    expect(updated.editedAt).toBeTruthy()

    const pushedUpdate = await recipientUpdatedPromise
    expect(pushedUpdate.type).toBe('letter:updated')
    if (pushedUpdate.type === 'letter:updated') {
      expect(pushedUpdate.letter.id).toBe(created.id)
      expect(pushedUpdate.letter.body).toBe('오늘 저녁 7시에 코코아 한 잔 어때요?')
      expect(pushedUpdate.letter.stamp).toBe('santa')
      expect(pushedUpdate.letter.editedAt).toBe(updated.editedAt)
    }

    // Firestore persistence recorded the edited content
    expect(savedById.get(created.id)?.body).toBe('오늘 저녁 7시에 코코아 한 잔 어때요?')
    expect(savedById.get(created.id)?.editedAt).toBe(updated.editedAt)

    // When recipient marks letter as read, sender receives live letter:read event
    const senderReadPromise = waitForEvent(senderWs, (ev) => ev.type === 'letter:read')
    const readRes = await fetch(`${url}/api/letters/${created.id}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: recipientSecret })
    })
    expect(readRes.status).toBe(200)
    const pushedRead = await senderReadPromise
    expect(pushedRead.type).toBe('letter:read')
    if (pushedRead.type === 'letter:read') {
      expect(pushedRead.letterId).toBe(created.id)
      expect(pushedRead.readAt).toBeTruthy()
    }

    senderWs.close()
    recipientWs.close()
  })

  it('tracks real authenticated devices for /api/stats & /stats dashboard while blocking unauthorized access and bots', async () => {
    // Without statsAdminKey configured -> fail closed with 503
    instance = createPostOfficeServer()
    const noKeyServer = await instance.start(0, '127.0.0.1')
    const unconfiguredRes = await fetch(`${noKeyServer.url}/api/stats`)
    expect(unconfiguredRes.status).toBe(503)
    await instance.close()

    const adminKey = 'super-secret-admin-key-123456'
    const savedDevices = new Map<string, import('./telemetry').DeviceTelemetryRecord>()
    instance = createPostOfficeServer({
      statsAdminKey: adminKey,
      firestore: {
        loadLetters: async () => [],
        saveLetter: async () => undefined,
        markLetterRead: async () => undefined,
        loadAnonymousBroadcasts: async () => [],
        saveAnonymousBroadcast: async () => undefined,
        loadDevices: async () => Array.from(savedDevices.values()),
        saveDevice: async (dev) => {
          savedDevices.set(dev.codeHash, { ...dev })
        }
      }
    })
    const { url, wsUrl } = await instance.start(0, '127.0.0.1')

    // Missing or wrong admin key -> 401
    expect((await fetch(`${url}/api/stats`)).status).toBe(401)
    expect((await fetch(`${url}/api/stats?key=wrong`)).status).toBe(401)

    // Bots hitting /health, unauthenticated WS bots, and web previews do NOT inflate desktop stats
    expect((await fetch(`${url}/health`)).status).toBe(200)
    const botWs = new WebSocket(`${wsUrl}?code=TREE-8B8T`)
    await waitForEvent(botWs, (ev) => ev.type === 'connected')
    const webWs = new WebSocket(`${wsUrl}?code=TREE-7W7B`)
    webWs.on('open', () => {
      webWs.send(JSON.stringify({ type: 'auth', secret: 'c'.repeat(48), platform: 'web' }))
    })
    await waitForEvent(webWs, (ev) => ev.type === 'connected')

    // Real desktop user connects over WS and sends auth with version & platform
    const ws = new WebSocket(`${wsUrl}?code=TREE-4K9M`)
    ws.on('open', () => {
      ws.send(
        JSON.stringify({
          type: 'auth',
          secret: 'a'.repeat(48),
          appVersion: '1.0.7',
          platform: 'win32'
        })
      )
    })
    await waitForEvent(ws, (ev) => ev.type === 'connected')

    // Wait briefly for auth message to process on server
    await new Promise((r) => setTimeout(r, 30))

    botWs.close()
    webWs.close()

    // Second real user syncs via POST /api/inbox on macOS
    const inboxRes = await fetch(`${url}/api/inbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'TREE-2B3C',
        secret: 'b'.repeat(48),
        appVersion: '1.0.7',
        platform: 'darwin'
      })
    })
    expect(inboxRes.status).toBe(200)

    // Authenticated JSON stats via Authorization header
    const statsRes = await fetch(`${url}/api/stats`, {
      headers: { Authorization: `Bearer ${adminKey}` }
    })
    expect(statsRes.status).toBe(200)
    const stats = (await statsRes.json()) as {
      onlineNow: number
      totalUniqueDevices: number
      dau: number
      byVersion: Record<string, number>
      byPlatform: Record<string, number>
    }
    expect(stats.onlineNow).toBe(1)
    expect(stats.totalUniqueDevices).toBe(2)
    expect(stats.dau).toBe(2)
    expect(stats.byVersion).toEqual({ '1.0.7': 2 })
    expect(stats.byPlatform).toEqual({ win32: 1, darwin: 1 })
    expect(savedDevices.size).toBe(2)

    // Authenticated HTML dashboard via query key with strict CSP
    const htmlRes = await fetch(`${url}/stats?key=${encodeURIComponent(adminKey)}`)
    expect(htmlRes.status).toBe(200)
    expect(htmlRes.headers.get('content-type')).toContain('text/html')
    expect(htmlRes.headers.get('content-security-policy')).toContain("default-src 'none'")
    const html = await htmlRes.text()
    expect(html).toContain('TinyTree 실사용자 통계')
    expect(html).toContain('v1.0.7')

    ws.close()
  })
})
