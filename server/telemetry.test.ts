import { describe, expect, it } from 'vitest'
import {
  formatKstDate,
  hashDeviceCode,
  renderStatsHtml,
  sanitizeAppVersion,
  sanitizePlatform,
  TelemetryTracker
} from './telemetry'

describe('TinyTree anonymous TelemetryTracker', () => {
  it('computes KST dates accurately across UTC midnight rollover', () => {
    // 2026-12-14 14:59 UTC = 2026-12-14 23:59 KST
    expect(formatKstDate(new Date('2026-12-14T14:59:00Z'))).toBe('2026-12-14')
    // 2026-12-14 15:01 UTC = 2026-12-15 00:01 KST
    expect(formatKstDate(new Date('2026-12-14T15:01:00Z'))).toBe('2026-12-15')
  })

  it('sanitizes version and platform metadata safely', () => {
    expect(sanitizeAppVersion('1.0.7')).toBe('1.0.7')
    expect(sanitizeAppVersion('1.2.0-beta.1')).toBe('1.2.0-beta.1')
    expect(sanitizeAppVersion('<script>alert(1)</script>')).toBeUndefined()
    expect(sanitizePlatform('win32')).toBe('win32')
    expect(sanitizePlatform('DARWIN')).toBe('darwin')
    expect(sanitizePlatform('evil-os')).toBeUndefined()
  })

  it('deduplicates devices, throttles Firestore writes, and tracks DAU/WAU/MAU/versions/OS', () => {
    const tracker = new TelemetryTracker()
    const day1 = new Date('2026-12-08T02:00:00Z') // 2026-12-08 11:00 KST
    const day7 = new Date('2026-12-15T01:00:00Z') // 2026-12-15 10:00 KST (8 days after day1 -> outside 7d)
    const day7Plus2m = new Date('2026-12-15T01:02:00Z')

    // Device A active on Dec 8 (legacy) and again on Dec 15 (upgraded to 1.0.7 win32)
    const r1 = tracker.recordActivity('TREE-4K9M', undefined, day1)
    expect(r1.shouldPersist).toBe(true)
    expect(r1.record?.appVersion).toBe('legacy')
    expect(r1.record?.codeHash).toBe(hashDeviceCode('TREE-4K9M'))

    // Web preview session is excluded from desktop installs & DAU
    const webPreview = tracker.recordActivity('TREE-WEB1', { platform: 'web' }, day7)
    expect(webPreview.record).toBeNull()
    expect(webPreview.shouldPersist).toBe(false)

    // Device B active only on Dec 8 (older than 7d window on Dec 15, within 30d MAU)
    tracker.recordActivity('TREE-2B3C', { appVersion: '1.0.6', platform: 'darwin' }, day1)

    // Device A upgrades on Dec 15 -> triggers persist immediately
    const r2 = tracker.recordActivity(
      'TREE-4K9M',
      { appVersion: '1.0.7', platform: 'win32' },
      day7
    )
    expect(r2.shouldPersist).toBe(true)

    // Immediate reconnect 2 minutes later with same version/day -> coalesced (no redundant write)
    const r3 = tracker.recordActivity(
      'TREE-4K9M',
      { appVersion: '1.0.7', platform: 'win32' },
      day7Plus2m
    )
    expect(r3.shouldPersist).toBe(false)

    // Failed Firestore write is retried on next activity
    tracker.markPersistFailed(hashDeviceCode('TREE-4K9M'))
    const rRetry = tracker.recordActivity(
      'TREE-4K9M',
      { appVersion: '1.0.7', platform: 'win32' },
      day7Plus2m
    )
    expect(rRetry.shouldPersist).toBe(true)

    // Device C brand new on Dec 15
    tracker.recordActivity('TREE-9A8K', { appVersion: '1.0.7', platform: 'win32' }, day7)

    tracker.recordOnlineCount(3, day7)
    const snap = tracker.buildSnapshot(2, day7Plus2m)

    expect(snap.kstDate).toBe('2026-12-15')
    expect(snap.onlineNow).toBe(2)
    expect(snap.peakOnlineToday).toBe(3)
    expect(snap.totalUniqueDevices).toBe(3)
    expect(snap.newToday).toBe(1) // Device C only
    expect(snap.dau).toBe(2) // Device A + C
    expect(snap.wau).toBe(2) // Dec 9..15 -> A + C
    expect(snap.mau).toBe(3) // A + B + C
    expect(snap.byVersion).toEqual({ '1.0.7': 2, '1.0.6': 1 })
    expect(snap.byPlatform).toEqual({ win32: 2, darwin: 1 })
    expect(snap.dailyTrend).toHaveLength(14)
    expect(snap.dailyTrend[snap.dailyTrend.length - 1]).toEqual({
      date: '2026-12-15',
      dau: 2,
      newDevices: 1
    })

    const html = renderStatsHtml(snap, { letters: 12, anonymousLetters: 3 })
    expect(html).toContain('TinyTree 실사용자 통계')
    expect(html).toContain('v1.0.7')
    expect(html).toContain('Windows')
    expect(html).toContain('macOS')
    expect(html).not.toContain('<script')
  })

  it('hydrates persisted device records cleanly and refuses to clobber unknown devices when hydration failed', () => {
    const tracker = new TelemetryTracker()
    const hash = hashDeviceCode('TREE-5X6Y')
    tracker.hydrate([
      {
        codeHash: hash,
        firstSeenAt: '2026-12-10T01:00:00Z',
        lastSeenAt: '2026-12-14T02:00:00Z',
        lastActiveDay: '2026-12-14',
        activeDays: ['2026-12-10', '2026-12-14'],
        appVersion: '1.0.7',
        platform: 'win32'
      },
      // Corrupt entry ignored safely
      {
        codeHash: 'invalid-hash',
        firstSeenAt: '',
        lastSeenAt: '',
        lastActiveDay: '',
        activeDays: [],
        appVersion: '',
        platform: ''
      }
    ])
    const snap = tracker.buildSnapshot(0, new Date('2026-12-15T01:00:00Z'))
    expect(snap.totalUniqueDevices).toBe(1)
    expect(snap.wau).toBe(1)
    expect(snap.dau).toBe(0)

    // When hydration failed, unknown devices must NOT overwrite Firestore docs
    tracker.setHydrationComplete(false)
    const unknownRes = tracker.recordActivity('TREE-7Z8W', { appVersion: '1.0.7', platform: 'win32' })
    expect(unknownRes.shouldPersist).toBe(false)
  })
})
