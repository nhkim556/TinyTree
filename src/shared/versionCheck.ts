import type { AutoUpdateState } from './types'

export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string | null
  hasUpdate: boolean
  releaseUrl: string
}

export const GITHUB_RELEASES_API_URL =
  'https://api.github.com/repos/nhkim556/TinyTree/releases/latest'
export const GITHUB_RELEASES_PAGE_URL = 'https://github.com/nhkim556/TinyTree/releases/latest'
export const GITHUB_RELEASE_TAG_PREFIX = 'https://github.com/nhkim556/TinyTree/releases/tag/'

function parseSemver(raw: string): [number, number, number] | null {
  const clean = raw.trim().replace(/^v/i, '').split('-')[0]
  const parts = clean.split('.')
  if (parts.length < 2) return null
  const major = Number(parts[0])
  const minor = Number(parts[1])
  const patch = Number(parts[2] ?? '0')
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) return null
  if (major < 0 || minor < 0 || patch < 0) return null
  return [major, minor, patch]
}

/**
 * Returns true if `latestTag` (e.g. "v0.1.5") is strictly newer than `currentVersion` (e.g. "0.1.4").
 */
export function isNewerVersion(currentVersion: string, latestTag: string): boolean {
  const cur = parseSemver(currentVersion)
  const lat = parseSemver(latestTag)
  if (!cur || !lat) return false
  if (lat[0] !== cur[0]) return lat[0] > cur[0]
  if (lat[1] !== cur[1]) return lat[1] > cur[1]
  return lat[2] > cur[2]
}

/**
 * Normalizes a semver version string into a `vX.Y.Z` tag (returns null if invalid).
 */
export function normalizeVersionTag(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const parsed = parseSemver(raw)
  if (!parsed) return null
  return `v${parsed[0]}.${parsed[1]}.${parsed[2]}`
}

/**
 * Builds a safe GitHub release tag URL or falls back to the latest releases page.
 */
export function buildReleaseTagUrl(rawVersion: string | null | undefined): string {
  const tag = normalizeVersionTag(rawVersion)
  return tag ? `${GITHUB_RELEASE_TAG_PREFIX}${tag}` : GITHUB_RELEASES_PAGE_URL
}

/**
 * Native background auto-update (electron-updater) runs on packaged Windows builds.
 * Unsigned macOS builds gracefully fall back to opening the GitHub Releases page.
 */
export function supportsNativeAutoUpdate(platform: string, isPackaged: boolean): boolean {
  return platform === 'win32' && isPackaged
}

export function clampDownloadPercent(raw: number): number {
  if (!Number.isFinite(raw)) return 0
  return Math.max(0, Math.min(100, Math.round(raw)))
}

export function shouldThrottleBackgroundCheck(
  lastCheckedAtMs: number,
  nowMs: number,
  minIntervalMs = 10 * 60_000
): boolean {
  if (lastCheckedAtMs <= 0) return false
  return nowMs - lastCheckedAtMs < minIntervalMs
}

export interface UpdatePillPresentation {
  label: string
  title: string
  kind: 'downloading' | 'ready' | 'manual'
}

/**
 * Maps current AutoUpdateState to a compact 1-row floating dock pill (or null when hidden/DND).
 */
export function getUpdatePillPresentation(
  state: AutoUpdateState | null,
  dndEnabled: boolean
): UpdatePillPresentation | null {
  if (!state || dndEnabled) return null

  const shortVer = state.latestVersion ? state.latestVersion.replace(/^v/i, '') : ''

  if (state.phase === 'downloaded' && state.latestVersion) {
    return {
      label: `🔄 ${shortVer}`,
      title: `새 버전 ${state.latestVersion} 다운로드 완료 · 클릭하면 재시작하여 자동 업데이트돼요`,
      kind: 'ready'
    }
  }

  if (state.phase === 'downloading') {
    const pct = clampDownloadPercent(state.progressPercent)
    return {
      label: `⬇ ${pct}%`,
      title: state.latestVersion
        ? `새 버전 ${state.latestVersion} 백그라운드 다운로드 중 (${pct}%)`
        : `업데이트 백그라운드 다운로드 중 (${pct}%)`,
      kind: 'downloading'
    }
  }

  if (state.phase === 'available' && !state.canAutoInstall && state.latestVersion) {
    return {
      label: `⬆ ${shortVer}`,
      title: `새 버전 ${state.latestVersion} 다운로드 페이지 열기`,
      kind: 'manual'
    }
  }

  return null
}
