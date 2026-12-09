import { describe, expect, it } from 'vitest'
import {
  areElvesWorking,
  computeDecorationProgress,
  evaluateScene,
  isSantaPresent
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

  it('shows Santa only around 11:00 and 17:00', () => {
    expect(isSantaPresent(localDate(10, 59))).toBe(false)
    expect(isSantaPresent(localDate(11, 0))).toBe(true)
    expect(isSantaPresent(localDate(11, 14))).toBe(true)
    expect(isSantaPresent(localDate(11, 15))).toBe(false)

    expect(isSantaPresent(localDate(16, 59))).toBe(false)
    expect(isSantaPresent(localDate(17, 0))).toBe(true)
    expect(isSantaPresent(localDate(17, 10))).toBe(true)
    expect(isSantaPresent(localDate(17, 15))).toBe(false)
  })

  it('switches lights to urgent-blink when a schedule is imminent', () => {
    const due = localDate(15, 0)
    const schedules: ScheduleItem[] = [
      {
        id: 'standup',
        title: '디자인 리뷰',
        dueAt: due.toISOString(),
        alertMinutesBefore: 10
      }
    ]

    const early = evaluateScene(localDate(14, 40), schedules)
    expect(early.lightMode).toBe('ambient-twinkle')
    expect(early.imminentSchedules).toHaveLength(0)

    const imminent = evaluateScene(localDate(14, 52), schedules)
    expect(imminent.lightMode).toBe('urgent-blink')
    expect(imminent.imminentSchedules).toHaveLength(1)

    const acknowledged = evaluateScene(localDate(14, 52), [
      { ...schedules[0], acknowledged: true }
    ])
    expect(acknowledged.lightMode).toBe('ambient-twinkle')
  })
})
