import { describe, expect, it } from 'vitest'
import {
  areElvesWorking,
  computeDdayLabel,
  computeDecorationProgress,
  evaluateScene,
  formatScheduleCountdown,
  generateDailySantaWindows,
  getSantaVisitProgress,
  hashSeed,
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

  it('triggers schedule fireworks for 1 minute, keeps alert banner for 2 minutes, and stops both on acknowledge', () => {
    const due = localDate(15, 0)
    const schedules: ScheduleItem[] = [
      {
        id: 'later',
        title: '팀 미팅',
        dueAt: localDate(15, 5).toISOString(),
        alertMinutesBefore: 15,
        createdAt: localDate(14, 0).toISOString()
      },
      {
        id: 'soon',
        title: '디자인 리뷰',
        dueAt: due.toISOString(),
        alertMinutesBefore: 10,
        createdAt: localDate(14, 0).toISOString()
      }
    ]

    // Before 14:50 -> not active
    const early = evaluateScene(localDate(14, 49), schedules)
    expect(early.lightMode).toBe('ambient-twinkle')
    expect(early.imminentSchedules).toHaveLength(0)

    // At 14:50:30 -> fireworks ON (within 1 min) AND banner ON (within 2 min), sorted by soonest dueAt
    const activeTime = new Date(2026, 11, 24, 14, 50, 30, 0)
    const imminent = evaluateScene(activeTime, schedules)
    expect(imminent.lightMode).toBe('urgent-blink')
    expect(imminent.imminentSchedules.map((s) => s.id)).toEqual(['soon', 'later'])
    expect(formatScheduleCountdown(activeTime, due.toISOString())).toBe('10분 전')

    // At 14:51:30 (1.5 min after trigger) -> fireworks OFF, banner STILL visible until 2 min!
    const afterOneMinute = new Date(2026, 11, 24, 14, 51, 30, 0)
    const bannerOnly = evaluateScene(afterOneMinute, schedules)
    expect(bannerOnly.lightMode).toBe('ambient-twinkle')
    expect(bannerOnly.imminentSchedules.map((s) => s.id)).toEqual(['soon', 'later'])

    // At 14:52:00 (2 min after trigger) -> banner auto-dismissed too!
    const afterTwoMinutes = localDate(14, 52)
    const autoOff = evaluateScene(afterTwoMinutes, schedules)
    expect(autoOff.lightMode).toBe('ambient-twinkle')
    expect(autoOff.imminentSchedules).toHaveLength(0)

    // Manual acknowledgement stops both immediately
    const acknowledged = evaluateScene(
      activeTime,
      schedules.map((s) => ({ ...s, acknowledged: true }))
    )
    expect(acknowledged.lightMode).toBe('ambient-twinkle')
    expect(acknowledged.imminentSchedules).toHaveLength(0)

    // Schedule created already inside its alert window fires immediately (1m fireworks, 2m banner)
    const quick: ScheduleItem = {
      id: 'quick',
      title: '테스트',
      dueAt: localDate(14, 55).toISOString(),
      alertMinutesBefore: 10,
      createdAt: localDate(14, 50).toISOString()
    }
    expect(evaluateScene(new Date(2026, 11, 24, 14, 50, 45, 0), [quick]).lightMode).toBe(
      'urgent-blink'
    )
    expect(evaluateScene(localDate(14, 51), [quick]).lightMode).toBe('ambient-twinkle')
    expect(evaluateScene(localDate(14, 51), [quick]).imminentSchedules).toHaveLength(1)
    expect(evaluateScene(localDate(14, 52), [quick]).imminentSchedules).toHaveLength(0)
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

  it('generates 2 non-overlapping random daily Santa visits strictly between 09:00 and 19:00', () => {
    const seed = hashSeed('TREE-4K9M')
    const day1 = generateDailySantaWindows(new Date(2026, 11, 24, 10, 0, 0), seed)
    const day2 = generateDailySantaWindows(new Date(2026, 11, 25, 10, 0, 0), seed)

    expect(day1).toHaveLength(2)
    expect(day2).toHaveLength(2)

    for (const win of [...day1, ...day2]) {
      const startMin = win.hour * 60 + win.minute
      const endMin = startMin + win.durationMinutes
      expect(startMin).toBeGreaterThanOrEqual(9 * 60)
      expect(endMin).toBeLessThanOrEqual(19 * 60)
    }

    // Visit 1 finishes before Visit 2 starts
    const v1End = day1[0].hour * 60 + day1[0].minute + day1[0].durationMinutes
    const v2Start = day1[1].hour * 60 + day1[1].minute
    expect(v1End).toBeLessThan(v2Start)

    // Deterministic for the same date+seed, varies across dates
    expect(generateDailySantaWindows(new Date(2026, 11, 24, 15, 0, 0), seed)).toEqual(day1)
    expect(day1).not.toEqual(day2)
  })

  it('supports user-configured tree decorating hours with minute precision', () => {
    const customConfig = {
      elfWorkStartHour: 10,
      elfWorkStartMinute: 30,
      elfWorkEndHour: 19,
      elfWorkEndMinute: 30,
      santaWindows: []
    }

    expect(computeDecorationProgress(localDate(10, 0), customConfig)).toBe(0)
    expect(areElvesWorking(localDate(10, 0), customConfig)).toBe(false)

    expect(computeDecorationProgress(localDate(10, 30), customConfig)).toBe(0)
    expect(areElvesWorking(localDate(10, 30), customConfig)).toBe(true)

    expect(computeDecorationProgress(localDate(15, 0), customConfig)).toBeCloseTo(0.5, 5)
    expect(areElvesWorking(localDate(15, 0), customConfig)).toBe(true)

    expect(computeDecorationProgress(localDate(19, 30), customConfig)).toBe(1)
    expect(areElvesWorking(localDate(19, 30), customConfig)).toBe(false)

    // Completion celebration fireworks & dancing last 2 minutes after end time
    expect(evaluateScene(localDate(19, 29), [], customConfig).completionCelebration).toBe(false)
    expect(evaluateScene(localDate(19, 30), [], customConfig).completionCelebration).toBe(true)
    expect(evaluateScene(localDate(19, 31), [], customConfig).completionCelebration).toBe(true)
    expect(evaluateScene(localDate(19, 32), [], customConfig).completionCelebration).toBe(false)
  })

  it('supports daily and weekdays recurring schedules and resets acknowledgement next day', () => {
    const weekdayStandup: ScheduleItem = {
      id: 'rep-1',
      title: '데일리 스탠드업',
      dueAt: new Date(2026, 11, 10, 10, 0, 0).toISOString(),
      alertMinutesBefore: 10,
      repeat: 'weekdays',
      acknowledgedDay: '2026-12-10'
    }

    // Dec 10 (Thu) already acknowledged today -> suppressed
    expect(evaluateScene(new Date(2026, 11, 10, 9, 50, 30), [weekdayStandup]).imminentSchedules).toHaveLength(0)

    // Dec 11 (Fri) new day -> automatically fires again!
    const friday = evaluateScene(new Date(2026, 11, 11, 9, 50, 30), [weekdayStandup])
    expect(friday.imminentSchedules).toHaveLength(1)
    expect(friday.lightMode).toBe('urgent-blink')

    // Dec 12 (Sat) weekend -> skipped for 'weekdays'
    const saturday = evaluateScene(new Date(2026, 11, 12, 9, 50, 30), [weekdayStandup])
    expect(saturday.imminentSchedules).toHaveLength(0)

    // 'daily' fires on Saturday too!
    const dailyTask: ScheduleItem = { ...weekdayStandup, id: 'rep-2', repeat: 'daily' }
    expect(evaluateScene(new Date(2026, 11, 12, 9, 50, 30), [dailyTask]).imminentSchedules).toHaveLength(1)
  })

  it('computes D-Day badge labels accurately (D-N, D-Day!, D+N)', () => {
    expect(computeDdayLabel(new Date(2026, 11, 10, 12, 0), '2026-12-25')).toEqual({
      diffDays: 15,
      badgeText: 'D-15'
    })
    expect(computeDdayLabel(new Date(2026, 11, 25, 12, 0), '2026-12-25')).toEqual({
      diffDays: 0,
      badgeText: 'D-Day!'
    })
    expect(computeDdayLabel(new Date(2026, 11, 27, 12, 0), '2026-12-25')).toEqual({
      diffDays: -2,
      badgeText: 'D+2'
    })
  })
})
