import { describe, expect, it } from 'vitest'
import {
  dedupeSyncedSchedules,
  explainCalendarHttpError,
  normalizeCalendarIcsUrl,
  parseGoogleCalendarEvents
} from './googleCalendar'

describe('Google Calendar OAuth & ICS helpers', () => {
  it('parses today timed events, skips all-day/cancelled/declined events, and sorts chronologically', () => {
    const targetDay = new Date(2026, 11, 10, 9, 0, 0)
    const items = [
      {
        id: 'evt-afternoon',
        summary: '디자인 리뷰',
        status: 'confirmed',
        start: { dateTime: new Date(2026, 11, 10, 15, 0, 0).toISOString() }
      },
      {
        id: 'evt-morning',
        summary: '데일리 스탠드업',
        status: 'confirmed',
        start: { dateTime: new Date(2026, 11, 10, 10, 30, 0).toISOString() },
        attendees: [{ self: true, responseStatus: 'accepted' }]
      },
      {
        id: 'evt-declined',
        summary: '불참 회의',
        status: 'confirmed',
        start: { dateTime: new Date(2026, 11, 10, 11, 0, 0).toISOString() },
        attendees: [{ self: true, responseStatus: 'declined' }]
      },
      {
        id: 'evt-allday',
        summary: '종일 연차',
        status: 'confirmed',
        start: { date: '2026-12-10' }
      },
      {
        id: 'evt-cancelled',
        summary: '취소된 미팅',
        status: 'cancelled',
        start: { dateTime: new Date(2026, 11, 10, 13, 0, 0).toISOString() }
      },
      {
        id: 'evt-tomorrow',
        summary: '내일 일정',
        status: 'confirmed',
        start: { dateTime: new Date(2026, 11, 11, 10, 0, 0).toISOString() }
      }
    ]

    const parsed = parseGoogleCalendarEvents(items, targetDay, 10)
    expect(parsed).toHaveLength(2)
    expect(parsed[0].title).toBe('데일리 스탠드업')
    expect(parsed[0].source).toBe('google-oauth')
    expect(parsed[0].id).toMatch(/^gcal-/)
    expect(parsed[1].title).toBe('디자인 리뷰')
  })

  it('normalizes webcal URLs and gives clear Korean guidance for Google public 404', () => {
    expect(normalizeCalendarIcsUrl('  webcal://example.com/cal.ics ')).toBe(
      'https://example.com/cal.ics'
    )
    expect(
      explainCalendarHttpError(
        'https://calendar.google.com/calendar/ical/user%40corp.com/public/basic.ics',
        404
      )
    ).toContain('공개 주소')
  })

  it('deduplicates identical meetings from OAuth and ICS, preferring google-oauth', () => {
    const dueIso = new Date(2026, 11, 10, 14, 0, 0).toISOString()
    const deduped = dedupeSyncedSchedules([
      {
        id: 'ics-abc-20261210',
        title: '주간 회의',
        dueAt: dueIso,
        alertMinutesBefore: 10,
        source: 'google-ics'
      },
      {
        id: 'gcal-abc-20261210',
        title: '주간 회의',
        dueAt: dueIso,
        alertMinutesBefore: 10,
        source: 'google-oauth'
      }
    ])
    expect(deduped).toHaveLength(1)
    expect(deduped[0].source).toBe('google-oauth')
  })
})
