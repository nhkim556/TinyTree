import { describe, expect, it } from 'vitest'
import {
  isAllowedExternalUrl,
  isAllowedNavigationUrl,
  isPrivateOrLoopbackIp,
  PRODUCTION_CSP,
  validateSafeIcsUrl
} from './security'

describe('TinyTree security validators', () => {
  it('allows only trusted HTTPS external URLs and blocks phishing or non-HTTPS schemes', () => {
    expect(isAllowedExternalUrl('https://github.com/nhkim556/TinyTree/releases/tag/v1.0.5')).toBe(
      true
    )
    expect(isAllowedExternalUrl('https://nhkim556.github.io/TinyTree/privacy.html')).toBe(true)
    expect(isAllowedExternalUrl('https://accounts.google.com/o/oauth2/v2/auth')).toBe(true)

    expect(isAllowedExternalUrl('http://github.com/nhkim556/TinyTree')).toBe(false)
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false)
    expect(isAllowedExternalUrl('https://github.com/evil/repo')).toBe(false)
    expect(isAllowedExternalUrl('https://evil.example.com/nhkim556/TinyTree')).toBe(false)
    expect(isAllowedExternalUrl('https://user:pass@github.com/nhkim556/TinyTree')).toBe(false)
  })

  it('restricts renderer navigation to packaged file:// or configured dev origin', () => {
    expect(isAllowedNavigationUrl('file:///app/out/renderer/index.html')).toBe(true)
    expect(isAllowedNavigationUrl('https://evil.example.com')).toBe(false)
    expect(isAllowedNavigationUrl('http://localhost:5173/index.html', 'http://localhost:5173')).toBe(
      true
    )
    expect(isAllowedNavigationUrl('http://localhost:9999/', 'http://localhost:5173')).toBe(false)
  })

  it('detects private, loopback, link-local, metadata, and IPv6 private IP literals', () => {
    expect(isPrivateOrLoopbackIp('127.0.0.1')).toBe(true)
    expect(isPrivateOrLoopbackIp('10.0.0.5')).toBe(true)
    expect(isPrivateOrLoopbackIp('169.254.169.254')).toBe(true)
    expect(isPrivateOrLoopbackIp('172.16.0.1')).toBe(true)
    expect(isPrivateOrLoopbackIp('192.168.1.10')).toBe(true)
    expect(isPrivateOrLoopbackIp('0.0.0.0')).toBe(true)
    expect(isPrivateOrLoopbackIp('::1')).toBe(true)
    expect(isPrivateOrLoopbackIp('fc00::1')).toBe(true)
    expect(isPrivateOrLoopbackIp('fe80::1')).toBe(true)
    expect(isPrivateOrLoopbackIp('::ffff:127.0.0.1')).toBe(true)
    expect(isPrivateOrLoopbackIp('::ffff:7f00:1')).toBe(true)

    expect(isPrivateOrLoopbackIp('8.8.8.8')).toBe(false)
    expect(isPrivateOrLoopbackIp('142.250.190.46')).toBe(false)
    expect(isPrivateOrLoopbackIp('2607:f8b0:4005:80b::200e')).toBe(false)
  })

  it('blocks non-HTTPS and SSRF targets in .ics calendar URLs while permitting Google Calendar URLs', () => {
    const ok = validateSafeIcsUrl(
      'webcal://calendar.google.com/calendar/ical/user%40gmail.com/private-abc/basic.ics'
    )
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.url.startsWith('https://calendar.google.com/')).toBe(true)
    }

    expect(validateSafeIcsUrl('http://calendar.google.com/test.ics').ok).toBe(false)
    expect(validateSafeIcsUrl('https://127.0.0.1/admin.ics').ok).toBe(false)
    expect(validateSafeIcsUrl('https://169.254.169.254/latest/meta-data').ok).toBe(false)
    expect(validateSafeIcsUrl('https://localhost:4310/health').ok).toBe(false)
    expect(validateSafeIcsUrl('https://metadata.google.internal/computeMetadata/v1/').ok).toBe(false)
    expect(validateSafeIcsUrl('https://user:pass@calendar.google.com/basic.ics').ok).toBe(false)
  })

  it('defines a strict production CSP disallowing unsafe script execution', () => {
    expect(PRODUCTION_CSP).toContain("default-src 'self'")
    expect(PRODUCTION_CSP).toContain("script-src 'self'")
    expect(PRODUCTION_CSP).toContain("object-src 'none'")
    expect(PRODUCTION_CSP).not.toContain('unsafe-eval')
  })
})
