import { describe, expect, it } from 'vitest'
import type { AutoUpdateState } from './types'
import {
  buildReleaseTagUrl,
  clampDownloadPercent,
  getUpdatePillPresentation,
  GITHUB_RELEASES_PAGE_URL,
  isNewerVersion,
  normalizeVersionTag,
  shouldThrottleBackgroundCheck,
  supportsNativeAutoUpdate
} from './versionCheck'

function makeState(overrides: Partial<AutoUpdateState> = {}): AutoUpdateState {
  return {
    phase: 'idle',
    currentVersion: '1.0.4',
    latestVersion: null,
    progressPercent: 0,
    releaseUrl: GITHUB_RELEASES_PAGE_URL,
    canAutoInstall: true,
    errorMessage: null,
    ...overrides
  }
}

describe('TinyTree versionCheck & auto-update helpers', () => {
  it('detects newer semver tags across major, minor, and patch bumps', () => {
    expect(isNewerVersion('0.1.3', 'v0.1.4')).toBe(true)
    expect(isNewerVersion('0.1.4', 'v0.2.0')).toBe(true)
    expect(isNewerVersion('0.9.9', 'v1.0.0')).toBe(true)
    expect(isNewerVersion('1.0.4', '1.0.5')).toBe(true)
  })

  it('returns false for equal, older, negative, or malformed versions', () => {
    expect(isNewerVersion('0.1.4', 'v0.1.4')).toBe(false)
    expect(isNewerVersion('0.1.4', 'v0.1.3')).toBe(false)
    expect(isNewerVersion('1.0.0', 'v0.9.9')).toBe(false)
    expect(isNewerVersion('0.1.4', 'invalid')).toBe(false)
    expect(isNewerVersion('1.0.4', '-1.0.5')).toBe(false)
  })

  it('normalizes version tags and builds safe release URLs', () => {
    expect(normalizeVersionTag('1.0.5')).toBe('v1.0.5')
    expect(normalizeVersionTag('v1.0.5')).toBe('v1.0.5')
    expect(normalizeVersionTag('bad-tag')).toBeNull()
    expect(buildReleaseTagUrl('1.0.5')).toBe(
      'https://github.com/nhkim556/TinyTree/releases/tag/v1.0.5'
    )
    expect(buildReleaseTagUrl('javascript:alert(1)')).toBe(GITHUB_RELEASES_PAGE_URL)
  })

  it('enables native auto-update only on packaged Windows builds', () => {
    expect(supportsNativeAutoUpdate('win32', true)).toBe(true)
    expect(supportsNativeAutoUpdate('win32', false)).toBe(false)
    expect(supportsNativeAutoUpdate('darwin', true)).toBe(false)
    expect(supportsNativeAutoUpdate('linux', true)).toBe(false)
  })

  it('clamps download percentages and throttles rapid background re-checks', () => {
    expect(clampDownloadPercent(-5)).toBe(0)
    expect(clampDownloadPercent(42.6)).toBe(43)
    expect(clampDownloadPercent(140)).toBe(100)
    expect(clampDownloadPercent(Number.NaN)).toBe(0)

    const t0 = 1_000_000
    expect(shouldThrottleBackgroundCheck(0, t0)).toBe(false)
    expect(shouldThrottleBackgroundCheck(t0, t0 + 60_000)).toBe(true)
    expect(shouldThrottleBackgroundCheck(t0, t0 + 10 * 60_000)).toBe(false)
  })

  it('formats compact update pills and hides them in Do-Not-Disturb mode', () => {
    const ready = makeState({ phase: 'downloaded', latestVersion: 'v1.0.5', progressPercent: 100 })
    expect(getUpdatePillPresentation(ready, false)).toEqual({
      label: '🔄 1.0.5',
      title: '새 버전 v1.0.5 다운로드 완료 · 클릭하면 재시작하여 자동 업데이트돼요',
      kind: 'ready'
    })
    expect(getUpdatePillPresentation(ready, true)).toBeNull()

    const downloading = makeState({
      phase: 'downloading',
      latestVersion: 'v1.0.5',
      progressPercent: 63.4
    })
    expect(getUpdatePillPresentation(downloading, false)?.label).toBe('⬇ 63%')
    expect(getUpdatePillPresentation(downloading, false)?.kind).toBe('downloading')
    expect(getUpdatePillPresentation(downloading, true)).toBeNull()

    const macManual = makeState({
      phase: 'available',
      latestVersion: 'v1.0.5',
      canAutoInstall: false
    })
    expect(getUpdatePillPresentation(macManual, false)?.label).toBe('⬆ 1.0.5')
    expect(getUpdatePillPresentation(macManual, false)?.kind).toBe('manual')
    expect(getUpdatePillPresentation(macManual, true)).toBeNull()

    // While auto-install is supported, brief 'available' before download starts stays quiet
    const winBrief = makeState({
      phase: 'available',
      latestVersion: 'v1.0.5',
      canAutoInstall: true
    })
    expect(getUpdatePillPresentation(winBrief, false)).toBeNull()
  })
})
