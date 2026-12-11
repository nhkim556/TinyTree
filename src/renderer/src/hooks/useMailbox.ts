import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createDefaultProfile,
  DEFAULT_POST_SERVER_URL,
  generateMailboxSecret,
  isValidMailboxCode,
  isValidMailboxSecret,
  normalizeMailboxCode
} from '@shared/mailboxCode'
import type {
  Letter,
  LetterStamp,
  MailboxProfile,
  MailboxState,
  PostOfficeServerEvent
} from '@shared/types'

const LOCAL_MAILBOX_KEY = 'tinytree:mailbox'
const LOCAL_DISMISSED_LETTERS_KEY = 'tinytree:dismissed-letters'
const MAX_DISMISSED_IDS = 200

function loadDismissedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(LOCAL_DISMISSED_LETTERS_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((id): id is string => typeof id === 'string'))
    }
  } catch {
    // ignore storage errors
  }
  return new Set()
}

function saveDismissedIds(ids: Set<string>): void {
  try {
    const list = Array.from(ids).slice(-MAX_DISMISSED_IDS)
    window.localStorage.setItem(LOCAL_DISMISSED_LETTERS_KEY, JSON.stringify(list))
  } catch {
    // ignore storage errors
  }
}

function loadLocalMailbox(): MailboxState {
  try {
    const raw = window.localStorage.getItem(LOCAL_MAILBOX_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MailboxState>
      if (parsed.profile?.myCode) {
        const storedUrl = parsed.profile.serverUrl
        const serverUrl =
          !storedUrl || storedUrl === 'http://localhost:4310'
            ? DEFAULT_POST_SERVER_URL
            : storedUrl
        const hadValidSecret = isValidMailboxSecret(parsed.profile.mailboxSecret)
        const mailboxSecret = hadValidSecret
          ? parsed.profile.mailboxSecret!.trim()
          : generateMailboxSecret()
        const state: MailboxState = {
          profile: {
            ...createDefaultProfile(),
            ...parsed.profile,
            serverUrl,
            mailboxSecret,
            friends: Array.isArray(parsed.profile.friends) ? parsed.profile.friends : []
          },
          letters: Array.isArray(parsed.letters) ? parsed.letters : []
        }
        if (!hadValidSecret) {
          window.localStorage.setItem(LOCAL_MAILBOX_KEY, JSON.stringify(state))
        }
        return state
      }
    }
  } catch {
    // ignore storage errors
  }
  const initial: MailboxState = { profile: createDefaultProfile(), letters: [] }
  try {
    window.localStorage.setItem(LOCAL_MAILBOX_KEY, JSON.stringify(initial))
  } catch {
    // ignore
  }
  return initial
}

function toWsUrl(httpUrl: string, code: string): string {
  const clean = httpUrl.replace(/\/+$/, '')
  const wsBase = clean.startsWith('https://')
    ? clean.replace(/^https:\/\//, 'wss://')
    : clean.replace(/^http:\/\//, 'ws://')
  return `${wsBase}?code=${encodeURIComponent(code)}`
}

function mergeLetters(
  existing: Letter[],
  incoming: Letter[],
  dismissedIds?: Set<string>
): Letter[] {
  const byId = new Map<string, Letter>()
  for (const l of existing) byId.set(l.id, l)
  for (const l of incoming) {
    if (dismissedIds?.has(l.id)) continue
    const prev = byId.get(l.id)
    byId.set(
      l.id,
      prev
        ? {
            ...prev,
            ...l,
            readAt: prev.readAt ?? l.readAt,
            archived: prev.archived ?? l.archived
          }
        : l
    )
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime()
  )
}

export interface UseMailboxResult {
  profile: MailboxProfile
  letters: Letter[]
  unreadCount: number
  connected: boolean
  updateProfile: (patch: Partial<MailboxProfile>) => void
  sendLetter: (
    toCode: string,
    body: string,
    stamp: LetterStamp
  ) => Promise<{ ok: boolean; message: string }>
  sendAnonymousCheer: (presetId: string) => Promise<{ ok: boolean; message: string }>
  markAsRead: (letterId: string) => void
  toggleArchiveLetter: (letterId: string) => void
  clearReadLetters: () => void
  deleteLetter: (letterId: string) => void
}

export function useMailbox(): UseMailboxResult {
  const [profile, setProfile] = useState<MailboxProfile>(() => createDefaultProfile())
  const [letters, setLetters] = useState<Letter[]>([])
  const [hydrated, setHydrated] = useState(false)
  const [connected, setConnected] = useState(false)
  const dismissedIdsRef = useRef<Set<string>>(loadDismissedIds())

  const effectiveServerUrl = profile.serverUrl.trim() || DEFAULT_POST_SERVER_URL
  const acceptAnonymous = profile.acceptAnonymous !== false
  const acceptAnonymousRef = useRef(acceptAnonymous)
  useEffect(() => {
    acceptAnonymousRef.current = acceptAnonymous
  }, [acceptAnonymous])

  const persistProfile = useCallback((updater: (prev: MailboxProfile) => MailboxProfile) => {
    setProfile((prev) => {
      const next = updater(prev)
      if (window.tinytree) {
        void window.tinytree.saveMailboxProfile(next)
      } else {
        const current = loadLocalMailbox()
        window.localStorage.setItem(
          LOCAL_MAILBOX_KEY,
          JSON.stringify({ ...current, profile: next })
        )
      }
      return next
    })
  }, [])

  const persistLetters = useCallback((updater: (prev: Letter[]) => Letter[]) => {
    setLetters((prev) => {
      const next = updater(prev)
      if (window.tinytree) {
        void window.tinytree.saveLetters(next)
      } else {
        const current = loadLocalMailbox()
        window.localStorage.setItem(
          LOCAL_MAILBOX_KEY,
          JSON.stringify({ ...current, letters: next })
        )
      }
      return next
    })
  }, [])

  // Initial hydrate
  useEffect(() => {
    let active = true
    const load = async (): Promise<void> => {
      const state = window.tinytree
        ? await window.tinytree.getMailboxState()
        : loadLocalMailbox()
      if (!active) return
      setProfile(state.profile)
      setLetters(state.letters)
      setHydrated(true)
    }
    void load()
    return () => {
      active = false
    }
  }, [])

  // Connect WebSocket & sync inbox with Post Office server (offline-friendly with backoff)
  useEffect(() => {
    if (!hydrated || !effectiveServerUrl || !isValidMailboxCode(profile.myCode)) return

    const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000]
    let closed = false
    let ws: WebSocket | null = null
    let retryTimer: number | null = null
    let retryAttempt = 0

    const clearRetry = (): void => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer)
        retryTimer = null
      }
    }

    const syncInbox = async (): Promise<void> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      try {
        const base = effectiveServerUrl.replace(/\/+$/, '')
        const includeAnon = acceptAnonymousRef.current
        let res = await fetch(`${base}/api/inbox`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: profile.myCode,
            secret: profile.mailboxSecret,
            includeAnonymous: includeAnon
          })
        })
        if (res.status === 404) {
          // Graceful fallback if Post Office server has not yet been redeployed with /api/inbox
          res = await fetch(
            `${base}/api/letters?code=${encodeURIComponent(profile.myCode)}&includeAnonymous=${includeAnon ? 'true' : 'false'}`
          )
        }
        if (!res.ok) return
        const data = (await res.json()) as { letters?: Letter[] }
        if (Array.isArray(data.letters) && !closed) {
          const filtered = acceptAnonymousRef.current
            ? data.letters
            : data.letters.filter((l) => !l.isAnonymous)
          persistLetters((prev) => mergeLetters(prev, filtered, dismissedIdsRef.current))
        }
      } catch {
        // Server offline -> remain cleanly in local mode
      }
    }

    const scheduleReconnect = (): void => {
      if (closed) return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        // Pause retries while offline; `online` listener will reconnect immediately
        return
      }
      clearRetry()
      const delay = RETRY_DELAYS_MS[Math.min(retryAttempt, RETRY_DELAYS_MS.length - 1)]
      retryAttempt += 1
      retryTimer = window.setTimeout(connect, delay)
    }

    const connect = (): void => {
      if (closed) return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setConnected(false)
        return
      }
      clearRetry()
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return
      }
      try {
        ws = new WebSocket(toWsUrl(effectiveServerUrl, profile.myCode))
      } catch {
        setConnected(false)
        scheduleReconnect()
        return
      }

      ws.onopen = () => {
        if (closed) return
        retryAttempt = 0
        if (profile.mailboxSecret && ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'auth', secret: profile.mailboxSecret }))
        }
        setConnected(true)
        void syncInbox()
      }

      ws.onmessage = (ev) => {
        try {
          const event = JSON.parse(String(ev.data)) as PostOfficeServerEvent
          if (event.type === 'letter:new') {
            if (event.letter.isAnonymous && !acceptAnonymousRef.current) return
            persistLetters((prev) => mergeLetters(prev, [event.letter], dismissedIdsRef.current))
          } else if (event.type === 'letter:read') {
            persistLetters((prev) =>
              prev.map((l) =>
                l.id === event.letterId ? { ...l, readAt: event.readAt } : l
              )
            )
          }
        } catch {
          // ignore malformed event
        }
      }

      ws.onclose = () => {
        ws = null
        if (closed) return
        setConnected(false)
        scheduleReconnect()
      }

      ws.onerror = () => {
        ws?.close()
      }
    }

    const handleOnline = (): void => {
      if (closed) return
      retryAttempt = 0
      connect()
    }

    const handleOffline = (): void => {
      clearRetry()
      setConnected(false)
      ws?.close()
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    connect()

    return () => {
      closed = true
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      clearRetry()
      ws?.close()
    }
  }, [effectiveServerUrl, hydrated, persistLetters, profile.mailboxSecret, profile.myCode])

  const updateProfile = useCallback(
    (patch: Partial<MailboxProfile>) => {
      persistProfile((prev) => ({ ...prev, ...patch }))
    },
    [persistProfile]
  )

  const sendLetter = useCallback(
    async (
      rawToCode: string,
      rawBody: string,
      stamp: LetterStamp
    ): Promise<{ ok: boolean; message: string }> => {
      const toCode = normalizeMailboxCode(rawToCode)
      const body = rawBody.trim()
      if (!isValidMailboxCode(toCode)) {
        return { ok: false, message: '코드 형식을 확인해 주세요 (예: TREE-4K9M)' }
      }
      if (!body) {
        return { ok: false, message: '편지 내용을 입력해 주세요' }
      }

      // Save recipient in recent friends list automatically
      if (toCode !== profile.myCode && !profile.friends.some((f) => f.code === toCode)) {
        persistProfile((prev) => ({
          ...prev,
          friends: [{ code: toCode, nickname: toCode }, ...prev.friends].slice(0, 8)
        }))
      }

      try {
        const base = effectiveServerUrl.replace(/\/+$/, '')
        const res = await fetch(`${base}/api/letters`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fromCode: profile.myCode,
            fromNickname: profile.nickname,
            toCode,
            body,
            stamp,
            secret: profile.mailboxSecret
          })
        })
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string }
          return { ok: false, message: errData.error ?? '전송에 실패했어요' }
        }
        return { ok: true, message: `${toCode} 우체통으로 편지를 보냈어요!` }
      } catch {
        // Offline local loopback if sending to self so users can test without server
        if (toCode === profile.myCode) {
          const localLetter: Letter = {
            id: `local-${Date.now()}`,
            fromCode: profile.myCode,
            fromNickname: profile.nickname,
            toCode,
            body,
            stamp,
            sentAt: new Date().toISOString()
          }
          persistLetters((prev) => mergeLetters(prev, [localLetter]))
          return { ok: true, message: '로컬 우체통에 편지가 도착했어요!' }
        }
        return {
          ok: false,
          message: '우체국 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요'
        }
      }
    },
    [
      effectiveServerUrl,
      persistLetters,
      persistProfile,
      profile.friends,
      profile.mailboxSecret,
      profile.myCode,
      profile.nickname
    ]
  )

  const sendAnonymousCheer = useCallback(
    async (presetId: string): Promise<{ ok: boolean; message: string }> => {
      try {
        const base = effectiveServerUrl.replace(/\/+$/, '')
        const res = await fetch(`${base}/api/letters/anonymous`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fromCode: profile.myCode,
            presetId,
            secret: profile.mailboxSecret
          })
        })
        if (res.status === 404) {
          return {
            ok: false,
            message: '우체국 서버 업데이트 후 익명 응원을 보낼 수 있어요'
          }
        }
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string }
          return { ok: false, message: errData.error ?? '익명 응원 전송에 실패했어요' }
        }
        const data = (await res.json()) as { deliveredOnlineCount?: number }
        const count = data.deliveredOnlineCount ?? 0
        return {
          ok: true,
          message:
            count > 0
              ? `접속 중인 이웃 ${count}명에게 익명 응원을 보냈어요! 💌`
              : 'TinyTree 이웃들의 우체통으로 익명 응원을 띄워 보냈어요! 💌'
        }
      } catch {
        return {
          ok: false,
          message: '우체국 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요'
        }
      }
    },
    [effectiveServerUrl, profile.mailboxSecret, profile.myCode]
  )

  const markAsRead = useCallback(
    (letterId: string) => {
      const nowIso = new Date().toISOString()
      persistLetters((prev) =>
        prev.map((l) => (l.id === letterId && !l.readAt ? { ...l, readAt: nowIso } : l))
      )
      if (connected) {
        const base = effectiveServerUrl.replace(/\/+$/, '')
        void fetch(`${base}/api/letters/${encodeURIComponent(letterId)}/read`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret: profile.mailboxSecret })
        }).catch(() => undefined)
      }
    },
    [connected, effectiveServerUrl, persistLetters, profile.mailboxSecret]
  )

  const toggleArchiveLetter = useCallback(
    (letterId: string) => {
      persistLetters((prev) =>
        prev.map((l) => (l.id === letterId ? { ...l, archived: !l.archived } : l))
      )
    },
    [persistLetters]
  )

  const clearReadLetters = useCallback(() => {
    persistLetters((prev) => {
      let changed = false
      const kept: Letter[] = []
      for (const l of prev) {
        if (l.readAt && !l.archived) {
          dismissedIdsRef.current.add(l.id)
          changed = true
        } else {
          kept.push(l)
        }
      }
      if (changed) {
        saveDismissedIds(dismissedIdsRef.current)
      }
      return kept
    })
  }, [persistLetters])

  const deleteLetter = useCallback(
    (letterId: string) => {
      dismissedIdsRef.current.add(letterId)
      saveDismissedIds(dismissedIdsRef.current)
      persistLetters((prev) => prev.filter((l) => l.id !== letterId))
    },
    [persistLetters]
  )

  const unreadCount = useMemo(
    () => letters.filter((l) => !l.readAt).length,
    [letters]
  )

  return {
    profile,
    letters,
    unreadCount,
    connected,
    updateProfile,
    sendLetter,
    sendAnonymousCheer,
    markAsRead,
    toggleArchiveLetter,
    clearReadLetters,
    deleteLetter
  }
}
