import type { SceneSnapshot, ThemeId } from '@shared/types'

export const PIXEL_WIDTH = 160
export const PIXEL_HEIGHT = 124
export const PIXEL_SCALE = 2

export type HoverZone =
  | 'none'
  | 'tree'
  | 'clock'
  | 'board'
  | 'props'
  | 'mailbox'
  | 'rareVisitor'
  | 'rightCompanion'
  | 'leftCompanion'

export interface WeatherParticle {
  x: number
  y: number
  speed: number
  phase: number
  size: 1 | 2
}

export interface WeatherState {
  active: boolean
  alpha: number
  nextToggleMs: number
  lastFrameMs: number
}

export interface ThemeRenderArgs {
  ctx: CanvasRenderingContext2D
  snapshot: SceneSnapshot
  particles: WeatherParticle[]
  elapsedMs: number
  hoverZone: HoverZone
  unreadLetterCount: number
  todoPendingCount: number
  todoTotalCount: number
  weatherAlpha: number
}

export interface ThemeLabels {
  rareVisitorBubble: string
  propsHint: string
  leftCompanionHint: string
  rightCompanionHint: string
  treeWorkingHint: (pct: number, rangeLabel: string) => string
  treeDoneHint: (endLabel: string) => string
  treeBeforeWorkHint: (startLabel: string) => string
  preset11Label: string
  preset17Label: string
  preset22Label: string
}

export interface ThemePack {
  id: ThemeId
  name: string
  icon: string
  labels: ThemeLabels
  render: (args: ThemeRenderArgs) => void
  getHoverZone: (pixelX: number, pixelY: number, rareVisitorPresent: boolean) => HoverZone
}

export function isOpaquePixel(
  ctx: CanvasRenderingContext2D,
  pixelX: number,
  pixelY: number
): boolean {
  const x = Math.floor(pixelX)
  const y = Math.floor(pixelY)
  if (x < 0 || y < 0 || x >= PIXEL_WIDTH || y >= PIXEL_HEIGHT) return false
  const x0 = Math.max(0, x - 2)
  const y0 = Math.max(0, y - 2)
  const w = Math.min(PIXEL_WIDTH - x0, 5)
  const h = Math.min(PIXEL_HEIGHT - y0, 5)
  const data = ctx.getImageData(x0, y0, w, h).data
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 30) return true
  }
  return false
}
