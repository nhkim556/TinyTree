import { createHash } from 'crypto'

export interface DeviceTelemetryRecord {
  /** First 16 hex chars of SHA-256(mailboxCode) — anonymous unique device key (zero PII) */
  codeHash: string
  firstSeenAt: string
  lastSeenAt: string
  /** YYYY-MM-DD in KST (UTC+9) */
  lastActiveDay: string
  /** Rolling sorted list of recent KST active dates (up to 35 days) */
  activeDays: string[]
  /** Semver string (e.g. "1.0.7") or "legacy" for older clients */
  appVersion: string
  /** "win32" | "darwin" | "linux" | "web" | "unknown" */
  platform: string
}

export interface DailyTrendPoint {
  date: string
  dau: number
  newDevices: number
}

export interface TelemetryStatsSnapshot {
  generatedAt: string
  kstDate: string
  onlineNow: number
  peakOnlineToday: number
  totalUniqueDevices: number
  newToday: number
  dau: number
  wau: number
  mau: number
  byVersion: Record<string, number>
  byPlatform: Record<string, number>
  dailyTrend: DailyTrendPoint[]
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const MAX_ACTIVE_DAYS_RETAINED = 35
const MAX_TRACKED_DEVICES = 10_000

const ALLOWED_PLATFORMS = new Set(['win32', 'darwin', 'linux', 'web'])
const VERSION_REGEX = /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]{1,20})?$/

export function hashDeviceCode(code: string): string {
  return createHash('sha256').update(code.trim().toUpperCase()).digest('hex').slice(0, 16)
}

export function formatKstDate(date: Date): string {
  const kst = new Date(date.getTime() + KST_OFFSET_MS)
  const y = kst.getUTCFullYear()
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0')
  const d = String(kst.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getRecentKstDates(now: Date, days: number): string[] {
  const out: string[] = []
  for (let i = days - 1; i >= 0; i--) {
    out.push(formatKstDate(new Date(now.getTime() - i * 86_400_000)))
  }
  return out
}

export function sanitizeAppVersion(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const clean = raw.trim()
  if (!VERSION_REGEX.test(clean)) return undefined
  return clean
}

export function sanitizePlatform(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const clean = raw.trim().toLowerCase()
  return ALLOWED_PLATFORMS.has(clean) ? clean : undefined
}

export class TelemetryTracker {
  private readonly devices = new Map<string, DeviceTelemetryRecord>()
  private readonly hydratedHashes = new Set<string>()
  private readonly dirtyHashes = new Set<string>()
  private hydrationComplete = true
  private peakDate = ''
  private peakOnline = 0

  setHydrationComplete(complete: boolean): void {
    this.hydrationComplete = complete
  }

  hydrate(records: DeviceTelemetryRecord[]): void {
    for (const raw of records) {
      if (!raw || typeof raw.codeHash !== 'string' || !/^[a-f0-9]{16}$/i.test(raw.codeHash)) {
        continue
      }
      const platform = sanitizePlatform(raw.platform) ?? 'unknown'
      if (platform === 'web') continue
      const activeDays = Array.isArray(raw.activeDays)
        ? Array.from(
            new Set(
              raw.activeDays.filter(
                (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
              )
            )
          )
            .sort()
            .slice(-MAX_ACTIVE_DAYS_RETAINED)
        : []
      const lastActiveDay =
        typeof raw.lastActiveDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastActiveDay)
          ? raw.lastActiveDay
          : activeDays[activeDays.length - 1] ?? formatKstDate(new Date(raw.lastSeenAt || Date.now()))
      if (lastActiveDay && !activeDays.includes(lastActiveDay)) {
        activeDays.push(lastActiveDay)
        activeDays.sort()
      }
      this.devices.set(raw.codeHash, {
        codeHash: raw.codeHash,
        firstSeenAt: raw.firstSeenAt || raw.lastSeenAt || new Date().toISOString(),
        lastSeenAt: raw.lastSeenAt || raw.firstSeenAt || new Date().toISOString(),
        lastActiveDay,
        activeDays: activeDays.slice(-MAX_ACTIVE_DAYS_RETAINED),
        appVersion: sanitizeAppVersion(raw.appVersion) ?? 'legacy',
        platform
      })
      this.hydratedHashes.add(raw.codeHash)
    }
    this.pruneIfNeeded()
  }

  markPersistFailed(codeHash: string): void {
    this.dirtyHashes.add(codeHash)
  }

  recordActivity(
    mailboxCode: string,
    meta?: { appVersion?: unknown; platform?: unknown },
    now: Date = new Date()
  ): { record: DeviceTelemetryRecord | null; shouldPersist: boolean } {
    const nextPlatform = sanitizePlatform(meta?.platform)
    // Exclude browser web-preview sessions from desktop install / DAU metrics
    if (nextPlatform === 'web') {
      return { record: null, shouldPersist: false }
    }

    const codeHash = hashDeviceCode(mailboxCode)
    const nowIso = now.toISOString()
    const todayKst = formatKstDate(now)
    const nextVersion = sanitizeAppVersion(meta?.appVersion)

    const existing = this.devices.get(codeHash)
    if (!existing) {
      const created: DeviceTelemetryRecord = {
        codeHash,
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
        lastActiveDay: todayKst,
        activeDays: [todayKst],
        appVersion: nextVersion ?? 'legacy',
        platform: nextPlatform ?? 'unknown'
      }
      this.devices.set(codeHash, created)
      this.pruneIfNeeded()
      // Never overwrite an unknown codeHash in Firestore if cold-start hydration failed/truncated
      const canPersist = this.hydrationComplete
      return { record: created, shouldPersist: canPersist }
    }

    const dayChanged = existing.lastActiveDay !== todayKst
    const versionChanged = Boolean(nextVersion && nextVersion !== existing.appVersion)
    const platformChanged = Boolean(nextPlatform && nextPlatform !== existing.platform)
    const retryNeeded = this.dirtyHashes.has(codeHash)

    existing.lastSeenAt = nowIso
    existing.lastActiveDay = todayKst
    if (!existing.activeDays.includes(todayKst)) {
      existing.activeDays.push(todayKst)
      existing.activeDays.sort()
      if (existing.activeDays.length > MAX_ACTIVE_DAYS_RETAINED) {
        existing.activeDays = existing.activeDays.slice(-MAX_ACTIVE_DAYS_RETAINED)
      }
    }
    if (nextVersion) existing.appVersion = nextVersion
    if (nextPlatform) existing.platform = nextPlatform

    const meaningfulChange = dayChanged || versionChanged || platformChanged || retryNeeded
    const canPersist = this.hydrationComplete || this.hydratedHashes.has(codeHash)
    const shouldPersist = meaningfulChange && canPersist
    if (shouldPersist) {
      this.dirtyHashes.delete(codeHash)
    }

    return { record: existing, shouldPersist }
  }

  recordOnlineCount(uniqueOnlineCount: number, now: Date = new Date()): void {
    const todayKst = formatKstDate(now)
    if (this.peakDate !== todayKst) {
      this.peakDate = todayKst
      this.peakOnline = uniqueOnlineCount
    } else if (uniqueOnlineCount > this.peakOnline) {
      this.peakOnline = uniqueOnlineCount
    }
  }

  buildSnapshot(uniqueOnlineCount: number, now: Date = new Date()): TelemetryStatsSnapshot {
    const todayKst = formatKstDate(now)
    this.recordOnlineCount(uniqueOnlineCount, now)

    const last7Set = new Set(getRecentKstDates(now, 7))
    const last30Set = new Set(getRecentKstDates(now, 30))
    const trendDates = getRecentKstDates(now, 14)
    const trendDau = new Map<string, number>(trendDates.map((d) => [d, 0]))
    const trendNew = new Map<string, number>(trendDates.map((d) => [d, 0]))

    let dau = 0
    let wau = 0
    let mau = 0
    let newToday = 0
    const versionCounts = new Map<string, number>()
    const platformCounts = new Map<string, number>()

    for (const dev of this.devices.values()) {
      const firstDay = formatKstDate(new Date(dev.firstSeenAt))
      if (firstDay === todayKst) newToday += 1
      if (trendNew.has(firstDay)) {
        trendNew.set(firstDay, (trendNew.get(firstDay) ?? 0) + 1)
      }

      let seen7 = false
      let seen30 = false
      for (const day of dev.activeDays) {
        if (day === todayKst) dau += 1
        if (last7Set.has(day)) seen7 = true
        if (last30Set.has(day)) seen30 = true
        if (trendDau.has(day)) {
          trendDau.set(day, (trendDau.get(day) ?? 0) + 1)
        }
      }
      if (seen7) wau += 1
      if (seen30) mau += 1

      versionCounts.set(dev.appVersion, (versionCounts.get(dev.appVersion) ?? 0) + 1)
      platformCounts.set(dev.platform, (platformCounts.get(dev.platform) ?? 0) + 1)
    }

    const byVersion: Record<string, number> = {}
    for (const [k, v] of Array.from(versionCounts.entries()).sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))) {
      byVersion[k] = v
    }

    const byPlatform: Record<string, number> = {}
    for (const [k, v] of Array.from(platformCounts.entries()).sort((a, b) => b[1] - a[1])) {
      byPlatform[k] = v
    }

    return {
      generatedAt: now.toISOString(),
      kstDate: todayKst,
      onlineNow: uniqueOnlineCount,
      peakOnlineToday: this.peakOnline,
      totalUniqueDevices: this.devices.size,
      newToday,
      dau,
      wau,
      mau,
      byVersion,
      byPlatform,
      dailyTrend: trendDates.map((date) => ({
        date,
        dau: trendDau.get(date) ?? 0,
        newDevices: trendNew.get(date) ?? 0
      }))
    }
  }

  private pruneIfNeeded(): void {
    if (this.devices.size <= MAX_TRACKED_DEVICES) return
    const sorted = Array.from(this.devices.values()).sort(
      (a, b) => new Date(a.lastSeenAt).getTime() - new Date(b.lastSeenAt).getTime()
    )
    const toRemove = this.devices.size - MAX_TRACKED_DEVICES
    for (let i = 0; i < toRemove; i++) {
      const h = sorted[i].codeHash
      this.devices.delete(h)
      this.dirtyHashes.delete(h)
      this.hydratedHashes.delete(h)
    }
  }
}

function escapeHtml(raw: string): string {
  return raw.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })
}

const PLATFORM_LABELS: Record<string, string> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
  web: 'Web Preview',
  unknown: '구버전 / 미확인'
}

export function renderStatsHtml(
  stats: TelemetryStatsSnapshot,
  extra?: { letters: number; anonymousLetters: number }
): string {
  const maxDau = Math.max(1, ...stats.dailyTrend.map((d) => d.dau))
  const totalForBars = Math.max(1, stats.totalUniqueDevices)

  const trendBars = stats.dailyTrend
    .map((pt) => {
      const pct = Math.round((pt.dau / maxDau) * 100)
      const label = pt.date.slice(5)
      const isToday = pt.date === stats.kstDate
      return `<div class="bar-col">
        <span class="bar-val">${pt.dau}${pt.newDevices > 0 ? `<small>+${pt.newDevices}</small>` : ''}</span>
        <div class="bar-track"><div class="bar-fill ${isToday ? 'today' : ''}" style="height:${Math.max(4, pct)}%"></div></div>
        <span class="bar-lbl">${escapeHtml(label)}</span>
      </div>`
    })
    .join('')

  const versionRows = Object.entries(stats.byVersion)
    .map(([ver, count]) => {
      const pct = Math.round((count / totalForBars) * 100)
      const displayVer = ver === 'legacy' ? 'v1.0.6 이하 (구버전)' : `v${ver}`
      return `<div class="dist-row">
        <div class="dist-meta"><strong>${escapeHtml(displayVer)}</strong><span>${count}대 (${pct}%)</span></div>
        <div class="dist-track"><div class="dist-fill" style="width:${pct}%"></div></div>
      </div>`
    })
    .join('') || '<p class="empty">아직 집계된 기기가 없어요.</p>'

  const platformRows = Object.entries(stats.byPlatform)
    .map(([plat, count]) => {
      const pct = Math.round((count / totalForBars) * 100)
      const label = PLATFORM_LABELS[plat] ?? plat
      return `<div class="dist-row">
        <div class="dist-meta"><strong>${escapeHtml(label)}</strong><span>${count}대 (${pct}%)</span></div>
        <div class="dist-track"><div class="dist-fill alt" style="width:${pct}%"></div></div>
      </div>`
    })
    .join('') || '<p class="empty">아직 집계된 기기가 없어요.</p>'

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>TinyTree 실사용자 통계 대시보드</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 28px 18px 40px; background: #faf7f2; color: #18251d; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif; }
  .wrap { max-width: 820px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
  header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; border-bottom: 1.5px solid #e2d9cb; padding-bottom: 12px; }
  h1 { margin: 0; font-size: 20px; color: #1e5631; }
  .sub { font-size: 12px; color: #5c6d63; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
  .card { background: #fff; border: 1.5px solid #e6dfd3; border-radius: 12px; padding: 14px 16px; box-shadow: 0 2px 8px rgba(24,37,29,0.04); }
  .kpi-label { font-size: 12px; color: #5c6d63; font-weight: 600; }
  .kpi-val { font-size: 28px; font-weight: 800; margin-top: 4px; color: #18251d; }
  .kpi-val.live { color: #15803d; }
  .kpi-note { font-size: 11px; color: #75847a; margin-top: 3px; }
  h2 { margin: 0 0 12px; font-size: 14px; color: #1e5631; }
  .bars { display: grid; grid-template-columns: repeat(14, 1fr); gap: 6px; align-items: end; height: 150px; padding-top: 18px; }
  .bar-col { display: flex; flex-direction: column; align-items: center; gap: 4px; height: 100%; }
  .bar-val { font-size: 10px; font-weight: 700; color: #334155; white-space: nowrap; }
  .bar-val small { color: #15803d; margin-left: 1px; font-weight: 700; }
  .bar-track { flex: 1; width: 100%; max-width: 28px; background: #f1ece3; border-radius: 6px; display: flex; align-items: flex-end; overflow: hidden; }
  .bar-fill { width: 100%; background: #4ade80; border-radius: 6px 6px 0 0; }
  .bar-fill.today { background: #1e5631; }
  .bar-lbl { font-size: 9.5px; color: #64748b; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
  .dist-row { margin-bottom: 10px; }
  .dist-row:last-child { margin-bottom: 0; }
  .dist-meta { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px; }
  .dist-track { height: 8px; background: #f1ece3; border-radius: 999px; overflow: hidden; }
  .dist-fill { height: 100%; background: #1e5631; border-radius: 999px; }
  .dist-fill.alt { background: #d97706; }
  .empty { margin: 0; font-size: 12px; color: #75847a; }
  footer { font-size: 11px; color: #75847a; text-align: center; }
</style>
</head>
<body>
  <main class="wrap">
    <header>
      <h1>🎄 TinyTree 실사용자 통계</h1>
      <span class="sub">기준일(KST): ${escapeHtml(stats.kstDate)} · 봇 제외 고유 기기 집계 (개인정보 수집 없음)</span>
    </header>

    <section class="grid">
      <div class="card">
        <div class="kpi-label">🟢 현재 실시간 접속</div>
        <div class="kpi-val live">${stats.onlineNow}</div>
        <div class="kpi-note">오늘 최고 동접 ${stats.peakOnlineToday}명</div>
      </div>
      <div class="card">
        <div class="kpi-label">📅 오늘 켠 사람 (DAU)</div>
        <div class="kpi-val">${stats.dau}</div>
        <div class="kpi-note">오늘 신규 설치 +${stats.newToday}</div>
      </div>
      <div class="card">
        <div class="kpi-label">📈 최근 7일 (WAU)</div>
        <div class="kpi-val">${stats.wau}</div>
        <div class="kpi-note">최근 30일(MAU) ${stats.mau}명</div>
      </div>
      <div class="card">
        <div class="kpi-label">💻 누적 고유 설치</div>
        <div class="kpi-val">${stats.totalUniqueDevices}</div>
        <div class="kpi-note">${extra ? `편지 ${extra.letters}통 · 익명 ${extra.anonymousLetters}통` : '중복 제거 고유 기기'}</div>
      </div>
    </section>

    <section class="card">
      <h2>최근 14일 일별 활성 사용자 (DAU · 초록 숫자는 신규)</h2>
      <div class="bars">${trendBars}</div>
    </section>

    <section class="two-col">
      <div class="card">
        <h2>📦 앱 버전별 분포</h2>
        ${versionRows}
      </div>
      <div class="card">
        <h2>🖥️ OS별 분포</h2>
        ${platformRows}
      </div>
    </section>

    <footer>개인정보(이메일·IP·닉네임·편지 내용)는 일절 저장하지 않으며 익명 해시 기반 기기 수만 집계합니다.</footer>
  </main>
</body>
</html>`
}
