import { describe, expect, it } from 'vitest'
import { parseTodayIcsEvents } from './icsParser'

describe('TinyTree ICS calendar parser', () => {
  it('parses today timed events, recurring weekly events, and skips cancelled or all-day events', () => {
    // Thursday, Dec 10, 2026
    const targetDay = new Date(2026, 11, 10, 9, 0, 0)
    const sampleIcs = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:standup-1@google.com',
      'DTSTART;TZID=Asia/Seoul:20261201T100000',
      'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      'SUMMARY:데일리 스탠드업\\, 개발팀',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:review-2@google.com',
      'DTSTART;TZID=Asia/Seoul:20261210T153000',
      'SUMMARY:디자인 리뷰',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:allday-3@google.com',
      'DTSTART;VALUE=DATE:20261210',
      'SUMMARY:창립기념일',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:cancelled-4@google.com',
      'DTSTART;TZID=Asia/Seoul:20261210T140000',
      'STATUS:CANCELLED',
      'SUMMARY:취소된 미팅',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:otherday-5@google.com',
      'DTSTART;TZID=Asia/Seoul:20261212T110000',
      'SUMMARY:토요일 약속',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n')

    const items = parseTodayIcsEvents(sampleIcs, targetDay, 15)
    expect(items).toHaveLength(2)
    expect(items[0].title).toBe('데일리 스탠드업, 개발팀')
    expect(items[0].source).toBe('google-ics')
    expect(items[0].alertMinutesBefore).toBe(15)
    expect(new Date(items[0].dueAt).getHours()).toBe(10)

    expect(items[1].title).toBe('디자인 리뷰')
    expect(new Date(items[1].dueAt).getHours()).toBe(15)
    expect(new Date(items[1].dueAt).getMinutes()).toBe(30)
  })
})
