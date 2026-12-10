import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { createDefaultSettings, SettingsStore } from './settingsStore'

describe('SettingsStore persistence & sanitization harness', () => {
  const dirs: string[] = []

  const makeTempDir = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'tinytree-settings-'))
    dirs.push(dir)
    return dir
  }

  afterEach(() => {
    while (dirs.length > 0) {
      const dir = dirs.pop()
      if (dir) rmSync(dir, { recursive: true, force: true })
    }
  })

  it('creates clean default settings on first launch and persists partial updates', () => {
    const store = new SettingsStore(makeTempDir())
    const initial = store.read()
    expect(initial).toEqual(createDefaultSettings())
    expect(initial.display).toEqual({ opacity: 1, scale: 1, dndEnabled: false })
    expect(initial.hasSeenOnboarding).toBe(false)
    expect(initial.autoLaunchInitialized).toBe(false)

    const updated = store.update({
      display: { opacity: 0.8, scale: 0.85, dndEnabled: true },
      hasSeenOnboarding: true,
      autoLaunchInitialized: true,
      wellness: { enabled: true, intervalMinutes: 30 }
    })

    expect(updated.display).toEqual({ opacity: 0.8, scale: 0.85, dndEnabled: true })
    expect(updated.hasSeenOnboarding).toBe(true)
    expect(updated.autoLaunchInitialized).toBe(true)
    expect(updated.wellness).toEqual({ enabled: true, intervalMinutes: 30 })
    // Re-read from disk to confirm durable JSON persistence
    expect(store.read()).toEqual(updated)
  })

  it('sanitizes invalid or out-of-range fields and recovers from corrupt JSON', () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'settings.json'), '{not-valid-json', 'utf-8')
    const store = new SettingsStore(dir)
    expect(store.read()).toEqual(createDefaultSettings())

    writeFileSync(
      join(dir, 'settings.json'),
      JSON.stringify({
        themePref: 'invalid-theme',
        decorSchedule: { startHour: 18, startMinute: 0, endHour: 9, endMinute: 0 },
        display: { opacity: 0.123, scale: 9, dndEnabled: 'yes' },
        dday: { enabled: true, title: '   ', targetDate: 'bad-date' },
        wellness: { enabled: true, intervalMinutes: 999 }
      }),
      'utf-8'
    )

    const sanitized = store.read()
    expect(sanitized.themePref).toBe('xmas')
    expect(sanitized.decorSchedule).toEqual(createDefaultSettings().decorSchedule)
    expect(sanitized.display).toEqual({ opacity: 1, scale: 1, dndEnabled: false })
    expect(sanitized.dday).toEqual(createDefaultSettings().dday)
    expect(sanitized.wellness).toEqual({ enabled: true, intervalMinutes: 60 })
  })

  it('migrates legacy single D-Day into multi-D-Day list and persists pinned multi-D-Days', () => {
    const dir = makeTempDir()
    writeFileSync(
      join(dir, 'settings.json'),
      JSON.stringify({
        dday: { enabled: true, title: '시험', targetDate: '2026-12-20' }
      }),
      'utf-8'
    )
    const store = new SettingsStore(dir)
    const migrated = store.read()
    expect(migrated.dday.title).toBe('시험')
    expect(migrated.dday.items).toHaveLength(1)
    expect(migrated.dday.items?.[0].targetDate).toBe('2026-12-20')

    const updated = store.update({
      dday: {
        enabled: true,
        title: '휴가',
        targetDate: '2027-01-10',
        pinnedId: 'd2',
        items: [
          { id: 'd1', title: '시험', targetDate: '2026-12-20' },
          { id: 'd2', title: '휴가', targetDate: '2027-01-10' }
        ]
      }
    })
    expect(updated.dday.items).toHaveLength(2)
    expect(updated.dday.pinnedId).toBe('d2')
    expect(updated.dday.title).toBe('휴가')
    expect(store.read().dday).toEqual(updated.dday)
  })
})
