import type { AnonymousLetterPreset, LetterStamp, MailboxProfile } from './types'

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

export const DEFAULT_POST_SERVER_URL =
  'https://tinytree-postoffice-200807753461.asia-northeast3.run.app'

export const ANONYMOUS_SENDER_CODE = 'ANON-0000'
export const ANONYMOUS_BROADCAST_TARGET = 'ALL'

export const ANONYMOUS_PRESETS: readonly AnonymousLetterPreset[] = [
  {
    id: 'cheer-today',
    stamp: 'tree',
    shortLabel: '오늘도 고생 많았어요 ☕',
    body: '오늘 하루도 정말 고생 많았어요! 따뜻한 차 한 잔 하며 잠깐 쉬어가요 ☕'
  },
  {
    id: 'almost-done',
    stamp: 'santa',
    shortLabel: '퇴근까지 파이팅 ✨',
    body: '퇴근까지 조금만 더 파이팅! 오늘도 묵묵히 잘 버텨줘서 고마워요 ✨'
  },
  {
    id: 'good-morning',
    stamp: 'snowman',
    shortLabel: '좋은 하루 시작해요 ❄️',
    body: '좋은 하루 시작해요! 오늘 당신에게 기분 좋은 일이 하나쯤 생기길 바랄게요 ❄️'
  },
  {
    id: 'take-break',
    stamp: 'rudolph',
    shortLabel: '잠깐 기지개 켜요 💛',
    body: '잠깐 기지개 한 번 쭉 켜고 눈 좀 쉬어가요! 너무 무리하지 말기 💛'
  },
  {
    id: 'merry-warm',
    stamp: 'star',
    shortLabel: '어디선가 응원해요 ⭐',
    body: '어디선가 반짝이는 작은 트리가 당신을 응원하고 있어요. 따뜻한 하루 보내요!'
  },
  {
    id: 'lunch-time',
    stamp: 'tree',
    shortLabel: '맛있는 거 챙겨 먹어요 🍲',
    body: '식사 챙겨 먹었어요? 든든하고 맛있는 거 먹고 남은 하루도 힘내요 🍲'
  },
  {
    id: 'you-did-well',
    stamp: 'blossom',
    shortLabel: '지금도 충분히 잘해요 🌿',
    body: '지금도 충분히 잘하고 있어요. 오늘만큼은 스스로에게 조금 더 다정해져요 🌿'
  },
  {
    id: 'cozy-night',
    stamp: 'star',
    shortLabel: '포근한 저녁 보내요 🌙',
    body: '오늘 하루도 무사히 끝! 포근하고 편안한 저녁 시간 보내세요 🌙'
  }
]

export function getAnonymousPreset(id: string): AnonymousLetterPreset | undefined {
  return ANONYMOUS_PRESETS.find((preset) => preset.id === id)
}

export const STAMP_EMOJI: Record<LetterStamp, string> = {
  tree: '🎄',
  santa: '🎅',
  rudolph: '🦌',
  snowman: '⛄',
  star: '⭐',
  blossom: '🌸',
  cat: '🐱',
  sprout: '🌱'
}

export function generateMailboxCode(randomFn: () => number = Math.random): string {
  let suffix = ''
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(randomFn() * CODE_ALPHABET.length)
    suffix += CODE_ALPHABET[idx]
  }
  return `TREE-${suffix}`
}

export function normalizeMailboxCode(raw: string): string {
  return raw.trim().toUpperCase()
}

export function isValidMailboxCode(code: string): boolean {
  return /^(TREE|XMAS)-[23456789A-HJ-NP-Z]{4}$/.test(normalizeMailboxCode(code))
}

export function generateMailboxSecret(): string {
  const bytes = new Uint8Array(24)
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function isValidMailboxSecret(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32,128}$/i.test(value.trim())
}

export function createDefaultProfile(): MailboxProfile {
  return {
    myCode: generateMailboxCode(),
    nickname: '작은나무',
    serverUrl: DEFAULT_POST_SERVER_URL,
    friends: [],
    acceptAnonymous: true,
    mailboxSecret: generateMailboxSecret()
  }
}

export function isValidStamp(value: unknown): value is LetterStamp {
  return (
    value === 'tree' ||
    value === 'santa' ||
    value === 'rudolph' ||
    value === 'snowman' ||
    value === 'star' ||
    value === 'blossom' ||
    value === 'cat' ||
    value === 'sprout'
  )
}
