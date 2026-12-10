import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { DEFAULT_CONFIG } from '@shared/timeEngine'
import type { AppSettings, TodoItem } from '@shared/types'

const MAX_DISMISSED_IDS = 200
const MAX_TODOS = 20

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
    dismissedLetterIds: [],
    todos: [],
    dday: {
      enabled: true,
      title: '크리스마스',
      targetDate: '2026-12-25'
    },
    wellness: {
      enabled: true,
      intervalMinutes: 60
    },
    display: {
      opacity: 1,
      scale: 1,
      dndEnabled: false
    },
    hasSeenOnboarding: false,
    autoLaunchInitialized: false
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

  const todos: TodoItem[] = Array.isArray(raw.todos)
    ? raw.todos
        .filter(
          (t): t is TodoItem =>
            Boolean(t) &&
            typeof t.id === 'string' &&
            typeof t.text === 'string' &&
            typeof t.done === 'boolean'
        )
        .slice(0, MAX_TODOS)
        .map((t) => ({
          id: t.id,
          text: t.text.trim().slice(0, 40),
          done: t.done,
          createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString()
        }))
    : []

  const dd = raw.dday
  const dday =
    dd &&
    typeof dd.enabled === 'boolean' &&
    typeof dd.title === 'string' &&
    typeof dd.targetDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(dd.targetDate)
      ? {
          enabled: dd.enabled,
          title: dd.title.trim().slice(0, 16) || 'D-Day',
          targetDate: dd.targetDate
        }
      : defaults.dday

  const wl = raw.wellness
  const wellness =
    wl &&
    typeof wl.enabled === 'boolean' &&
    (wl.intervalMinutes === 30 || wl.intervalMinutes === 60 || wl.intervalMinutes === 120)
      ? { enabled: wl.enabled, intervalMinutes: wl.intervalMinutes }
      : defaults.wellness

  const dp = raw.display
  const display = {
    opacity:
      dp && (dp.opacity === 0.6 || dp.opacity === 0.8 || dp.opacity === 1)
        ? dp.opacity
        : defaults.display.opacity,
    scale:
      dp && (dp.scale === 0.85 || dp.scale === 1 || dp.scale === 1.15)
        ? dp.scale
        : defaults.display.scale,
    dndEnabled:
      dp && typeof dp.dndEnabled === 'boolean' ? dp.dndEnabled : defaults.display.dndEnabled
  }

  return {
    themePref,
    decorSchedule: decorValid ? ds : defaults.decorSchedule,
    googleCalendarIcsUrl:
      typeof raw.googleCalendarIcsUrl === 'string' ? raw.googleCalendarIcsUrl.trim() : '',
    googleCalendarAlertMinutes: alertMin,
    pomodoroStats,
    dismissedLetterIds: dismissed,
    todos,
    dday,
    wellness,
    display,
    hasSeenOnboarding:
      typeof raw.hasSeenOnboarding === 'boolean'
        ? raw.hasSeenOnboarding
        : defaults.hasSeenOnboarding,
    autoLaunchInitialized:
      typeof raw.autoLaunchInitialized === 'boolean'
        ? raw.autoLaunchInitialized
        : defaults.autoLaunchInitialized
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
