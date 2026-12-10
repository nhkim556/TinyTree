import type { SceneSnapshot } from '@shared/types'
import {
  drawSprite,
  ELF_GREEN_A,
  ELF_GREEN_B,
  ELF_RED_A,
  ELF_RED_B,
  GIFT_PLUM,
  GIFT_RED,
  GIFT_SKY,
  GIFT_TEAL,
  PALETTE,
  RUDOLPH_HOP,
  RUDOLPH_IDLE,
  SANTA_WALK,
  SANTA_WAVE,
  SNOWMAN_IDLE,
  SNOWMAN_WAVE,
  STAR_SPRITE_A,
  STAR_SPRITE_B
} from '../pixelArt/sprites'
import { drawScheduleFireworks } from './fireworks'
import { drawSharedMailbox } from './mailboxRenderer'
import { drawNoticeBoard, isNoticeBoardHit } from './noticeBoard'
import { drawStreetlampClock, isStreetlampClockHit } from './streetlampClock'
import {
  PIXEL_HEIGHT,
  PIXEL_WIDTH,
  type HoverZone,
  type ThemePack,
  type ThemeRenderArgs,
  type WeatherParticle
} from './types'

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

function drawSnowGround(ctx: CanvasRenderingContext2D): void {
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
  ctx.fillStyle = 'rgba(26, 28, 44, 0.35)'
  ctx.fillRect(28, 119, 104, 1)
}

function drawTree(ctx: CanvasRenderingContext2D, progress: number, elapsedMs: number): void {
  const cx = 80
  ctx.fillStyle = '#451a03'
  ctx.fillRect(cx - 5, 98, 10, 14)
  ctx.fillStyle = '#78350f'
  ctx.fillRect(cx - 4, 98, 8, 13)
  ctx.fillStyle = '#92400e'
  ctx.fillRect(cx - 2, 99, 3, 11)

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

      ctx.fillStyle = '#0f291e'
      ctx.fillRect(left - 1, y, width + 2, 1)
      ctx.fillStyle = '#14532d'
      ctx.fillRect(left, y, width, 1)
      if (width > 4) {
        ctx.fillStyle = '#166534'
        ctx.fillRect(left + 1, y, width - 3, 1)
      }
      if (width > 6 && dy > 1) {
        ctx.fillStyle = '#15803d'
        ctx.fillRect(left + 2, y, Math.max(2, Math.floor(width * 0.45)), 1)
      }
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

  for (const g of [
    { threshold: 0.22, y: 90, x1: 60, x2: 100 },
    { threshold: 0.5, y: 74, x1: 64, x2: 96 },
    { threshold: 0.75, y: 58, x1: 69, x2: 91 }
  ]) {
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

  if (progress >= 0.88) {
    const starFrame = Math.floor(elapsedMs / 450) % 2 === 0
    ctx.fillStyle = starFrame ? 'rgba(253, 224, 71, 0.25)' : 'rgba(253, 224, 71, 0.14)'
    ctx.fillRect(cx - 7, 14, 15, 13)
    drawSprite(ctx, starFrame ? STAR_SPRITE_A : STAR_SPRITE_B, PALETTE, cx - 6, 16)
  }
}

function drawLights(
  ctx: CanvasRenderingContext2D,
  snapshot: SceneSnapshot,
  elapsedMs: number
): void {
  if (snapshot.lightMode === 'off') return
  const t = elapsedMs / 1000

  for (let i = 0; i < BULBS.length; i++) {
    const bulb = BULBS[i]
    const lit = Math.sin(t * 2.4 + bulb.phase) > -0.25

    if (lit) {
      const haloSize = snapshot.ambientLightBrightness > 0.7 ? 4 : 3
      const offset = Math.floor((haloSize - 2) / 2)
      ctx.fillStyle = bulb.glowColor
      ctx.fillRect(bulb.x - offset, bulb.y - offset, haloSize, haloSize)
      ctx.fillStyle = bulb.color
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

  ctx.fillStyle = `rgba(251, 146, 60, ${(0.1 + glow * 0.16).toFixed(2)})`
  ctx.fillRect(x - 4, y - height - 6, 12, 12)
  ctx.fillStyle = `rgba(253, 224, 71, ${(0.18 + glow * 0.24).toFixed(2)})`
  ctx.fillRect(x - 2, y - height - 4, 8, 7)

  ctx.fillStyle = '#1a1c2c'
  ctx.fillRect(x - 1, y - height, 6, height + 1)
  ctx.fillStyle = '#fef3c7'
  ctx.fillRect(x, y - height + 1, 4, height - 1)
  ctx.fillStyle = '#fde68a'
  ctx.fillRect(x + 3, y - height + 1, 1, height - 1)
  ctx.fillStyle = '#ef4444'
  ctx.fillRect(x, y - height + 3, 4, 1)
  ctx.fillStyle = '#1a1c2c'
  ctx.fillRect(x + 1, y - height - 1, 1, 1)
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
  hoverProps: boolean,
  celebrating: boolean,
  elapsedMs: number
): void {
  const bounce = hoverProps
    ? Math.round(Math.abs(Math.sin(elapsedMs / 160)) * -2)
    : celebrating
      ? Math.round(Math.abs(Math.sin(elapsedMs / 180)) * -2)
      : 0
  const altBounce = celebrating ? Math.round(Math.abs(Math.cos(elapsedMs / 180)) * -2) : hoverProps ? bounce : 0
  if (progress >= 0.15) drawSprite(ctx, GIFT_RED, PALETTE, 56, 105 + bounce)
  if (progress >= 0.42) drawSprite(ctx, GIFT_TEAL, PALETTE, 69, 104 + altBounce)
  if (progress >= 0.68) drawSprite(ctx, GIFT_PLUM, PALETTE, 92, 107 + bounce)
  if (progress >= 0.9) drawSprite(ctx, GIFT_SKY, PALETTE, 81, 108 + altBounce)
}

function drawElves(ctx: CanvasRenderingContext2D, snapshot: SceneSnapshot, elapsedMs: number): void {
  if (!snapshot.elvesWorking && !snapshot.completionCelebration) return
  const t = elapsedMs / 1000

  // Joyful finale dance when tree decorating finishes!
  if (snapshot.completionCelebration) {
    const danceFrame = Math.floor(elapsedMs / 150) % 2 === 0
    const sway = Math.round(Math.sin(elapsedMs / 130) * 2)
    const hopA = danceFrame ? -3 : 0
    const hopB = danceFrame ? 0 : -3
    drawSprite(ctx, danceFrame ? ELF_GREEN_A : ELF_GREEN_B, PALETTE, 46 + sway, 98 + hopA, sway < 0)
    drawSprite(ctx, danceFrame ? ELF_RED_B : ELF_RED_A, PALETTE, 103 - sway, 98 + hopB, sway > 0)

    // Celebratory sparkles above both cheering elves
    ctx.fillStyle = '#fde047'
    ctx.fillRect(49 + sway, 92 + hopA, 1, 2)
    ctx.fillRect(106 - sway, 92 + hopB, 1, 2)
    return
  }

  const frame = Math.floor(elapsedMs / 320) % 2 === 0

  // Wooden ladder
  const ladderX = 50
  ctx.fillStyle = '#78350f'
  ctx.fillRect(ladderX, 66, 1, 46)
  ctx.fillRect(ladderX + 6, 66, 1, 46)
  ctx.fillStyle = '#b45309'
  for (let ry = 69; ry < 110; ry += 5) ctx.fillRect(ladderX + 1, ry, 5, 1)

  const climbSpan = Math.min(1, snapshot.decorationProgress + 0.08)
  const elf1Y = Math.round(92 - climbSpan * 30 + Math.sin(t * 2.2) * 3)
  drawSprite(ctx, frame ? ELF_GREEN_A : ELF_GREEN_B, PALETTE, ladderX - 2, elf1Y)

  if (Math.sin(t * 3.5) > 0.65) {
    ctx.fillStyle = '#fef08a'
    ctx.fillRect(ladderX + 10, elf1Y + 4, 1, 3)
    ctx.fillRect(ladderX + 9, elf1Y + 5, 3, 1)
  }

  const elf2X = Math.round(101 + Math.sin(t * 1.1) * 6)
  drawSprite(ctx, frame ? ELF_RED_A : ELF_RED_B, PALETTE, elf2X, 98 + (frame ? 0 : -1), Math.cos(t * 1.1) < 0)
}

function drawSanta(ctx: CanvasRenderingContext2D, snapshot: SceneSnapshot, elapsedMs: number): void {
  if (!snapshot.santaPresent) return
  const p = snapshot.santaVisitProgress
  const stopX = 34
  let x = stopX
  let waving = true

  if (p < 0.12) {
    x = Math.round(-18 + (stopX + 18) * (p / 0.12))
    waving = false
  } else if (p > 0.88) {
    x = Math.round(stopX + (180 - stopX) * ((p - 0.88) / 0.12))
    waving = false
  }

  const stepBob = Math.floor(elapsedMs / 260) % 2 === 0 ? 0 : -1
  const sprite = waving && Math.floor(elapsedMs / 340) % 2 === 0 ? SANTA_WAVE : SANTA_WALK
  drawSprite(ctx, sprite, PALETTE, x, 94 + (waving ? 0 : stepBob))

  if (waving) {
    const sp = Math.floor(elapsedMs / 220) % 4
    ctx.fillStyle = '#fde047'
    ctx.fillRect(x + 15 + (sp % 2), 92 - sp, 1, 1)
    ctx.fillRect(x + 2, 95 - ((sp + 2) % 3), 1, 1)
  }
}

function drawRudolph(ctx: CanvasRenderingContext2D, snapshot: SceneSnapshot, elapsedMs: number): void {
  const celebrating = snapshot.completionCelebration
  const excited = snapshot.santaPresent || snapshot.lightMode === 'urgent-blink' || celebrating
  const isHop = excited && Math.floor(elapsedMs / (celebrating ? 150 : 220)) % 2 === 0
  const wiggleX = celebrating ? Math.round(Math.sin(elapsedMs / 130) * 1.6) : 0
  const rx = 123 + wiggleX
  const ry = isHop ? (celebrating ? 91 : 92) : 94
  drawSprite(ctx, isHop ? RUDOLPH_HOP : RUDOLPH_IDLE, PALETTE, rx, ry)

  const noseBright = Math.sin(elapsedMs / (excited ? 140 : 420)) > -0.2
  if (noseBright) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.45)'
    ctx.fillRect(rx, ry + 5, 3, 3)
    ctx.fillStyle = '#ff2d55'
    ctx.fillRect(rx + 1, ry + 6, 1, 1)
  } else {
    ctx.fillStyle = '#b91c1c'
    ctx.fillRect(rx + 1, ry + 6, 1, 1)
  }
}

function drawSnow(
  ctx: CanvasRenderingContext2D,
  particles: WeatherParticle[],
  snowIntensity: number,
  weatherAlpha: number,
  elapsedMs: number
): void {
  if (weatherAlpha <= 0.02) return
  const activeCount = Math.max(8, Math.round(particles.length * snowIntensity))
  const t = elapsedMs / 1000
  const a2 = (0.92 * weatherAlpha).toFixed(2)
  const a1 = (0.8 * weatherAlpha).toFixed(2)

  for (let i = 0; i < activeCount; i++) {
    const f = particles[i]
    const y = (f.y + elapsedMs * 0.018 * f.speed) % (PIXEL_HEIGHT - 4)
    const x = (f.x + Math.sin(t * 0.9 + f.phase) * 5 + PIXEL_WIDTH) % PIXEL_WIDTH
    ctx.fillStyle = f.size === 2 ? `rgba(248, 250, 252, ${a2})` : `rgba(226, 232, 240, ${a1})`
    ctx.fillRect(Math.round(x), Math.round(y), f.size, f.size)
  }
}

export const xmasTheme: ThemePack = {
  id: 'xmas',
  name: '겨울 · 크리스마스',
  icon: '🎄',
  labels: {
    rareVisitorBubble: '🎅 호호호! 산타가 찾아왔어요!',
    propsHint: '🎁 꾸미기 진행에 따라 선물이 완성돼요!',
    leftCompanionHint: '⛄ 눈사람이 인사해요!',
    rightCompanionHint: '🦌 반짝반짝 루돌프 코!',
    treeWorkingHint: (pct, rangeLabel) => `🎄 꾸미기 ${pct}% (${rangeLabel}) · 클릭해서 시간 설정`,
    treeDoneHint: (endLabel) => `🎄 오늘 트리 완성! (${endLabel}) · 클릭해서 시간 설정`,
    treeBeforeWorkHint: (startTime) => `🎄 ${startTime} 시작 예정 · 클릭해서 시간 설정`,
    preset11Label: '11:00 🎅',
    preset17Label: '17:00 🎅',
    preset22Label: '22:00 ❄️'
  },
  render({
    ctx,
    snapshot,
    particles,
    elapsedMs,
    hoverZone,
    unreadLetterCount,
    todoPendingCount,
    todoTotalCount,
    weatherAlpha
  }: ThemeRenderArgs) {
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, PIXEL_WIDTH, PIXEL_HEIGHT)

    const celebrating = snapshot.completionCelebration
    drawSnowGround(ctx)
    if (snapshot.lightMode === 'urgent-blink' || celebrating) {
      drawScheduleFireworks(ctx, elapsedMs)
    }

    drawNoticeBoard(
      ctx,
      hoverZone === 'board',
      elapsedMs,
      'winter',
      todoPendingCount,
      todoTotalCount
    )

    const snowmanWiggleX = celebrating ? Math.round(Math.sin(elapsedMs / 130) * 1.6) : 0
    const snowmanHopY = celebrating && Math.floor(elapsedMs / 160) % 2 === 0 ? -2 : 0
    const snowmanWave = celebrating
      ? Math.floor(elapsedMs / 160) % 2 === 0
      : Math.floor(elapsedMs / 650) % 5 === 0
    drawSprite(
      ctx,
      snowmanWave ? SNOWMAN_WAVE : SNOWMAN_IDLE,
      PALETTE,
      8 + snowmanWiggleX,
      96 + snowmanHopY
    )

    drawSharedMailbox(ctx, unreadLetterCount, hoverZone === 'mailbox', elapsedMs, 'snow')
    drawTree(ctx, snapshot.decorationProgress, elapsedMs)
    drawLights(ctx, snapshot, elapsedMs)
    drawGifts(ctx, snapshot.decorationProgress, hoverZone === 'props', celebrating, elapsedMs)
    drawCandle(ctx, 43, 113, 8, snapshot.candleGlow, elapsedMs, 1)
    drawCandle(ctx, 108, 114, 6, snapshot.candleGlow, elapsedMs, 2)
    drawElves(ctx, snapshot, elapsedMs)
    drawStreetlampClock(ctx, snapshot, hoverZone === 'clock', elapsedMs, 'winter')
    drawRudolph(ctx, snapshot, elapsedMs)
    drawSanta(ctx, snapshot, elapsedMs)
    drawSnow(ctx, particles, snapshot.snowIntensity, weatherAlpha, elapsedMs)
  },
  getHoverZone(pixelX: number, pixelY: number, rareVisitorPresent: boolean): HoverZone {
    if (isNoticeBoardHit(pixelX, pixelY)) return 'board'
    if (pixelX >= 24 && pixelX <= 40 && pixelY >= 84 && pixelY <= 116) return 'mailbox'
    if (isStreetlampClockHit(pixelX, pixelY) && !(pixelX <= 141 && pixelY >= 92)) return 'clock'
    if (rareVisitorPresent && pixelX >= 30 && pixelX <= 56 && pixelY >= 90 && pixelY <= 116) {
      return 'rareVisitor'
    }
    if (pixelX >= 54 && pixelX <= 102 && pixelY >= 102 && pixelY <= 116) return 'props'
    if (pixelX >= 120 && pixelX <= 143 && pixelY >= 90 && pixelY <= 116) return 'rightCompanion'
    if (pixelX >= 6 && pixelX <= 24 && pixelY >= 94 && pixelY <= 116) return 'leftCompanion'
    if (pixelX >= 52 && pixelX <= 108 && pixelY >= 15 && pixelY <= 105) return 'tree'
    return 'none'
  }
}
