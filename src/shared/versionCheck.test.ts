import { describe, expect, it } from 'vitest'
import { isNewerVersion } from './versionCheck'

describe('TinyTree versionCheck', () => {
  it('detects newer semver tags across major, minor, and patch bumps', () => {
    expect(isNewerVersion('0.1.3', 'v0.1.4')).toBe(true)
    expect(isNewerVersion('0.1.4', 'v0.2.0')).toBe(true)
    expect(isNewerVersion('0.9.9', 'v1.0.0')).toBe(true)
  })

  it('returns false for equal, older, or malformed versions', () => {
    expect(isNewerVersion('0.1.4', 'v0.1.4')).toBe(false)
    expect(isNewerVersion('0.1.4', 'v0.1.3')).toBe(false)
    expect(isNewerVersion('1.0.0', 'v0.9.9')).toBe(false)
    expect(isNewerVersion('0.1.4', 'invalid')).toBe(false)
  })
})
