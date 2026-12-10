import { describe, expect, it } from 'vitest'
import {
  formatCountdownSeconds,
  getLocalDayStamp,
  isPomodoroBannerActive,
  isPomodoroFireworksActive,
  POMODORO_PRESETS
} from './pomodoro'

describe('TinyTree Pomodoro helpers', () => {
  it('formats countdown seconds cleanly as MM:SS', () => {
    expect(formatCountdownSeconds(1500)).toBe('25:00')
    expect(formatCountdownSeconds(65)).toBe('01:05')
    expect(formatCountdownSeconds(0)).toBe('00:00')
    expect(formatCountdownSeconds(-10)).toBe('00:00')
  })

  it('keeps completion fireworks for 1 minute and alert banner for 2 minutes', () => {
    const startMs = 1_000_000
    const alert = { finishedPhase: 'focus' as const, triggeredAtMs: startMs }

    expect(isPomodoroFireworksActive(alert, startMs + 30_000)).toBe(true)
    expect(isPomodoroBannerActive(alert, startMs + 30_000)).toBe(true)

    // After 1 minute: fireworks stop, banner remains visible until 2 minutes
    expect(isPomodoroFireworksActive(alert, startMs + 60_000)).toBe(false)
    expect(isPomodoroBannerActive(alert, startMs + 90_000)).toBe(true)

    // After 2 minutes: banner auto-dismisses
    expect(isPomodoroBannerActive(alert, startMs + 120_000)).toBe(false)
    expect(isPomodoroBannerActive(null, startMs)).toBe(false)
  })

  it('provides classic office/student Pomodoro presets and YYYY-MM-DD local day stamp', () => {
    expect(POMODORO_PRESETS.map((p) => p.id)).toEqual(['25-5', '50-10', '15-3'])
    expect(getLocalDayStamp(new Date(2026, 11, 10, 9, 0, 0))).toBe('2026-12-10')
  })
})
