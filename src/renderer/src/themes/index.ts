import type { ThemeId } from '@shared/types'
import { springTheme } from './springTheme'
import type { ThemePack } from './types'
import { xmasTheme } from './xmasTheme'

export const THEME_PACKS: Record<ThemeId, ThemePack> = {
  xmas: xmasTheme,
  spring: springTheme
}

export const THEME_LIST: readonly ThemePack[] = [xmasTheme, springTheme]

export function getThemePack(id: ThemeId): ThemePack {
  return THEME_PACKS[id] ?? xmasTheme
}

export { isOpaquePixel, PIXEL_HEIGHT, PIXEL_SCALE, PIXEL_WIDTH } from './types'
export type { HoverZone, ThemePack, WeatherParticle, WeatherState } from './types'
export { createWeatherParticles, createWeatherState, stepWeatherState } from './weather'
