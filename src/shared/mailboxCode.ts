import type { LetterStamp, MailboxProfile } from './types'

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

export const DEFAULT_POST_SERVER_URL =
  'https://tinytree-postoffice-200807753461.asia-northeast3.run.app'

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

export function createDefaultProfile(): MailboxProfile {
  return {
    myCode: generateMailboxCode(),
    nickname: '작은나무',
    serverUrl: DEFAULT_POST_SERVER_URL,
    friends: []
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
