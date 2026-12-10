import { describe, expect, it } from 'vitest'
import {
  createWeatherParticles,
  createWeatherState,
  getThemePack,
  PIXEL_HEIGHT,
  PIXEL_WIDTH,
  stepWeatherState,
  THEME_LIST
} from './index'

describe('ThemePack & weather harness invariants', () => {
  it('registers all seasonal ThemePacks with valid click zones and non-empty labels', () => {
    expect(THEME_LIST.length).toBeGreaterThanOrEqual(2)
    for (const pack of THEME_LIST) {
      expect(getThemePack(pack.id)).toBe(pack)
      expect(pack.name.length).toBeGreaterThan(0)
      expect(pack.labels.treeWorkingHint(50, '09:00~18:00')).toContain('50%')
      expect(pack.labels.treeDoneHint('18:00')).toContain('18:00')
      expect(pack.labels.treeBeforeWorkHint('09:00')).toContain('09:00')

      // Core interactive hotspots must remain stable across themes
      expect(pack.getHoverZone(80, 60, false)).toBe('tree')
      expect(pack.getHoverZone(32, 100, false)).toBe('mailbox')
      expect(pack.getHoverZone(146, 72, false)).toBe('clock')
      expect(pack.getHoverZone(13, 78, false)).toBe('board')
      // Removed notice-board leg region above snowman/bunny must stay empty
      expect(pack.getHoverZone(13, 91, false)).toBe('none')
      expect(pack.getHoverZone(4, 4, false)).toBe('none')
    }
  })

  it('keeps weather particles within canvas bounds and weather alpha in [0, 1]', () => {
    const particles = createWeatherParticles()
    expect(particles.length).toBeGreaterThan(0)
    for (const p of particles) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(PIXEL_WIDTH)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(PIXEL_HEIGHT)
    }

    const state = createWeatherState()
    for (let ms = 0; ms <= 300_000; ms += 5_000) {
      const alpha = stepWeatherState(state, ms)
      expect(alpha).toBeGreaterThanOrEqual(0)
      expect(alpha).toBeLessThanOrEqual(1)
    }
  })
})
