import type {
  LightMode,
  SceneSnapshot,
  ScheduleItem,
  TimeOfDayPhase,
  TinyTreeConfig
} from './types'

export const DEFAULT_CONFIG: TinyTreeConfig = {
  elfWorkStartHour: 9,
  elfWorkEndHour: 18,
  santaWindows: [
    { hour: 11, minute: 0, durationMinutes: 15 },
    { hour: 17, minute: 0, durationMinutes: 15 }
  ]
}

export function getMinutesSinceMidnight(date: Date): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

export function getTimeOfDayPhase(date: Date): TimeOfDayPhase {
  const hour = date.getHours()
  if (hour >= 5 && hour < 8) return 'dawn'
  if (hour >= 8 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  if (hour >= 17 && hour < 21) return 'evening'
  return 'night'
}

export function computeDecorationProgress(
  date: Date,
  config: TinyTreeConfig = DEFAULT_CONFIG
): number {
  const mins = getMinutesSinceMidnight(date)
  const start = config.elfWorkStartHour * 60
  const end = config.elfWorkEndHour * 60
  if (mins < start) return 0
  if (mins >= end) return 1
  return (mins - start) / (end - start)
}

export function areElvesWorking(
  date: Date,
  config: TinyTreeConfig = DEFAULT_CONFIG
): boolean {
  const mins = getMinutesSinceMidnight(date)
  return mins >= config.elfWorkStartHour * 60 && mins < config.elfWorkEndHour * 60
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

export function getImminentSchedules(
  now: Date,
  schedules: ScheduleItem[]
): ScheduleItem[] {
  const nowMs = now.getTime()
  return schedules.filter((item) => {
    if (item.acknowledged) return false
    const dueMs = new Date(item.dueAt).getTime()
    if (Number.isNaN(dueMs)) return false
    const windowMs = Math.max(1, item.alertMinutesBefore) * 60_000
    const diffMs = dueMs - nowMs
    // Trigger from alertMinutesBefore before dueAt up until 5 minutes past dueAt
    return diffMs <= windowMs && diffMs >= -5 * 60_000
  })
}

export function computeSnowIntensity(phase: TimeOfDayPhase): number {
  switch (phase) {
    case 'dawn':
      return 0.45
    case 'morning':
      return 0.25
    case 'afternoon':
      return 0.35
    case 'evening':
      return 0.75
    case 'night':
      return 0.95
  }
}

export function computeCandleGlow(phase: TimeOfDayPhase): number {
  switch (phase) {
    case 'dawn':
      return 0.65
    case 'morning':
      return 0.35
    case 'afternoon':
      return 0.4
    case 'evening':
      return 0.9
    case 'night':
      return 1.0
  }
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
  const imminentSchedules = getImminentSchedules(now, schedules)

  let lightMode: LightMode = 'ambient-twinkle'
  if (imminentSchedules.length > 0) {
    lightMode = 'urgent-blink'
  } else if (decorationProgress < 0.05 && phase === 'morning') {
    lightMode = 'off'
  }

  return {
    nowIso: now.toISOString(),
    phase,
    decorationProgress,
    elvesWorking,
    santaPresent,
    snowIntensity: computeSnowIntensity(phase),
    candleGlow: computeCandleGlow(phase),
    lightMode,
    imminentSchedules
  }
}
