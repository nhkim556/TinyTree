import { ALERT_BANNER_MS, ALERT_FIREWORKS_MS } from './timeEngine'

export type PomodoroPhase = 'focus' | 'break'
export type PomodoroStatus = 'idle' | 'running' | 'paused'

export interface PomodoroPreset {
  id: string
  label: string
  focusMinutes: number
  breakMinutes: number
}

export const POMODORO_PRESETS: readonly PomodoroPreset[] = [
  { id: '25-5', label: '25분 집중 · 5분 휴식', focusMinutes: 25, breakMinutes: 5 },
  { id: '50-10', label: '50분 집중 · 10분 휴식', focusMinutes: 50, breakMinutes: 10 },
  { id: '15-3', label: '15분 집중 · 3분 휴식', focusMinutes: 15, breakMinutes: 3 }
]

export interface PomodoroAlert {
  finishedPhase: PomodoroPhase
  triggeredAtMs: number
}

export function formatCountdownSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const mm = Math.floor(safe / 60)
  const ss = safe % 60
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

export function getLocalDayStamp(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`
}

export function isPomodoroFireworksActive(alert: PomodoroAlert | null, nowMs: number): boolean {
  if (!alert) return false
  const elapsed = nowMs - alert.triggeredAtMs
  return elapsed >= 0 && elapsed < ALERT_FIREWORKS_MS
}

export function isPomodoroBannerActive(alert: PomodoroAlert | null, nowMs: number): boolean {
  if (!alert) return false
  const elapsed = nowMs - alert.triggeredAtMs
  return elapsed >= 0 && elapsed < ALERT_BANNER_MS
}
