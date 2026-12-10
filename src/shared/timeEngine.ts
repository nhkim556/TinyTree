import type {
  LightMode,
  RareVisitorWindow,
  SceneSnapshot,
  ScheduleItem,
  ThemeId,
  ThemePreference,
  TimeOfDayPhase,
  TinyTreeConfig
} from './types'

export function resolveThemeId(preference: ThemePreference, now: Date): ThemeId {
  if (preference !== 'auto') return preference
  const month = now.getMonth() + 1 // 1..12
  // Spring: March - May (extendable to summer/autumn later)
  if (month >= 3 && month <= 5) return 'spring'
  return 'xmas'
}

export const DEFAULT_CONFIG: TinyTreeConfig = {
  elfWorkStartHour: 9,
  elfWorkEndHour: 18,
  santaWindows: [
    { hour: 11, minute: 0, durationMinutes: 15 },
    { hour: 17, minute: 0, durationMinutes: 15 }
  ]
}

export function hashSeed(input: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Generates 2 random non-overlapping 15-minute Santa visits strictly between 09:00 and 19:00
 * for the given local calendar date and user seed.
 */
export function generateDailySantaWindows(date: Date, seed = 0): RareVisitorWindow[] {
  const dayKey =
    date.getFullYear() * 10_000 + (date.getMonth() + 1) * 100 + date.getDate()
  const rand = mulberry32((dayKey ^ (seed * 2654435761)) >>> 0)
  const durationMinutes = 15

  // Visit 1: 09:00 (540) .. 13:30 (810) -> finishes by 13:45
  const morningStart = 540 + Math.floor(rand() * (810 - 540 + 1))
  // Visit 2: 14:00 (840) .. 18:45 (1125) -> finishes by 19:00
  const afternoonStart = 840 + Math.floor(rand() * (1125 - 840 + 1))

  return [
    {
      hour: Math.floor(morningStart / 60),
      minute: morningStart % 60,
      durationMinutes
    },
    {
      hour: Math.floor(afternoonStart / 60),
      minute: afternoonStart % 60,
      durationMinutes
    }
  ]
}

export function getMinutesSinceMidnight(date: Date): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

export function formatClock(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function getTimeOfDayPhase(date: Date): TimeOfDayPhase {
  const hour = date.getHours()
  if (hour >= 5 && hour < 8) return 'dawn'
  if (hour >= 8 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  if (hour >= 17 && hour < 21) return 'evening'
  return 'night'
}

export function getElfWorkRangeMinutes(config: TinyTreeConfig = DEFAULT_CONFIG): {
  start: number
  end: number
} {
  const start = config.elfWorkStartHour * 60 + (config.elfWorkStartMinute ?? 0)
  const rawEnd = config.elfWorkEndHour * 60 + (config.elfWorkEndMinute ?? 0)
  const end = rawEnd > start ? rawEnd : Math.min(24 * 60, start + 60)
  return { start, end }
}

export function computeDecorationProgress(
  date: Date,
  config: TinyTreeConfig = DEFAULT_CONFIG
): number {
  const mins = getMinutesSinceMidnight(date)
  const { start, end } = getElfWorkRangeMinutes(config)
  if (mins < start) return 0
  if (mins >= end) return 1
  return (mins - start) / (end - start)
}

export function areElvesWorking(
  date: Date,
  config: TinyTreeConfig = DEFAULT_CONFIG
): boolean {
  const mins = getMinutesSinceMidnight(date)
  const { start, end } = getElfWorkRangeMinutes(config)
  return mins >= start && mins < end
}

export function getSantaVisitProgress(
  date: Date,
  config: TinyTreeConfig = DEFAULT_CONFIG
): number {
  const mins = getMinutesSinceMidnight(date)
  for (const win of config.santaWindows) {
    const start = win.hour * 60 + win.minute
    const end = start + win.durationMinutes
    if (mins >= start && mins < end) {
      return (mins - start) / win.durationMinutes
    }
  }
  return 0
}

export function isSantaPresent(
  date: Date,
  config: TinyTreeConfig = DEFAULT_CONFIG
): boolean {
  const mins = getMinutesSinceMidnight(date)
  return config.santaWindows.some((win) => {
    const start = win.hour * 60 + win.minute
    const end = start + win.durationMinutes
    return mins >= start && mins < end
  })
}

export const ALERT_FIREWORKS_MS = 60_000
export const ALERT_BANNER_MS = 120_000
export const ALERT_AUTO_DISMISS_MS = ALERT_FIREWORKS_MS

export function getImminentSchedules(
  now: Date,
  schedules: ScheduleItem[],
  durationMs: number = ALERT_BANNER_MS
): ScheduleItem[] {
  const nowMs = now.getTime()
  return schedules
    .filter((item) => {
      if (item.acknowledged) return false
      const dueMs = new Date(item.dueAt).getTime()
      if (Number.isNaN(dueMs)) return false
      const windowMs = Math.max(1, item.alertMinutesBefore) * 60_000
      const baseTriggerMs = dueMs - windowMs
      const createdMs = item.createdAt ? new Date(item.createdAt).getTime() : Number.NaN
      // If created while already inside its alert window, trigger immediately on creation
      const triggerMs =
        !Number.isNaN(createdMs) && createdMs > baseTriggerMs && createdMs <= dueMs
          ? createdMs
          : baseTriggerMs
      const elapsedSinceTrigger = nowMs - triggerMs
      return elapsedSinceTrigger >= 0 && elapsedSinceTrigger < durationMs
    })
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
}

export function formatScheduleCountdown(now: Date, dueAtIso: string): string {
  const diffMin = Math.ceil((new Date(dueAtIso).getTime() - now.getTime()) / 60_000)
  if (diffMin <= 0) return '지금 시작!'
  if (diffMin < 60) return `${diffMin}분 전`
  const h = Math.floor(diffMin / 60)
  const m = diffMin % 60
  return m > 0 ? `${h}시간 ${m}분 전` : `${h}시간 전`
}

export function computeSnowIntensity(phase: TimeOfDayPhase): number {
  switch (phase) {
    case 'dawn':
      return 0.45
    case 'morning':
      return 0.25
    case 'afternoon':
      return 0.4
    case 'evening':
      return 0.78
    case 'night':
      return 1.0
  }
}

export function computeCandleGlow(phase: TimeOfDayPhase): number {
  switch (phase) {
    case 'dawn':
      return 0.65
    case 'morning':
      return 0.35
    case 'afternoon':
      return 0.45
    case 'evening':
      return 0.9
    case 'night':
      return 1.0
  }
}

export function computeAmbientLightBrightness(phase: TimeOfDayPhase): number {
  switch (phase) {
    case 'dawn':
      return 0.7
    case 'morning':
      return 0.45
    case 'afternoon':
      return 0.55
    case 'evening':
      return 0.92
    case 'night':
      return 1.0
  }
}

export const COMPLETION_CELEBRATION_MINUTES = 2

export function isCompletionCelebration(
  date: Date,
  config: TinyTreeConfig = DEFAULT_CONFIG
): boolean {
  const mins = getMinutesSinceMidnight(date)
  const { end } = getElfWorkRangeMinutes(config)
  return mins >= end && mins < end + COMPLETION_CELEBRATION_MINUTES
}

export function evaluateScene(
  now: Date,
  schedules: ScheduleItem[],
  config: TinyTreeConfig = DEFAULT_CONFIG
): SceneSnapshot {
  const phase = getTimeOfDayPhase(now)
  const decorationProgress = computeDecorationProgress(now, config)
  const elvesWorking = areElvesWorking(now, config)
  const santaPresent = isSantaPresent(now, config)
  const santaVisitProgress = santaPresent ? getSantaVisitProgress(now, config) : 0
  const imminentSchedules = getImminentSchedules(now, schedules, ALERT_BANNER_MS)
  const fireworksSchedules = getImminentSchedules(now, schedules, ALERT_FIREWORKS_MS)
  const completionCelebration = isCompletionCelebration(now, config)

  const { start: workStartMin } = getElfWorkRangeMinutes(config)
  let lightMode: LightMode = 'ambient-twinkle'
  if (fireworksSchedules.length > 0) {
    lightMode = 'urgent-blink'
  } else if (decorationProgress === 0 && getMinutesSinceMidnight(now) < workStartMin && now.getHours() >= 5) {
    lightMode = 'off'
  }

  return {
    nowIso: now.toISOString(),
    clockLabel: formatClock(now),
    phase,
    decorationProgress,
    elvesWorking,
    santaPresent,
    santaVisitProgress,
    snowIntensity: computeSnowIntensity(phase),
    candleGlow: computeCandleGlow(phase),
    ambientLightBrightness: computeAmbientLightBrightness(phase),
    lightMode,
    completionCelebration,
    imminentSchedules
  }
}
