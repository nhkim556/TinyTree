import { describe, expect, it } from 'vitest'
import {
  areElvesWorking,
  computeDecorationProgress,
  evaluateScene,
  formatScheduleCountdown,
  getSantaVisitProgress,
  isSantaPresent,
  resolveThemeId
} from './timeEngine'
import type { ScheduleItem } from './types'

function localDate(hour: number, minute = 0): Date {
  return new Date(2026, 11, 24, hour, minute, 0, 0)
}

describe('TinyTree timeEngine', () => {
  it('progresses elf tree decoration from 09:00 to 18:00', () => {
    expect(computeDecorationProgress(localDate(8, 30))).toBe(0)
    expect(areElvesWorking(localDate(8, 30))).toBe(false)

    expect(computeDecorationProgress(localDate(9, 0))).toBe(0)
    expect(areElvesWorking(localDate(9, 0))).toBe(true)

    expect(computeDecorationProgress(localDate(13, 30))).toBeCloseTo(0.5, 5)
    expect(areElvesWorking(localDate(13, 30))).toBe(true)

    expect(computeDecorationProgress(localDate(18, 0))).toBe(1)
    expect(areElvesWorking(localDate(18, 0))).toBe(false)
  })

  it('shows Santa only around 11:00 and 17:00 with visit progress', () => {
    expect(isSantaPresent(localDate(10, 59))).toBe(false)
    expect(isSantaPresent(localDate(11, 0))).toBe(true)
    expect(getSantaVisitProgress(localDate(11, 7))).toBeCloseTo(7 / 15, 3)
    expect(isSantaPresent(localDate(11, 15))).toBe(false)

    expect(isSantaPresent(localDate(16, 59))).toBe(false)
    expect(isSantaPresent(localDate(17, 0))).toBe(true)
    expect(getSantaVisitProgress(localDate(17, 10))).toBeCloseTo(10 / 15, 3)
    expect(isSantaPresent(localDate(17, 15))).toBe(false)
  })

  it('switches lights to urgent-blink when a schedule is imminent and sorts by soonest', () => {
    const soon = localDate(15, 0)
    const later = localDate(15, 4)
    const schedules: ScheduleItem[] = [
      {
        id: 'later',
        title: '팀 미팅',
        dueAt: later.toISOString(),
        alertMinutesBefore: 15
      },
      {
        id: 'soon',
        title: '디자인 리뷰',
        dueAt: soon.toISOString(),
        alertMinutesBefore: 10
      }
    ]

    const early = evaluateScene(localDate(14, 40), schedules)
    expect(early.lightMode).toBe('ambient-twinkle')
    expect(early.imminentSchedules).toHaveLength(0)

    const imminent = evaluateScene(localDate(14, 52), schedules)
    expect(imminent.lightMode).toBe('urgent-blink')
    expect(imminent.imminentSchedules.map((s) => s.id)).toEqual(['soon', 'later'])
    expect(formatScheduleCountdown(localDate(14, 52), soon.toISOString())).toBe('8분 전')

    const acknowledged = evaluateScene(
      localDate(14, 52),
      schedules.map((s) => ({ ...s, acknowledged: true }))
    )
    expect(acknowledged.lightMode).toBe('ambient-twinkle')
  })

  it('increases snow and candle glow during evening and night', () => {
    const morning = evaluateScene(localDate(10, 0), [])
    const night = evaluateScene(localDate(22, 0), [])
    expect(night.snowIntensity).toBeGreaterThan(morning.snowIntensity)
    expect(night.candleGlow).toBeGreaterThan(morning.candleGlow)
  })

  it('resolves seasonal theme automatically by month or honors explicit override', () => {
    const april = new Date(2026, 3, 10, 12, 0, 0)
    const december = new Date(2026, 11, 24, 12, 0, 0)
    expect(resolveThemeId('auto', april)).toBe('spring')
    expect(resolveThemeId('auto', december)).toBe('xmas')
    expect(resolveThemeId('xmas', april)).toBe('xmas')
    expect(resolveThemeId('spring', december)).toBe('spring')
  })
})
