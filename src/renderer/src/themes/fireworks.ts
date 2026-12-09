import { PIXEL_HEIGHT, PIXEL_WIDTH } from './types'

interface FireworkSpec {
  cx: number
  cy: number
  offsetMs: number
  primary: string
  secondary: string
  spark: string
}

const FIREWORKS: readonly FireworkSpec[] = [
  {
    cx: 38,
    cy: 26,
    offsetMs: 0,
    primary: '#fde047',
    secondary: '#fb7185',
    spark: '#fef9c3'
  },
  {
    cx: 122,
    cy: 24,
    offsetMs: 600,
    primary: '#38bdf8',
    secondary: '#4ade80',
    spark: '#e0f2fe'
  },
  {
    cx: 80,
    cy: 16,
    offsetMs: 1200,
    primary: '#f472b6',
    secondary: '#fde047',
    spark: '#ffffff'
  }
]

const CYCLE_MS = 1800
const RAY_COUNT = 12

/**
 * Draw crisp retro pixel-art fireworks above/around the tree when a schedule is imminent.
 */
export function drawScheduleFireworks(
  ctx: CanvasRenderingContext2D,
  elapsedMs: number
): void {
  for (let i = 0; i < FIREWORKS.length; i++) {
    const fw = FIREWORKS[i]
    const localMs = (elapsedMs + fw.offsetMs) % CYCLE_MS
    const p = localMs / CYCLE_MS

    // 1. Rising rocket trail (0.00 -> 0.26)
    if (p < 0.26) {
      const climb = p / 0.26
      const ry = Math.round(fw.cy + 26 * (1 - climb))
      const rx = fw.cx
      if (ry >= 0 && ry < PIXEL_HEIGHT) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(rx, ry, 2, 2)
        ctx.fillStyle = fw.primary
        ctx.fillRect(rx, ry + 2, 1, 2)
        ctx.fillStyle = 'rgba(253, 224, 71, 0.55)'
        ctx.fillRect(rx, ry + 4, 1, 2)
      }
      continue
    }

    // 2. Starburst explosion & gently drooping pixel sparks (0.26 -> 0.92)
    if (p < 0.92) {
      const burst = (p - 0.26) / 0.66 // 0..1
      const eased = 1 - Math.pow(1 - burst, 2.2)
      const radius = 1 + eased * 13
      const gravity = burst * burst * 5
      const blink = Math.floor(elapsedMs / 90) % 2 === 0

      // Initial bright flash core
      if (burst < 0.2) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
        ctx.fillRect(fw.cx - 2, fw.cy - 2, 5, 5)
        ctx.fillStyle = fw.primary
        ctx.fillRect(fw.cx - 1, fw.cy - 1, 3, 3)
      }

      for (let r = 0; r < RAY_COUNT; r++) {
        const angle = (r / RAY_COUNT) * Math.PI * 2 + i * 0.25
        const dist = r % 2 === 0 ? radius : radius * 0.68
        const px = Math.round(fw.cx + Math.cos(angle) * dist)
        const py = Math.round(fw.cy + Math.sin(angle) * dist + gravity)

        if (px < 1 || px >= PIXEL_WIDTH - 2 || py < 1 || py >= PIXEL_HEIGHT - 2) continue

        // Fade out cleanly near end of burst by twinkling off alternating rays
        if (burst > 0.72 && (r + (blink ? 1 : 0)) % 2 === 0) continue

        const isOuter = r % 2 === 0
        ctx.fillStyle = isOuter ? fw.primary : fw.secondary
        ctx.fillRect(px, py, isOuter && burst < 0.5 ? 2 : 1, isOuter && burst < 0.5 ? 2 : 1)

        // Subtle inner spark trail pixel
        if (burst > 0.15 && burst < 0.7) {
          const tx = Math.round(fw.cx + Math.cos(angle) * (dist * 0.62))
          const ty = Math.round(fw.cy + Math.sin(angle) * (dist * 0.62) + gravity * 0.5)
          ctx.fillStyle = fw.spark
          ctx.fillRect(tx, ty, 1, 1)
        }
      }
    }
  }
}
