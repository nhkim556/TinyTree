import { normalizeCalendarIcsUrl } from './googleCalendar'
import { DEFAULT_POST_SERVER_URL } from './mailboxCode'

export const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024
export const MAX_ICS_BYTES = 5 * 1024 * 1024

const POST_SERVER_WS_URL = DEFAULT_POST_SERVER_URL.replace(/^https:\/\//i, 'wss://')

/**
 * Strict Content-Security-Policy injected into packaged Electron renderer HTML.
 * Blocks remote scripts, inline script execution, object embeds, and arbitrary network exfiltration.
 */
export const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  `connect-src 'self' ${DEFAULT_POST_SERVER_URL} ${POST_SERVER_WS_URL} http://localhost:4310 ws://localhost:4310 http://127.0.0.1:4310 ws://127.0.0.1:4310`,
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

const ALLOWED_EXTERNAL_PREFIXES: ReadonlyArray<{ host: string; pathPrefix: string }> = [
  { host: 'github.com', pathPrefix: '/nhkim556/tinytree' },
  { host: 'nhkim556.github.io', pathPrefix: '/tinytree' },
  { host: 'calendar.google.com', pathPrefix: '/' },
  { host: 'accounts.google.com', pathPrefix: '/' }
]

/**
 * Allows opening only trusted HTTPS URLs via shell.openExternal (blocks phishing, file://, javascript:, etc.).
 */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.length > 2048) return false
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:') return false
  if (parsed.username || parsed.password) return false

  const host = parsed.hostname.toLowerCase()
  const path = parsed.pathname.toLowerCase()

  return ALLOWED_EXTERNAL_PREFIXES.some((rule) => {
    if (host !== rule.host) return false
    if (rule.pathPrefix === '/') return true
    return path === rule.pathPrefix || path.startsWith(`${rule.pathPrefix}/`)
  })
}

/**
 * Allows BrowserWindow navigation only to local packaged file:// assets or the configured dev server origin.
 */
export function isAllowedNavigationUrl(rawUrl: string, devRendererUrl?: string): boolean {
  if (typeof rawUrl !== 'string') return false
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }
  if (parsed.protocol === 'file:') return true
  if (devRendererUrl) {
    try {
      const devOrigin = new URL(devRendererUrl).origin
      return parsed.origin === devOrigin
    } catch {
      return false
    }
  }
  return false
}

function parseIpv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  const nums: number[] = []
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null
    const n = Number(p)
    if (n < 0 || n > 255) return null
    nums.push(n)
  }
  return [nums[0], nums[1], nums[2], nums[3]]
}

/**
 * Returns true if the given IPv4 or IPv6 literal belongs to a loopback, private, link-local,
 * carrier-grade NAT, metadata, multicast, or unspecified range (SSRF protection).
 */
export function isPrivateOrLoopbackIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!ip) return true

  // Strip IPv6 zone index if present (e.g. fe80::1%eth0)
  const clean = ip.split('%')[0]

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (clean.startsWith('::ffff:')) {
    const tail = clean.slice('::ffff:'.length)
    const v4 = parseIpv4(tail)
    if (v4) return isPrivateOrLoopbackIp(tail)
    const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16)
      const lo = parseInt(hexMatch[2], 16)
      const mapped = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
      return isPrivateOrLoopbackIp(mapped)
    }
    return true
  }

  const v4 = parseIpv4(clean)
  if (v4) {
    const [a, b] = v4
    if (a === 0) return true // 0.0.0.0/8 unspecified
    if (a === 10) return true // 10.0.0.0/8 private
    if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 CGNAT
    if (a === 127) return true // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true // 192.168.0.0/16 private
    if (a >= 224) return true // multicast & reserved
    return false
  }

  // IPv6 checks
  if (clean.includes(':')) {
    if (clean === '::' || clean === '::1') return true
    const firstHextet = clean.split(':')[0]
    if (firstHextet) {
      const val = parseInt(firstHextet, 16)
      if (!Number.isNaN(val)) {
        if ((val & 0xfe00) === 0xfc00) return true // fc00::/7 unique local
        if ((val & 0xffc0) === 0xfe80) return true // fe80::/10 link-local
        if ((val & 0xff00) === 0xff00) return true // ff00::/8 multicast
      }
    }
    return false
  }

  return false
}

/**
 * Validates that a user-entered calendar .ics URL is strictly HTTPS and does not target
 * localhost, internal hostnames, or private/loopback IP ranges (SSRF guard).
 */
export function validateSafeIcsUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; error: string } {
  const normalized = normalizeCalendarIcsUrl(rawUrl)
  if (!normalized) {
    return { ok: false, error: 'https:// 로 시작하는 캘린더(.ics) 주소를 입력해 주세요' }
  }
  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    return { ok: false, error: '올바른 캘린더 주소 형식이 아니에요' }
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: '보안을 위해 https:// (또는 webcal://) 주소만 지원해요' }
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: '계정 정보가 포함된 주소는 보안상 사용할 수 없어요' }
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    !host.includes('.') ||
    isPrivateOrLoopbackIp(host)
  ) {
    return { ok: false, error: '로컬·사내망 주소는 보안상 불러올 수 없어요' }
  }

  return { ok: true, url: parsed.toString() }
}
