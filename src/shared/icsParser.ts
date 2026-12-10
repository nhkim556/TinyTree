import type { ScheduleItem } from './types'

const ICAL_WEEKDAYS: readonly string[] = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

function unfoldLines(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
}

function unescapeIcsText(raw: string): string {
  return raw
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim()
}

function parseIcsDateTime(
  value: string,
  params: string
): { date: Date; isAllDay: boolean } | null {
  const clean = value.trim()
  // All-day event: YYYYMMDD (no clock time)
  if (/^\d{8}$/.test(clean) || /VALUE=DATE\b/i.test(params)) {
    const y = Number(clean.slice(0, 4))
    const m = Number(clean.slice(4, 6)) - 1
    const d = Number(clean.slice(6, 8))
    return { date: new Date(y, m, d, 0, 0, 0, 0), isAllDay: true }
  }

  const match = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  const isUtc = Boolean(match[7])

  const date = isUtc
    ? new Date(Date.UTC(year, month, day, hour, minute, second))
    : new Date(year, month, day, hour, minute, second)

  if (Number.isNaN(date.getTime())) return null
  return { date, isAllDay: false }
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function parseRruleParts(rrule: string): Record<string, string> {
  const map: Record<string, string> = {}
  for (const token of rrule.split(';')) {
    const [k, v] = token.split('=')
    if (k && v) map[k.trim().toUpperCase()] = v.trim().toUpperCase()
  }
  return map
}

function resolveOccurrenceOnDay(
  start: Date,
  rrule: string | undefined,
  targetDay: Date
): Date | null {
  if (isSameLocalDay(start, targetDay)) {
    return start
  }
  if (!rrule) return null

  const dayStart = new Date(
    targetDay.getFullYear(),
    targetDay.getMonth(),
    targetDay.getDate(),
    0,
    0,
    0,
    0
  )
  const eventStartDay = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
    0,
    0,
    0,
    0
  )
  if (dayStart.getTime() < eventStartDay.getTime()) return null

  const parts = parseRruleParts(rrule)
  const freq = parts.FREQ
  if (parts.UNTIL) {
    const untilParsed = parseIcsDateTime(parts.UNTIL, '')
    if (untilParsed && dayStart.getTime() > untilParsed.date.getTime()) {
      return null
    }
  }

  const candidate = new Date(
    targetDay.getFullYear(),
    targetDay.getMonth(),
    targetDay.getDate(),
    start.getHours(),
    start.getMinutes(),
    start.getSeconds(),
    0
  )

  if (freq === 'DAILY') {
    const interval = Math.max(1, Number(parts.INTERVAL ?? '1') || 1)
    const diffDays = Math.round((dayStart.getTime() - eventStartDay.getTime()) / 86_400_000)
    return diffDays % interval === 0 ? candidate : null
  }

  if (freq === 'WEEKLY') {
    const targetCode = ICAL_WEEKDAYS[targetDay.getDay()]
    const allowedDays = parts.BYDAY
      ? parts.BYDAY.split(',').map((d) => d.slice(-2))
      : [ICAL_WEEKDAYS[start.getDay()]]
    if (!allowedDays.includes(targetCode)) return null
    const interval = Math.max(1, Number(parts.INTERVAL ?? '1') || 1)
    if (interval > 1) {
      const diffWeeks = Math.floor((dayStart.getTime() - eventStartDay.getTime()) / (7 * 86_400_000))
      if (diffWeeks % interval !== 0) return null
    }
    return candidate
  }

  return null
}

/**
 * Extracts today's timed events from an RFC 5545 (.ics) feed (Google/Apple/Naver Calendar).
 * All-day events (without a clock time) and cancelled events are omitted so only timed alerts fire.
 */
export function parseTodayIcsEvents(
  icsText: string,
  targetDay: Date,
  alertMinutesBefore = 10
): ScheduleItem[] {
  const lines = unfoldLines(icsText)
  const results: ScheduleItem[] = []
  const dayKey = `${targetDay.getFullYear()}${String(targetDay.getMonth() + 1).padStart(2, '0')}${String(
    targetDay.getDate()
  ).padStart(2, '0')}`

  let inEvent = false
  let uid = ''
  let summary = ''
  let dtstartRaw = ''
  let dtstartParams = ''
  let rrule = ''
  let status = ''

  const flushEvent = (): void => {
    if (!summary || !dtstartRaw || status === 'CANCELLED') return
    const parsed = parseIcsDateTime(dtstartRaw, dtstartParams)
    if (!parsed || parsed.isAllDay) return

    const occurrence = resolveOccurrenceOnDay(parsed.date, rrule || undefined, targetDay)
    if (!occurrence) return

    const safeUid = (uid || summary).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'evt'
    results.push({
      id: `ics-${safeUid}-${dayKey}`,
      title: unescapeIcsText(summary).slice(0, 40),
      dueAt: occurrence.toISOString(),
      alertMinutesBefore,
      label: 'meeting',
      source: 'google-ics',
      acknowledged: false
    })
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed === 'BEGIN:VEVENT') {
      inEvent = true
      uid = ''
      summary = ''
      dtstartRaw = ''
      dtstartParams = ''
      rrule = ''
      status = ''
      continue
    }
    if (trimmed === 'END:VEVENT') {
      if (inEvent) flushEvent()
      inEvent = false
      continue
    }
    if (!inEvent) continue

    const colonIdx = line.indexOf(':')
    if (colonIdx === -1) continue
    const left = line.slice(0, colonIdx)
    const value = line.slice(colonIdx + 1)
    const semiIdx = left.indexOf(';')
    const key = (semiIdx === -1 ? left : left.slice(0, semiIdx)).toUpperCase()
    const params = semiIdx === -1 ? '' : left.slice(semiIdx + 1)

    if (key === 'UID') uid = value.trim()
    else if (key === 'SUMMARY') summary = value.trim()
    else if (key === 'DTSTART') {
      dtstartRaw = value.trim()
      dtstartParams = params
    } else if (key === 'RRULE') rrule = value.trim()
    else if (key === 'STATUS') status = value.trim().toUpperCase()
  }

  // Deduplicate by id and sort chronologically
  const byId = new Map<string, ScheduleItem>()
  for (const item of results) byId.set(item.id, item)
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
  )
}
