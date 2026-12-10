export interface UpdateCheckResult {
  currentVersion: string
  latestVersion: string | null
  hasUpdate: boolean
  releaseUrl: string
}

export const GITHUB_RELEASES_API_URL =
  'https://api.github.com/repos/nhkim556/TinyTree/releases/latest'
export const GITHUB_RELEASES_PAGE_URL = 'https://github.com/nhkim556/TinyTree/releases/latest'

function parseSemver(raw: string): [number, number, number] | null {
  const clean = raw.trim().replace(/^v/i, '').split('-')[0]
  const parts = clean.split('.')
  if (parts.length < 2) return null
  const major = Number(parts[0])
  const minor = Number(parts[1])
  const patch = Number(parts[2] ?? '0')
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) return null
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
