import type { ScheduleItem } from './types'

export interface GoogleCalendarEventItem {
  id?: string
  summary?: string
  status?: string
  start?: {
    dateTime?: string
    date?: string
  }
  attendees?: Array<{
    self?: boolean
    responseStatus?: string
  }>
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

/**
 * Converts Google Calendar API v3 events into TinyTree ScheduleItems for `targetDay`.
 * Omits all-day events (no clock time), cancelled events, and meetings declined by the user.
 */
export function parseGoogleCalendarEvents(
  items: readonly GoogleCalendarEventItem[],
  targetDay: Date,
  alertMinutesBefore = 10
): ScheduleItem[] {
  const dayKey = `${targetDay.getFullYear()}${String(targetDay.getMonth() + 1).padStart(2, '0')}${String(
    targetDay.getDate()
  ).padStart(2, '0')}`

  const byId = new Map<string, ScheduleItem>()

  for (const item of items) {
    if (!item || item.status === 'cancelled') continue
    const dt = item.start?.dateTime
    if (!dt) continue // skip all-day events without clock time

    const selfAttendee = item.attendees?.find((a) => a.self)
    if (selfAttendee?.responseStatus === 'declined') continue

    const startDate = new Date(dt)
    if (Number.isNaN(startDate.getTime())) continue
    if (!isSameLocalDay(startDate, targetDay)) continue

    const title = (item.summary ?? '').trim().slice(0, 40) || '구글 캘린더 일정'
    const safeId = (item.id || title).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'evt'
    const scheduleId = `gcal-${safeId}-${dayKey}`

    byId.set(scheduleId, {
      id: scheduleId,
      title,
      dueAt: startDate.toISOString(),
      alertMinutesBefore,
      label: 'meeting',
      source: 'google-oauth',
      acknowledged: false
    })
  }

  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
  )
}

/**
 * Normalizes calendar feed URLs (e.g. trims spaces and upgrades webcal:// to https://).
 */
export function normalizeCalendarIcsUrl(rawUrl: string): string {
  const trimmed = String(rawUrl ?? '').trim()
  if (/^webcal:\/\//i.test(trimmed)) {
    return trimmed.replace(/^webcal:\/\//i, 'https://')
  }
  return trimmed
}

/**
 * Deduplicates synced events from OAuth + ICS feeds by (normalized title + start minute),
 * keeping OAuth entries when both sources report the same meeting.
 */
export function dedupeSyncedSchedules(items: readonly ScheduleItem[]): ScheduleItem[] {
  const byKey = new Map<string, ScheduleItem>()
  for (const item of items) {
    const startMin = Math.floor(new Date(item.dueAt).getTime() / 60_000)
    const key = `${item.title.trim().toLowerCase()}@${startMin}`
    const existing = byKey.get(key)
    if (!existing || (existing.source !== 'google-oauth' && item.source === 'google-oauth')) {
      byKey.set(key, item)
    }
  }
  return Array.from(byKey.values()).sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
  )
}

/**
 * Returns a non-developer friendly Korean error hint for calendar .ics HTTP errors.
 */
export function explainCalendarHttpError(url: string, status: number): string {
  if (status === 404 && /calendar\.google\.com\/calendar\/ical\/.+\/public\//i.test(url)) {
    return '공개 주소(/public/)는 비공개 캘린더에서 404가 발생해요. 비공개 주소(/private-...)나 위 구글 로그인을 이용해 주세요'
  }
  if (status === 404) {
    return '캘린더 주소를 찾을 수 없어요 (HTTP 404). 비공개 iCal 주소를 확인하거나 구글 로그인을 이용해 주세요'
  }
  return `캘린더를 불러올 수 없어요 (HTTP ${status})`
}
