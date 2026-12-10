import type { SceneSnapshot } from '@shared/types'
import { drawSprite, type Palette, type SpriteGrid } from '../pixelArt/sprites'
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

const SPRING_PALETTE: Palette = {
  k: '#1f2937',
  w: '#ffffff',
  c: '#fef3c7',
  p: '#f472b6',
  P: '#ec4899',
  l: '#fbcfe8',
  L: '#fdf2f8',
  r: '#ef4444',
  R: '#b91c1c',
  o: '#fb923c',
  O: '#ea580c',
  y: '#fde047',
  Y: '#eab308',
  g: '#4ade80',
  G: '#16a34a',
  d: '#15803d',
  b: '#92400e',
  B: '#78350f',
  t: '#d97706',
  u: '#38bdf8',
  s: '#cbd5e1'
}

// Cute White Bunny on the left (12x16)
const BUNNY_IDLE: SpriteGrid = [
  '..kk..kk....',
  '.kwwkkwwk...',
  '.kwpk.kwpk..',
  '.kwwk.kwwk..',
  '..kwwwwwwk..',
  '.kwwwwwwwwk.',
  '.kwkwwwwkwk.',
  '.kwpwwwwpwk.',
  '..kwwwwwwk..',
  '.kwwwwwwwwk.',
  '.kwwwwwwwwkw',
  '..kwwwwwwk..',
  '..kwwkkwwk..',
  '..kkk..kkk..'
]

const BUNNY_HOP: SpriteGrid = [
  '..kk..kk....',
  '.kwwkkwwk...',
  '.kwpk.kwpk..',
  '.kwwk.kwwk..',
  '..kwwwwwwk..',
  '.kwwwwwwwwk.',
  '.kwkwwwwkwk.',
  '.kwpwwwwpwk.',
  '..kwwwwwwk..',
  '.kwwwwwwwwkw',
  '.kwwwwwwwwk.',
  '..kwwkkwwk..',
  '..kkk..kkk..',
  '............'
]

// Cute Squirrel on the right (15x16)
const SQUIRREL_IDLE: SpriteGrid = [
  '.........kkkk..',
  '..kk.kk.koooOk.',
  '..ktttkkoooOOOk',
  '.ktttttkookOOOk',
  '.ktktttkokOOOk.',
  '.kttccckkOOOk..',
  '..ktttttkOOk...',
  '.kttccttttk....',
  '.kttccttttk....',
  '..kttttttk.....',
  '..kttk.ktk.....',
  '..kkk..kkk.....'
]

const SQUIRREL_HOP: SpriteGrid = [
  '........kkkk...',
  '..kk.kkkoooOk..',
  '..ktttkkoooOOOk',
  '.ktttttkookOOOk',
  '.ktktttkokOOOk.',
  '.kttccckkOOOk..',
  '..ktttttkOOk...',
  '.kttccttttk....',
  '..kttttttk.....',
  '.kttk...ktk....',
  '.kkk....kkk....',
  '...............'
]

// Rare Visitor at 11:00 & 17:00: Adorable Cheese Cat (15x16)
const CAT_WALK: SpriteGrid = [
  '.kk.....kk.....',
  'koOk...koOk....',
  'kooOkkkoook....',
  'koooooooooOk...',
  'kokooooookOk...',
  'koopoooopoOk...',
  '.kooccccoOk..kk',
  '..koooooOk..kOk',
  '..koOoooOkkkoOk',
  '..kcoooocooOOk.',
  '..kcoooocOOk...',
  '..koottook.....',
  '..kookkook.....',
  '..kkk..kkk.....'
]

const CAT_WAVE: SpriteGrid = [
  '.kk.....kk..kk.',
  'koOk...koOkkook',
  'kooOkkkoookook.',
  'koooooooooOkk..',
  'kokooooookOk...',
  'koopoooopoOk...',
  '.kooccccoOk..kk',
  '..koooooOk..kOk',
  '..koOoooOkkkoOk',
  '..kcoooocooOOk.',
  '..kcoooocOOk...',
  '..koottook.....',
  '..kookkook.....',
  '..kkk..kkk.....'
]

// Daytime Spring Songbirds tending the cherry blossom tree (09:00 ~ 18:00)
const BIRD_A: SpriteGrid = [
  '..kkk...',
  '.kuuuuk.',
  'ykukuku.',
  '.kucuck.',
  '..kkkk..'
]

const BIRD_B: SpriteGrid = [
  '..kkk.k.',
  '.kuuuuk.',
  'ykukuku.',
  '.kucuck.',
  '..k..k..'
]

// Progressive Picnic Props beneath the cherry tree (appear at 15%, 42%, 68%, 90%)
const PROP_BENTO: SpriteGrid = [
  '.kkkkkkkkk.',
  'krrrrrrrrrk',
  'krwwyyywwrk',
  'krwwgggwwrk',
  'kRRRRRRRRRk',
  '.kkkkkkkkk.'
]

const PROP_BASKET: SpriteGrid = [
  '...kkkkk...',
  '..kt...tk..',
  '.krrrrrrrk.',
  'ktttttttttk',
  'kttbttbtttk',
  'kBBBBBBBBBk',
  '.kkkkkkkkk.'
]

const PROP_TULIP: SpriteGrid = [
  '..r.r.r..',
  '..rrrrr..',
  '...rrr...',
  '...gGg...',
  '..ktttk..',
  '..kBBBk..',
  '...kkk...'
]

const PROP_TEAPOT: SpriteGrid = [
  '...kkk...',
  '.kkwwwkk.',
  'kwuwwwuwk',
  '.kwwwwwk.',
  '..kkkkk..'
]

interface LanternSpec {
  x: number
  y: number
  color: string
  glowColor: string
  phase: number
}

const LANTERNS: readonly LanternSpec[] = [
  { x: 56, y: 69, color: '#fef08a', glowColor: 'rgba(254, 240, 138, 0.35)', phase: 0.0 },
  { x: 67, y: 73, color: '#fda4af', glowColor: 'rgba(253, 164, 175, 0.35)', phase: 0.6 },
  { x: 80, y: 72, color: '#fef08a', glowColor: 'rgba(254, 240, 138, 0.35)', phase: 1.2 },
  { x: 93, y: 73, color: '#fbcfe8', glowColor: 'rgba(251, 207, 232, 0.35)', phase: 1.8 },
  { x: 103, y: 68, color: '#fef08a', glowColor: 'rgba(254, 240, 138, 0.35)', phase: 2.4 },
  { x: 61, y: 55, color: '#fda4af', glowColor: 'rgba(253, 164, 175, 0.35)', phase: 0.4 },
  { x: 73, y: 57, color: '#fef08a', glowColor: 'rgba(254, 240, 138, 0.35)', phase: 1.0 },
  { x: 87, y: 57, color: '#fef08a', glowColor: 'rgba(254, 240, 138, 0.35)', phase: 1.7 },
  { x: 98, y: 54, color: '#fda4af', glowColor: 'rgba(253, 164, 175, 0.35)', phase: 2.3 },
  { x: 68, y: 42, color: '#fef08a', glowColor: 'rgba(254, 240, 138, 0.35)', phase: 0.8 },
  { x: 80, y: 39, color: '#fbcfe8', glowColor: 'rgba(251, 207, 232, 0.35)', phase: 1.5 },
  { x: 91, y: 42, color: '#fef08a', glowColor: 'rgba(254, 240, 138, 0.35)', phase: 2.1 }
]

interface BlossomCluster {
  cx: number
  cy: number
  rx: number
  ry: number
  threshold: number
}

const BLOSSOM_CLUSTERS: readonly BlossomCluster[] = [
  { cx: 80, cy: 52, rx: 14, ry: 10, threshold: 0.0 },
  { cx: 64, cy: 58, rx: 12, ry: 9, threshold: 0.08 },
  { cx: 96, cy: 58, rx: 12, ry: 9, threshold: 0.16 },
  { cx: 72, cy: 40, rx: 12, ry: 9, threshold: 0.28 },
  { cx: 89, cy: 40, rx: 12, ry: 9, threshold: 0.4 },
  { cx: 56, cy: 65, rx: 9, ry: 7, threshold: 0.52 },
  { cx: 104, cy: 65, rx: 9, ry: 7, threshold: 0.64 },
  { cx: 80, cy: 31, rx: 13, ry: 9, threshold: 0.78 }
]

function drawGrassGround(ctx: CanvasRenderingContext2D): void {
  const rows: Array<[number, number, number, string]> = [
    [108, 18, 142, '#86efac'],
    [109, 12, 148, '#86efac'],
    [110, 8, 152, '#4ade80'],
    [111, 6, 154, '#4ade80'],
    [112, 5, 155, '#4ade80'],
    [113, 5, 155, '#22c55e'],
    [114, 6, 154, '#22c55e'],
    [115, 8, 152, '#16a34a'],
    [116, 12, 148, '#16a34a'],
    [117, 18, 142, '#15803d'],
    [118, 28, 132, '#15803d']
  ]
  for (const [y, x1, x2, color] of rows) {
    ctx.fillStyle = color
    ctx.fillRect(x1, y, x2 - x1, 1)
  }
  ctx.fillStyle = 'rgba(26, 28, 44, 0.35)'
  ctx.fillRect(28, 119, 104, 1)

  // Tiny spring wildflowers dotted along the grass
  const flowers: Array<[number, number, string]> = [
    [20, 113, '#fef08a'],
    [49, 114, '#fbcfe8'],
    [114, 112, '#fef08a'],
    [136, 114, '#f472b6']
  ]
  for (const [fx, fy, col] of flowers) {
    ctx.fillStyle = col
    ctx.fillRect(fx, fy, 2, 1)
    ctx.fillRect(fx + 1, fy - 1, 1, 1)
  }
}

function drawBlossomOval(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  bloomLevel: number
): void {
  // Before full bloom, mix fresh spring leaf greens with pink cherry buds
  const deepCol = bloomLevel < 0.25 ? '#15803d' : '#db2777'
  const midCol = bloomLevel < 0.25 ? '#22c55e' : '#f472b6'
  const lightCol = bloomLevel < 0.25 ? '#86efac' : '#fbcfe8'
  const hiCol = bloomLevel < 0.25 ? '#fbcfe8' : '#fdf2f8'

  for (let dy = -ry; dy <= ry; dy++) {
    for (let dx = -rx; dx <= rx; dx++) {
      const dist = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)
      if (dist > 1.0) continue
      const x = cx + dx
      const y = cy + dy
      if (dist > 0.82) {
        ctx.fillStyle = deepCol
      } else if (dy < -ry * 0.25 && dx < rx * 0.3) {
        ctx.fillStyle = hiCol
      } else if (dy < ry * 0.2) {
        ctx.fillStyle = lightCol
      } else {
        ctx.fillStyle = midCol
      }
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

function drawSakuraTree(ctx: CanvasRenderingContext2D, progress: number, elapsedMs: number): void {
  const cx = 80
  // Curved warm wooden trunk + branches
  ctx.fillStyle = '#451a03'
  ctx.fillRect(cx - 5, 70, 10, 42)
  ctx.fillStyle = '#78350f'
  ctx.fillRect(cx - 4, 70, 8, 41)
  ctx.fillStyle = '#92400e'
  ctx.fillRect(cx - 2, 71, 3, 39)

  // Left & right branches
  ctx.fillStyle = '#78350f'
  ctx.fillRect(cx - 18, 63, 14, 3)
  ctx.fillRect(cx + 4, 63, 14, 3)
  ctx.fillRect(cx - 12, 50, 9, 3)
  ctx.fillRect(cx + 3, 50, 9, 3)

  // Base green spring canopy always present
  drawBlossomOval(ctx, 80, 56, 22, 14, progress)

  // Progressive cherry blossom clusters bloom from 09:00 -> 18:00
  for (const cl of BLOSSOM_CLUSTERS) {
    if (progress >= cl.threshold) {
      drawBlossomOval(ctx, cl.cx, cl.cy, cl.rx, cl.ry, Math.min(1, progress + 0.35))
    }
  }

  // Shimmering sakura sparkle pixels when near full bloom
  if (progress >= 0.75) {
    const tick = Math.floor(elapsedMs / 380) % 3
    ctx.fillStyle = '#ffffff'
    if (tick === 0) ctx.fillRect(72, 34, 2, 1)
    if (tick === 1) ctx.fillRect(92, 46, 2, 1)
    if (tick === 2) ctx.fillRect(62, 55, 2, 1)
  }
}

function drawLanterns(
  ctx: CanvasRenderingContext2D,
  snapshot: SceneSnapshot,
  elapsedMs: number
): void {
  if (snapshot.lightMode === 'off') return
  const t = elapsedMs / 1000

  for (let i = 0; i < LANTERNS.length; i++) {
    const bulb = LANTERNS[i]
    const lit = Math.sin(t * 2.1 + bulb.phase) > -0.3

    if (lit) {
      const haloSize = snapshot.ambientLightBrightness > 0.7 ? 4 : 3
      const offset = Math.floor((haloSize - 2) / 2)
      ctx.fillStyle = bulb.glowColor
      ctx.fillRect(bulb.x - offset, bulb.y - offset, haloSize, haloSize)
      ctx.fillStyle = bulb.color
      ctx.fillRect(bulb.x, bulb.y, 2, 3)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(bulb.x, bulb.y + 1, 1, 1)
    } else {
      ctx.fillStyle = '#9d174d'
      ctx.fillRect(bulb.x, bulb.y, 2, 2)
    }
  }
}

function drawGardenLantern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  glow: number,
  elapsedMs: number,
  seed: number
): void {
  const flicker = Math.floor((elapsedMs + seed * 170) / 180) % 2 === 0
  ctx.fillStyle = `rgba(253, 224, 71, ${(0.1 + glow * 0.2).toFixed(2)})`
  ctx.fillRect(x - 3, y - 9, 10, 9)
  ctx.fillStyle = '#334155'
  ctx.fillRect(x, y - 8, 4, 8)
  ctx.fillStyle = flicker ? '#fef08a' : '#fde047'
  ctx.fillRect(x + 1, y - 6, 2, 3)
  ctx.fillStyle = '#1e293b'
  ctx.fillRect(x - 1, y - 9, 6, 1)
}

function drawPicnicProps(
  ctx: CanvasRenderingContext2D,
  progress: number,
  hoverProps: boolean,
  elapsedMs: number
): void {
  const bounce = hoverProps ? Math.round(Math.abs(Math.sin(elapsedMs / 160)) * -2) : 0
  // Picnic blanket appears first with teapot
  if (progress >= 0.15) {
    ctx.fillStyle = '#fca5a5'
    ctx.fillRect(57, 111, 44, 4)
    ctx.fillStyle = '#ffffff'
    for (let x = 59; x < 99; x += 4) {
      ctx.fillRect(x, 112, 2, 2)
    }
    drawSprite(ctx, PROP_TEAPOT, SPRING_PALETTE, 58, 107 + bounce)
  }
  if (progress >= 0.42) {
    drawSprite(ctx, PROP_BENTO, SPRING_PALETTE, 70, 106 + (hoverProps ? bounce : 0))
  }
  if (progress >= 0.68) {
    drawSprite(ctx, PROP_BASKET, SPRING_PALETTE, 86, 105 + bounce)
  }
  if (progress >= 0.9) {
    drawSprite(ctx, PROP_TULIP, SPRING_PALETTE, 99, 105 + (hoverProps ? bounce : 0))
  }
}

function drawSpringBirds(ctx: CanvasRenderingContext2D, snapshot: SceneSnapshot, elapsedMs: number): void {
  if (!snapshot.elvesWorking) return
  const t = elapsedMs / 1000
  const flap = Math.floor(elapsedMs / 180) % 2 === 0

  const b1x = Math.round(54 + Math.sin(t * 1.4) * 14)
  const b1y = Math.round(44 + Math.cos(t * 2.1) * 6)
  drawSprite(ctx, flap ? BIRD_A : BIRD_B, SPRING_PALETTE, b1x, b1y, Math.cos(t * 1.4) > 0)

  const b2x = Math.round(98 + Math.cos(t * 1.1) * 10)
  const b2y = Math.round(52 + Math.sin(t * 1.9) * 5)
  drawSprite(ctx, flap ? BIRD_B : BIRD_A, SPRING_PALETTE, b2x, b2y, Math.sin(t * 1.1) < 0)
}

function drawCheeseCat(ctx: CanvasRenderingContext2D, snapshot: SceneSnapshot, elapsedMs: number): void {
  if (!snapshot.santaPresent) return
  const p = snapshot.santaVisitProgress
  const stopX = 36
  let x = stopX
  let waving = true

  if (p < 0.12) {
    x = Math.round(-16 + (stopX + 16) * (p / 0.12))
    waving = false
  } else if (p > 0.88) {
    x = Math.round(stopX + (176 - stopX) * ((p - 0.88) / 0.12))
    waving = false
  }

  const stepBob = Math.floor(elapsedMs / 240) % 2 === 0 ? 0 : -1
  const sprite = waving && Math.floor(elapsedMs / 320) % 2 === 0 ? CAT_WAVE : CAT_WALK
  drawSprite(ctx, sprite, SPRING_PALETTE, x, 97 + (waving ? 0 : stepBob))

  if (waving) {
    const sp = Math.floor(elapsedMs / 260) % 3
    ctx.fillStyle = '#f472b6'
    ctx.fillRect(x + 12, 93 - sp, 2, 2)
    ctx.fillStyle = '#fbcfe8'
    ctx.fillRect(x + 3, 95 - ((sp + 1) % 3), 1, 1)
  }
}

function drawPetals(
  ctx: CanvasRenderingContext2D,
  particles: WeatherParticle[],
  intensity: number,
  weatherAlpha: number,
  elapsedMs: number
): void {
  if (weatherAlpha <= 0.02) return
  const activeCount = Math.max(10, Math.round(particles.length * Math.max(0.55, intensity)))
  const t = elapsedMs / 1000
  const a1 = (0.9 * weatherAlpha).toFixed(2)
  const a2 = (0.85 * weatherAlpha).toFixed(2)

  for (let i = 0; i < activeCount; i++) {
    const f = particles[i]
    const y = (f.y + elapsedMs * 0.014 * f.speed) % (PIXEL_HEIGHT - 4)
    // Gentle spring breeze drifting petals diagonally
    const x = (f.x + elapsedMs * 0.008 + Math.sin(t * 1.4 + f.phase) * 7) % PIXEL_WIDTH
    ctx.fillStyle = i % 2 === 0 ? `rgba(251, 207, 232, ${a1})` : `rgba(244, 114, 182, ${a2})`
    ctx.fillRect(Math.round(x), Math.round(y), f.size, 1)
    if (f.size === 2) {
      ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1)
    }
  }
}

export const springTheme: ThemePack = {
  id: 'spring',
  name: '봄 · 벚꽃나무',
  icon: '🌸',
  labels: {
    rareVisitorBubble: '🐱 야옹~ 치즈 고양이가 놀러왔어요!',
    propsHint: '🧺 개화 진행에 따라 피크닉 소품이 완성돼요!',
    leftCompanionHint: '🐰 토끼가 깡총깡총!',
    rightCompanionHint: '🐿️ 다람쥐가 벚꽃 구경 중!',
    treeWorkingHint: (pct, rangeLabel) => `🌸 개화 ${pct}% (${rangeLabel}) · 클릭해서 시간 설정`,
    treeDoneHint: (endLabel) => `🌸 벚꽃 만개! (${endLabel}) · 클릭해서 시간 설정`,
    treeBeforeWorkHint: (startTime) => `🌸 ${startTime} 시작 예정 · 클릭해서 시간 설정`,
    preset11Label: '11:00 🐱',
    preset17Label: '17:00 🐱',
    preset22Label: '22:00 🏮'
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
    drawGrassGround(ctx)
    if (snapshot.lightMode === 'urgent-blink' || celebrating) {
      drawScheduleFireworks(ctx, elapsedMs)
    }

    drawNoticeBoard(
      ctx,
      hoverZone === 'board',
      elapsedMs,
      'spring',
      todoPendingCount,
      todoTotalCount
    )

    // Left Bunny (dances & wiggles joyfully during completion celebration!)
    const bunnyWiggleX = celebrating ? Math.round(Math.sin(elapsedMs / 130) * 1.6) : 0
    const bunnyHop = celebrating
      ? Math.floor(elapsedMs / 160) % 2 === 0
      : Math.floor(elapsedMs / 750) % 4 === 0
    drawSprite(
      ctx,
      bunnyHop ? BUNNY_HOP : BUNNY_IDLE,
      SPRING_PALETTE,
      8 + bunnyWiggleX,
      bunnyHop ? (celebrating ? 95 : 97) : 98
    )

    // Shared Mailbox with pastel blossom cap + sky-blue blinking envelope
    drawSharedMailbox(ctx, unreadLetterCount, hoverZone === 'mailbox', elapsedMs, 'blossom')

    // Centerpiece Cherry Blossom Tree + hanging paper lanterns
    drawSakuraTree(ctx, snapshot.decorationProgress, elapsedMs)
    drawLanterns(ctx, snapshot, elapsedMs)

    // Progressive picnic props beneath the tree
    drawPicnicProps(ctx, snapshot.decorationProgress, hoverZone === 'props' || celebrating, elapsedMs)

    // Cozy garden lanterns flanking the picnic
    drawGardenLantern(ctx, 44, 113, snapshot.candleGlow, elapsedMs, 1)
    drawGardenLantern(ctx, 110, 113, snapshot.candleGlow, elapsedMs, 2)

    // Daytime songbirds fluttering around the blooming branches
    drawSpringBirds(ctx, snapshot, elapsedMs)

    // Vintage streetlamp clock (opens schedule alerts)
    drawStreetlampClock(ctx, snapshot, hoverZone === 'clock', elapsedMs, 'spring')

    // Right Squirrel (hops & wiggles excitedly on completion celebration, Cheese Cat visit, or schedule alert!)
    const excited = snapshot.santaPresent || snapshot.lightMode === 'urgent-blink' || celebrating
    const sqWiggleX = celebrating ? Math.round(Math.cos(elapsedMs / 130) * 1.6) : 0
    const sqHop = excited && Math.floor(elapsedMs / (celebrating ? 150 : 240)) % 2 === 0
    drawSprite(
      ctx,
      sqHop ? SQUIRREL_HOP : SQUIRREL_IDLE,
      SPRING_PALETTE,
      125 + sqWiggleX,
      sqHop ? (celebrating ? 96 : 98) : 100
    )

    // Rare Cheese Cat visit
    drawCheeseCat(ctx, snapshot, elapsedMs)

    // Random intermittent falling cherry blossom petals
    drawPetals(ctx, particles, snapshot.snowIntensity, weatherAlpha, elapsedMs)
  },
  getHoverZone(pixelX: number, pixelY: number, rareVisitorPresent: boolean): HoverZone {
    if (isNoticeBoardHit(pixelX, pixelY)) return 'board'
    if (pixelX >= 24 && pixelX <= 40 && pixelY >= 84 && pixelY <= 116) return 'mailbox'
    if (isStreetlampClockHit(pixelX, pixelY) && !(pixelX <= 141 && pixelY >= 94)) return 'clock'
    if (rareVisitorPresent && pixelX >= 32 && pixelX <= 56 && pixelY >= 92 && pixelY <= 116) {
      return 'rareVisitor'
    }
    if (pixelX >= 55 && pixelX <= 106 && pixelY >= 102 && pixelY <= 116) return 'props'
    if (pixelX >= 122 && pixelX <= 143 && pixelY >= 94 && pixelY <= 116) return 'rightCompanion'
    if (pixelX >= 6 && pixelX <= 23 && pixelY >= 95 && pixelY <= 116) return 'leftCompanion'
    if (pixelX >= 50 && pixelX <= 110 && pixelY >= 20 && pixelY <= 104) return 'tree'
    return 'none'
  }
}
