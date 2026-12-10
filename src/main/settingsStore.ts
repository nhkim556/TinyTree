import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { DEFAULT_CONFIG } from '@shared/timeEngine'
import type { AppSettings } from '@shared/types'

const MAX_DISMISSED_IDS = 200

export function createDefaultSettings(): AppSettings {
  return {
    themePref: 'xmas',
    decorSchedule: {
      startHour: DEFAULT_CONFIG.elfWorkStartHour,
      startMinute: 0,
      endHour: DEFAULT_CONFIG.elfWorkEndHour,
      endMinute: 0
    },
    googleCalendarIcsUrl: '',
    googleCalendarAlertMinutes: 10,
    pomodoroStats: {
      day: '',
      completedFocusCount: 0
    },
    dismissedLetterIds: []
  }
}

function sanitizeSettings(raw: Partial<AppSettings>): AppSettings {
  const defaults = createDefaultSettings()
  const themePref =
    raw.themePref === 'auto' || raw.themePref === 'xmas' || raw.themePref === 'spring'
      ? raw.themePref
      : defaults.themePref

  const ds = raw.decorSchedule
  const decorValid =
    ds &&
    typeof ds.startHour === 'number' &&
    typeof ds.startMinute === 'number' &&
    typeof ds.endHour === 'number' &&
    typeof ds.endMinute === 'number' &&
    ds.startHour * 60 + ds.startMinute >= 0 &&
    ds.endHour * 60 + ds.endMinute <= 24 * 60 &&
    ds.endHour * 60 + ds.endMinute > ds.startHour * 60 + ds.startMinute

  const alertMin =
    typeof raw.googleCalendarAlertMinutes === 'number' &&
    raw.googleCalendarAlertMinutes >= 1 &&
    raw.googleCalendarAlertMinutes <= 60
      ? raw.googleCalendarAlertMinutes
      : defaults.googleCalendarAlertMinutes

  const dismissed = Array.isArray(raw.dismissedLetterIds)
    ? raw.dismissedLetterIds
        .filter((id): id is string => typeof id === 'string')
        .slice(-MAX_DISMISSED_IDS)
    : []

  const ps = raw.pomodoroStats
  const pomodoroStats =
    ps && typeof ps.day === 'string' && typeof ps.completedFocusCount === 'number'
      ? { day: ps.day, completedFocusCount: Math.max(0, Math.floor(ps.completedFocusCount)) }
      : defaults.pomodoroStats

  return {
    themePref,
    decorSchedule: decorValid ? ds : defaults.decorSchedule,
    googleCalendarIcsUrl:
      typeof raw.googleCalendarIcsUrl === 'string' ? raw.googleCalendarIcsUrl.trim() : '',
    googleCalendarAlertMinutes: alertMin,
    pomodoroStats,
    dismissedLetterIds: dismissed
  }
}

export class SettingsStore {
  private readonly filePath: string

  constructor(baseDir: string) {
    this.filePath = join(baseDir, 'settings.json')
  }

  read(): AppSettings {
    try {
      if (existsSync(this.filePath)) {
        const raw = readFileSync(this.filePath, 'utf-8')
        const parsed = JSON.parse(raw) as Partial<AppSettings>
        return sanitizeSettings(parsed)
      }
    } catch {
      // Fall back to defaults on corrupt JSON
    }
    const defaults = createDefaultSettings()
    this.write(defaults)
    return defaults
  }

  write(settings: AppSettings): AppSettings {
    const clean = sanitizeSettings(settings)
    mkdirSync(dirname(this.filePath), { recursive: true })
    writeFileSync(this.filePath, JSON.stringify(clean, null, 2), 'utf-8')
    return clean
  }

  update(patch: Partial<AppSettings>): AppSettings {
    const current = this.read()
    return this.write({ ...current, ...patch })
  }
}
