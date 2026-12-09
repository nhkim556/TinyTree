import type { SceneSnapshot } from '@shared/types'
import {
  drawSprite,
  ELF_GREEN_A,
  ELF_GREEN_B,
  ELF_RED_A,
  ELF_RED_B,
  ENVELOPE_SPRITE,
  GIFT_PLUM,
  GIFT_RED,
  GIFT_SKY,
  GIFT_TEAL,
  MAILBOX_IDLE,
  MAILBOX_UNREAD,
  PALETTE,
  RUDOLPH_HOP,
  RUDOLPH_IDLE,
  SANTA_WALK,
  SANTA_WAVE,
  SNOWMAN_IDLE,
  SNOWMAN_WAVE,
  STAR_SPRITE_A,
  STAR_SPRITE_B
} from './sprites'

export const PIXEL_WIDTH = 160
export const PIXEL_HEIGHT = 124
export const PIXEL_SCALE = 2

export type HoverZone =
  | 'none'
  | 'tree'
  | 'gifts'
  | 'mailbox'
  | 'santa'
  | 'rudolph'
  | 'snowman'
  | 'elf'

interface Snowflake {
  x: number
  y: number
  speed: number
  phase: number
  size: 1 | 2
}

export interface SnowWeatherState {
  snowing: boolean
  alpha: number
  nextToggleMs: number
  lastFrameMs: number
}

export function createSnowWeather(randomFn: () => number = Math.random): SnowWeatherState {
  const initialSnowing = randomFn() > 0.25
  const durationMs = initialSnowing
    ? 10_000 + randomFn() * 12_000
    : 6_000 + randomFn() * 8_000
  return {
    snowing: initialSnowing,
    alpha: initialSnowing ? 1 : 0,
    nextToggleMs: durationMs,
    lastFrameMs: 0
  }
}

export function stepSnowWeather(
  weather: SnowWeatherState,
  elapsedMs: number,
  randomFn: () => number = Math.random
): number {
  const dt = Math.max(0, Math.min(100, elapsedMs - weather.lastFrameMs))
  weather.lastFrameMs = elapsedMs

  if (elapsedMs >= weather.nextToggleMs) {
    weather.snowing = !weather.snowing
    const durationMs = weather.snowing
      ? 10_000 + randomFn() * 14_000
      : 6_000 + randomFn() * 10_000
    weather.nextToggleMs = elapsedMs + durationMs
  }

  const target = weather.snowing ? 1 : 0
  const rate = dt / 1800
  if (weather.alpha < target) {
    weather.alpha = Math.min(1, weather.alpha + rate)
  } else if (weather.alpha > target) {
    weather.alpha = Math.max(0, weather.alpha - rate)
  }

  return weather.alpha
}

interface OrnamentSpec {
  x: number
  y: number
  color: string
  highlight: string
  threshold: number
  kind: 'bauble' | 'candy'
}

interface BulbSpec {
  x: number
  y: number
  color: string
  glowColor: string
  phase: number
}

const ORNAMENTS: readonly OrnamentSpec[] = [
  { x: 76, y: 92, color: '#ef4444', highlight: '#fca5a5', threshold: 0.06, kind: 'bauble' },
  { x: 92, y: 90, color: '#eab308', highlight: '#fef08a', threshold: 0.12, kind: 'bauble' },
  { x: 64, y: 89, color: '#38bdf8', highlight: '#bae6fd', threshold: 0.18, kind: 'bauble' },
  { x: 84, y: 83, color: '#ec4899', highlight: '#fbcfe8', threshold: 0.25, kind: 'bauble' },
  { x: 71, y: 79, color: '#ef4444', highlight: '#ffffff', threshold: 0.32, kind: 'candy' },
  { x: 96, y: 82, color: '#a855f7', highlight: '#e9d5ff', threshold: 0.38, kind: 'bauble' },
  { x: 78, y: 71, color: '#eab308', highlight: '#fef08a', threshold: 0.45, kind: 'bauble' },
  { x: 66, y: 69, color: '#ef4444', highlight: '#fca5a5', threshold: 0.52, kind: 'bauble' },
  { x: 89, y: 69, color: '#38bdf8', highlight: '#bae6fd', threshold: 0.58, kind: 'bauble' },
  { x: 74, y: 58, color: '#ec4899', highlight: '#fbcfe8', threshold: 0.65, kind: 'bauble' },
  { x: 86, y: 57, color: '#ef4444', highlight: '#ffffff', threshold: 0.72, kind: 'candy' },
  { x: 80, y: 47, color: '#eab308', highlight: '#fef08a', threshold: 0.78, kind: 'bauble' },
  { x: 74, y: 42, color: '#38bdf8', highlight: '#bae6fd', threshold: 0.84, kind: 'bauble' },
  { x: 84, y: 39, color: '#ef4444', highlight: '#fca5a5', threshold: 0.9, kind: 'bauble' }
]

const BULBS: readonly BulbSpec[] = [
  { x: 61, y: 94, color: '#fde047', glowColor: 'rgba(253, 224, 71, 0.35)', phase: 0.0 },
  { x: 70, y: 96, color: '#f87171', glowColor: 'rgba(248, 113, 113, 0.35)', phase: 0.6 },
  { x: 81, y: 95, color: '#38bdf8', glowColor: 'rgba(56, 189, 248, 0.35)', phase: 1.2 },
  { x: 91, y: 96, color: '#4ade80', glowColor: 'rgba(74, 222, 128, 0.35)', phase: 1.8 },
  { x: 100, y: 93, color: '#fde047', glowColor: 'rgba(253, 224, 71, 0.35)', phase: 2.4 },
  { x: 64, y: 81, color: '#f472b6', glowColor: 'rgba(244, 114, 182, 0.35)', phase: 0.3 },
  { x: 74, y: 84, color: '#fde047', glowColor: 'rgba(253, 224, 71, 0.35)', phase: 0.9 },
  { x: 87, y: 84, color: '#f87171', glowColor: 'rgba(248, 113, 113, 0.35)', phase: 1.5 },
  { x: 95, y: 78, color: '#38bdf8', glowColor: 'rgba(56, 189, 248, 0.35)', phase: 2.1 },
  { x: 67, y: 65, color: '#fde047', glowColor: 'rgba(253, 224, 71, 0.35)', phase: 0.4 },
  { x: 76, y: 64, color: '#4ade80', glowColor: 'rgba(74, 222, 128, 0.35)', phase: 1.1 },
  { x: 85, y: 63, color: '#f87171', glowColor: 'rgba(248, 113, 113, 0.35)', phase: 1.9 },
  { x: 92, y: 65, color: '#fde047', glowColor: 'rgba(253, 224, 71, 0.35)', phase: 2.7 },
  { x: 71, y: 51, color: '#38bdf8', glowColor: 'rgba(56, 189, 248, 0.35)', phase: 0.7 },
  { x: 80, y: 52, color: '#f87171', glowColor: 'rgba(248, 113, 113, 0.35)', phase: 1.4 },
  { x: 88, y: 50, color: '#fde047', glowColor: 'rgba(253, 224, 71, 0.35)', phase: 2.2 },
  { x: 76, y: 36, color: '#f472b6', glowColor: 'rgba(244, 114, 182, 0.35)', phase: 1.0 },
  { x: 83, y: 34, color: '#fde047', glowColor: 'rgba(253, 224, 71, 0.35)', phase: 2.0 }
]

const MAX_SNOWFLAKES = 48

export function createSnowflakes(): Snowflake[] {
  const flakes: Snowflake[] = []
  for (let i = 0; i < MAX_SNOWFLAKES; i++) {
    flakes.push({
      x: (i * 37) % PIXEL_WIDTH,
      y: (i * 29) % PIXEL_HEIGHT,
      speed: 0.16 + ((i * 13) % 10) * 0.025,
      phase: i * 0.7,
      size: i % 5 === 0 ? 2 : 1
    })
  }
  return flakes
}

function drawSnowGround(ctx: CanvasRenderingContext2D): void {
  // Soft rounded floating snow bank at bottom of overlay
  const rows: Array<[number, number, number, string]> = [
    [108, 18, 142, '#f8fafc'],
    [109, 12, 148, '#f8fafc'],
    [110, 8, 152, '#f8fafc'],
    [111, 6, 154, '#f1f5f9'],
    [112, 5, 155, '#f1f5f9'],
    [113, 5, 155, '#e2e8f0'],
    [114, 6, 154, '#e2e8f0'],
    [115, 8, 152, '#cbd5e1'],
    [116, 12, 148, '#cbd5e1'],
    [117, 18, 142, '#94a3b8'],
    [118, 28, 132, '#94a3b8']
  ]
  for (const [y, x1, x2, color] of rows) {
    ctx.fillStyle = color
    ctx.fillRect(x1, y, x2 - x1, 1)
  }
  // Subtle dark pixel outline under snow mound for crisp visibility on light wallpapers
  ctx.fillStyle = 'rgba(26, 28, 44, 0.35)'
  ctx.fillRect(28, 119, 104, 1)
}

function drawTree(ctx: CanvasRenderingContext2D, progress: number, elapsedMs: number): void {
  const cx = 80

  // Wooden trunk
  ctx.fillStyle = '#451a03'
  ctx.fillRect(cx - 5, 98, 10, 14)
  ctx.fillStyle = '#78350f'
  ctx.fillRect(cx - 4, 98, 8, 13)
  ctx.fillStyle = '#92400e'
  ctx.fillRect(cx - 2, 99, 3, 11)

  // 4 layered evergreen tiers (bottom to top)
  const tiers = [
    { topY: 74, height: 26, halfBase: 27 },
    { topY: 56, height: 23, halfBase: 22 },
    { topY: 40, height: 20, halfBase: 16 },
    { topY: 25, height: 18, halfBase: 11 }
  ]

  for (const tier of tiers) {
    for (let dy = 0; dy < tier.height; dy++) {
      const ratio = dy / Math.max(1, tier.height - 1)
      const halfW = Math.max(1, Math.round(ratio * tier.halfBase))
      const y = tier.topY + dy
      const left = cx - halfW
      const width = halfW * 2 + 1

      // Dark outline
      ctx.fillStyle = '#0f291e'
      ctx.fillRect(left - 1, y, width + 2, 1)

      // Base deep pine
      ctx.fillStyle = '#14532d'
      ctx.fillRect(left, y, width, 1)

      // Mid pine fill
      if (width > 4) {
        ctx.fillStyle = '#166534'
        ctx.fillRect(left + 1, y, width - 3, 1)
      }

      // Left sunlit highlight
      if (width > 6 && dy > 1) {
        ctx.fillStyle = '#15803d'
        ctx.fillRect(left + 2, y, Math.max(2, Math.floor(width * 0.45)), 1)
      }

      // Snow-dusted bough tips on lower edges of each tier
      if (dy >= tier.height - 2) {
        ctx.fillStyle = '#e2e8f0'
        ctx.fillRect(left, y, 2, 1)
        ctx.fillRect(left + width - 2, y, 2, 1)
        if (dy === tier.height - 1 && width > 14) {
          ctx.fillStyle = '#f8fafc'
          ctx.fillRect(left + 5, y, 3, 1)
          ctx.fillRect(left + width - 8, y, 3, 1)
        }
      }
    }
  }

  // Golden garland ribbons appear progressively as elves decorate (0.2 -> 0.85)
  const garlands = [
    { threshold: 0.22, y: 90, x1: 60, x2: 100 },
    { threshold: 0.5, y: 74, x1: 64, x2: 96 },
    { threshold: 0.75, y: 58, x1: 69, x2: 91 }
  ]
  for (const g of garlands) {
    if (progress < g.threshold) continue
    for (let x = g.x1; x <= g.x2; x += 2) {
      const t = (x - g.x1) / Math.max(1, g.x2 - g.x1)
      const sag = Math.round(Math.sin(t * Math.PI) * 3)
      ctx.fillStyle = '#facc15'
      ctx.fillRect(x, g.y + sag, 2, 1)
      ctx.fillStyle = '#ca8a04'
      ctx.fillRect(x, g.y + sag + 1, 1, 1)
    }
  }

  // Ornaments placed progressively from 09:00 to 18:00
  for (const orn of ORNAMENTS) {
    if (progress < orn.threshold) continue
    if (orn.kind === 'bauble') {
      ctx.fillStyle = '#1a1c2c'
      ctx.fillRect(orn.x - 1, orn.y - 1, 4, 4)
      ctx.fillStyle = orn.color
      ctx.fillRect(orn.x, orn.y, 2, 2)
      ctx.fillStyle = orn.highlight
      ctx.fillRect(orn.x, orn.y, 1, 1)
    } else {
      // Tiny pixel candy cane
      ctx.fillStyle = '#ef4444'
      ctx.fillRect(orn.x, orn.y, 2, 1)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(orn.x + 1, orn.y + 1, 1, 1)
      ctx.fillStyle = '#ef4444'
      ctx.fillRect(orn.x + 1, orn.y + 2, 1, 1)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(orn.x + 1, orn.y + 3, 1, 1)
    }
  }

  // Golden Star Topper appears once tree is nearly finished (>= 0.88)
  if (progress >= 0.88) {
    const starFrame = Math.floor(elapsedMs / 450) % 2 === 0
    // Soft warm star halo
    ctx.fillStyle = starFrame ? 'rgba(253, 224, 71, 0.25)' : 'rgba(253, 224, 71, 0.14)'
    ctx.fillRect(cx - 7, 14, 15, 13)
    drawSprite(
      ctx,
      starFrame ? STAR_SPRITE_A : STAR_SPRITE_B,
      PALETTE,
      cx - 6,
      16
    )
  }
}

function drawLights(
  ctx: CanvasRenderingContext2D,
  snapshot: SceneSnapshot,
  elapsedMs: number
): void {
  if (snapshot.lightMode === 'off') return

  const isUrgent = snapshot.lightMode === 'urgent-blink'
  const t = elapsedMs / 1000

  if (isUrgent) {
    // Pulsing urgent beacon aura behind bulbs
    const pulse = Math.sin(t * 14) > 0
    ctx.fillStyle = pulse ? 'rgba(251, 191, 36, 0.22)' : 'rgba(239, 68, 68, 0.2)'
    ctx.fillRect(58, 28, 45, 72)
  }

  for (let i = 0; i < BULBS.length; i++) {
    const bulb = BULBS[i]
    let lit: boolean
    let brightColor = bulb.color
    let haloColor = bulb.glowColor

    if (isUrgent) {
      // Rapid alternating high-contrast urgent flash!
      const fastTick = Math.floor(elapsedMs / 140)
      lit = (fastTick + i) % 2 === 0
      brightColor = fastTick % 2 === 0 ? '#fffbeb' : '#fde047'
      haloColor = fastTick % 2 === 0 ? 'rgba(254, 240, 138, 0.65)' : 'rgba(239, 68, 68, 0.55)'
    } else {
      const wave = Math.sin(t * 2.4 + bulb.phase)
      lit = wave > -0.25
    }

    if (lit) {
      const haloSize = isUrgent ? 5 : snapshot.ambientLightBrightness > 0.7 ? 4 : 3
      const offset = Math.floor((haloSize - 2) / 2)
      ctx.fillStyle = haloColor
      ctx.fillRect(bulb.x - offset, bulb.y - offset, haloSize, haloSize)

      ctx.fillStyle = brightColor
      ctx.fillRect(bulb.x, bulb.y, 2, 2)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(bulb.x, bulb.y, 1, 1)
    } else {
      ctx.fillStyle = '#334155'
      ctx.fillRect(bulb.x, bulb.y, 2, 2)
    }
  }
}

function drawCandle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  glow: number,
  elapsedMs: number,
  seed: number
): void {
  const flickerFrame = Math.floor((elapsedMs + seed * 190) / 140) % 3
  const flameH = flickerFrame === 1 ? 4 : 3
  const flameShift = flickerFrame === 2 ? 1 : 0

  // Warm stepped glow halo scaled by time-of-day candleGlow
  const outerAlpha = (0.1 + glow * 0.16).toFixed(2)
  const innerAlpha = (0.18 + glow * 0.24).toFixed(2)
  ctx.fillStyle = `rgba(251, 146, 60, ${outerAlpha})`
  ctx.fillRect(x - 4, y - height - 6, 12, 12)
  ctx.fillStyle = `rgba(253, 224, 71, ${innerAlpha})`
  ctx.fillRect(x - 2, y - height - 4, 8, 7)

  // Candle body (cream wax with red stripe & melted drip)
  ctx.fillStyle = '#1a1c2c'
  ctx.fillRect(x - 1, y - height, 6, height + 1)
  ctx.fillStyle = '#fef3c7'
  ctx.fillRect(x, y - height + 1, 4, height - 1)
  ctx.fillStyle = '#fde68a'
  ctx.fillRect(x + 3, y - height + 1, 1, height - 1)
  ctx.fillStyle = '#ef4444'
  ctx.fillRect(x, y - height + 3, 4, 1)
  // Wick
  ctx.fillStyle = '#1a1c2c'
  ctx.fillRect(x + 1, y - height - 1, 1, 1)
  // Flickering flame
  ctx.fillStyle = '#fb923c'
  ctx.fillRect(x + 1 + flameShift, y - height - 1 - flameH, 2, flameH)
  ctx.fillStyle = '#fef08a'
  ctx.fillRect(x + 1, y - height - flameH, 2, Math.max(1, flameH - 1))
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(x + 1, y - height - 2, 1, 1)
}

function drawGifts(
  ctx: CanvasRenderingContext2D,
  progress: number,
  hoverGifts: boolean,
  elapsedMs: number
): void {
  const bounce = hoverGifts ? Math.round(Math.abs(Math.sin(elapsedMs / 160)) * -2) : 0
  if (progress >= 0.15) {
    drawSprite(ctx, GIFT_RED, PALETTE, 56, 105 + bounce)
  }
  if (progress >= 0.42) {
    drawSprite(ctx, GIFT_TEAL, PALETTE, 69, 104 + (hoverGifts ? bounce : 0))
  }
  if (progress >= 0.68) {
    drawSprite(ctx, GIFT_PLUM, PALETTE, 92, 107 + bounce)
  }
  if (progress >= 0.9) {
    drawSprite(ctx, GIFT_SKY, PALETTE, 81, 108 + (hoverGifts ? bounce : 0))
  }
}

function drawWoodenLadder(ctx: CanvasRenderingContext2D, x: number, bottomY: number, height: number): void {
  const topY = bottomY - height
  ctx.fillStyle = '#78350f'
  ctx.fillRect(x, topY, 1, height)
  ctx.fillRect(x + 6, topY, 1, height)
  ctx.fillStyle = '#b45309'
  for (let ry = topY + 3; ry < bottomY - 2; ry += 5) {
    ctx.fillRect(x + 1, ry, 5, 1)
  }
}

function drawElves(ctx: CanvasRenderingContext2D, snapshot: SceneSnapshot, elapsedMs: number): void {
  if (!snapshot.elvesWorking) return

  const t = elapsedMs / 1000
  const frame = Math.floor(elapsedMs / 320) % 2 === 0

  // Elf 1: climbs wooden ladder on left side of tree, height tracks decorationProgress!
  const ladderX = 50
  const ladderBottom = 112
  const ladderHeight = 46
  drawWoodenLadder(ctx, ladderX, ladderBottom, ladderHeight)

  const climbSpan = Math.min(1, snapshot.decorationProgress + 0.08)
  const bob = Math.sin(t * 2.2) * 3
  const elf1Y = Math.round(92 - climbSpan * 30 + bob)
  drawSprite(ctx, frame ? ELF_GREEN_A : ELF_GREEN_B, PALETTE, ladderX - 2, elf1Y)

  // Occasional sparkle when decorator elf hangs an ornament
  if (Math.sin(t * 3.5) > 0.65) {
    ctx.fillStyle = '#fef08a'
    ctx.fillRect(ladderX + 10, elf1Y + 4, 1, 3)
    ctx.fillRect(ladderX + 9, elf1Y + 5, 3, 1)
  }

  // Elf 2: toddles on the right side near gifts carrying tiny ornament
  const walkCycle = Math.sin(t * 1.1)
  const elf2X = Math.round(101 + walkCycle * 6)
  const elf2Y = 98 + (frame ? 0 : -1)
  const facingLeft = Math.cos(t * 1.1) < 0
  drawSprite(ctx, frame ? ELF_RED_A : ELF_RED_B, PALETTE, elf2X, elf2Y, facingLeft)
}

function drawSanta(ctx: CanvasRenderingContext2D, snapshot: SceneSnapshot, elapsedMs: number): void {
  if (!snapshot.santaPresent) return

  // Smooth walk-in (0..0.12), wave beside tree (0.12..0.88), walk-out (0.88..1.0)
  const p = snapshot.santaVisitProgress
  const stopX = 30
  let x = stopX
  let waving = true

  if (p < 0.12) {
    const ratio = p / 0.12
    x = Math.round(-18 + (stopX + 18) * ratio)
    waving = false
  } else if (p > 0.88) {
    const ratio = (p - 0.88) / 0.12
    x = Math.round(stopX + (180 - stopX) * ratio)
    waving = false
  }

  const stepBob = Math.floor(elapsedMs / 260) % 2 === 0 ? 0 : -1
  const sprite = waving && Math.floor(elapsedMs / 340) % 2 === 0 ? SANTA_WAVE : SANTA_WALK
  drawSprite(ctx, sprite, PALETTE, x, 94 + (waving ? 0 : stepBob))

  // Golden magic sparkles around Santa when waving
  if (waving) {
    const sp = Math.floor(elapsedMs / 220) % 4
    ctx.fillStyle = '#fde047'
    ctx.fillRect(x + 15 + (sp % 2), 92 - sp, 1, 1)
    ctx.fillRect(x + 2, 95 - ((sp + 2) % 3), 1, 1)
  }
}

function drawRudolph(ctx: CanvasRenderingContext2D, snapshot: SceneSnapshot, elapsedMs: number): void {
  const excited = snapshot.santaPresent || snapshot.lightMode === 'urgent-blink'
  const hopInterval = excited ? 220 : 1200
  const isHop = excited ? Math.floor(elapsedMs / hopInterval) % 2 === 0 : false
  const rx = 123
  const ry = isHop ? 92 : 94

  drawSprite(ctx, isHop ? RUDOLPH_HOP : RUDOLPH_IDLE, PALETTE, rx, ry)

  // Glowing blinking red nose!
  const noseBright = Math.sin(elapsedMs / (excited ? 140 : 420)) > -0.2
  const noseX = rx + 1
  const noseY = ry + 6
  if (noseBright) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.45)'
    ctx.fillRect(noseX - 1, noseY - 1, 3, 3)
    ctx.fillStyle = '#ff2d55'
    ctx.fillRect(noseX, noseY, 1, 1)
  } else {
    ctx.fillStyle = '#b91c1c'
    ctx.fillRect(noseX, noseY, 1, 1)
  }
}

function drawSnowman(ctx: CanvasRenderingContext2D, elapsedMs: number): void {
  const waveCycle = Math.floor(elapsedMs / 650) % 5 === 0
  drawSprite(ctx, waveCycle ? SNOWMAN_WAVE : SNOWMAN_IDLE, PALETTE, 8, 96)
}

function drawMailbox(
  ctx: CanvasRenderingContext2D,
  unreadCount: number,
  hovered: boolean,
  elapsedMs: number
): void {
  const mx = 26
  const my = 97
  const hasUnread = unreadCount > 0
  const blinkOn = Math.floor(elapsedMs / 360) % 2 === 0

  drawSprite(ctx, hasUnread ? MAILBOX_UNREAD : MAILBOX_IDLE, PALETTE, mx, my)

  // Blinking sky-blue beacon on mailbox & floating envelope when unread letters exist
  if (hasUnread) {
    if (blinkOn) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.48)'
      ctx.fillRect(mx + 2, my + 4, 5, 5)
      ctx.fillStyle = '#bae6fd'
      ctx.fillRect(mx + 4, my + 6, 1, 1)
    }

    const bobY = my - 10 + Math.round(Math.sin(elapsedMs / 240) * 1.5)
    if (blinkOn) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.4)'
      ctx.fillRect(mx, bobY - 1, 11, 9)
    }
    drawSprite(ctx, ENVELOPE_SPRITE, PALETTE, mx + 1, bobY)

    // Tiny blinking sky-blue sparkle pixels beside the floating envelope
    if (blinkOn) {
      ctx.fillStyle = '#7dd3fc'
      ctx.fillRect(mx - 1, bobY + 1, 1, 1)
      ctx.fillRect(mx + 11, bobY + 4, 1, 1)
    }
  } else if (hovered) {
    // Subtle hover highlight on mailbox slot
    ctx.fillStyle = 'rgba(248, 250, 252, 0.35)'
    ctx.fillRect(mx + 1, my + 4, 9, 5)
  }
}

function drawSnow(
  ctx: CanvasRenderingContext2D,
  flakes: Snowflake[],
  snowIntensity: number,
  weatherAlpha: number,
  elapsedMs: number
): void {
  if (weatherAlpha <= 0.02) return
  const activeCount = Math.max(8, Math.round(flakes.length * snowIntensity))
  const t = elapsedMs / 1000
  const bigAlpha = (0.92 * weatherAlpha).toFixed(2)
  const smallAlpha = (0.8 * weatherAlpha).toFixed(2)

  for (let i = 0; i < activeCount; i++) {
    const f = flakes[i]
    const y = (f.y + elapsedMs * 0.018 * f.speed) % (PIXEL_HEIGHT - 4)
    const x = (f.x + Math.sin(t * 0.9 + f.phase) * 5 + PIXEL_WIDTH) % PIXEL_WIDTH

    ctx.fillStyle =
      f.size === 2 ? `rgba(248, 250, 252, ${bigAlpha})` : `rgba(226, 232, 240, ${smallAlpha})`
    ctx.fillRect(Math.round(x), Math.round(y), f.size, f.size)
  }
}

export function renderTinyTreeScene(
  ctx: CanvasRenderingContext2D,
  snapshot: SceneSnapshot,
  flakes: Snowflake[],
  elapsedMs: number,
  hoverZone: HoverZone,
  unreadLetterCount = 0,
  weatherAlpha = 1
): void {
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, PIXEL_WIDTH, PIXEL_HEIGHT)

  // Ground snow bank
  drawSnowGround(ctx)

  // Background-layer snowman on the far left
  drawSnowman(ctx, elapsedMs)

  // Snowy crimson mailbox beside snowman
  drawMailbox(ctx, unreadLetterCount, hoverZone === 'mailbox', elapsedMs)

  // Centerpiece Christmas Tree + progressive ornaments + star
  drawTree(ctx, snapshot.decorationProgress, elapsedMs)

  // Fairy lights (ambient twinkle or urgent schedule blink!)
  drawLights(ctx, snapshot, elapsedMs)

  // Gifts accumulate one by one beneath the tree from 09:00 to 18:00
  drawGifts(ctx, snapshot.decorationProgress, hoverZone === 'gifts', elapsedMs)

  // Cozy flickering candles flanking the gifts
  drawCandle(ctx, 43, 113, 8, snapshot.candleGlow, elapsedMs, 1)
  drawCandle(ctx, 108, 114, 6, snapshot.candleGlow, elapsedMs, 2)

  // Elves decorating from 09:00 to 18:00
  drawElves(ctx, snapshot, elapsedMs)

  // Rudolph on the right
  drawRudolph(ctx, snapshot, elapsedMs)

  // Rare Santa visit at 11:00 and 17:00
  drawSanta(ctx, snapshot, elapsedMs)

  // Random intermittent falling pixel snow foreground
  drawSnow(ctx, flakes, snapshot.snowIntensity, weatherAlpha, elapsedMs)
}

export function getHoverZone(pixelX: number, pixelY: number, santaPresent: boolean): HoverZone {
  if (pixelX >= 24 && pixelX <= 40 && pixelY >= 84 && pixelY <= 116) {
    return 'mailbox'
  }
  if (santaPresent && pixelX >= 28 && pixelX <= 54 && pixelY >= 90 && pixelY <= 116) {
    return 'santa'
  }
  if (pixelX >= 54 && pixelX <= 102 && pixelY >= 102 && pixelY <= 116) {
    return 'gifts'
  }
  if (pixelX >= 120 && pixelX <= 145 && pixelY >= 90 && pixelY <= 116) {
    return 'rudolph'
  }
  if (pixelX >= 6 && pixelX <= 24 && pixelY >= 94 && pixelY <= 116) {
    return 'snowman'
  }
  if (pixelX >= 52 && pixelX <= 108 && pixelY >= 15 && pixelY <= 105) {
    return 'tree'
  }
  return 'none'
}

export function isOpaquePixel(
  ctx: CanvasRenderingContext2D,
  pixelX: number,
  pixelY: number
): boolean {
  const x = Math.floor(pixelX)
  const y = Math.floor(pixelY)
  if (x < 0 || y < 0 || x >= PIXEL_WIDTH || y >= PIXEL_HEIGHT) return false
  // Check a small 5x5 neighborhood around cursor so clicking/hovering feels forgiving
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
