import type { SceneSnapshot } from '@shared/types'

export type StreetlampStyle = 'winter' | 'spring'

export const CLOCK_CENTER_X = 146
export const CLOCK_CENTER_Y = 67

export function isStreetlampClockHit(pixelX: number, pixelY: number): boolean {
  // Upper lantern + round clock face + post above Rudolph
  if (pixelX >= 137 && pixelX <= 155 && pixelY >= 50 && pixelY <= 86) return true
  // Slender lower pole and base beside Rudolph
  if (pixelX >= 142 && pixelX <= 151 && pixelY >= 86 && pixelY <= 116) return true
  return false
}

function drawPixelLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string
): void {
  ctx.fillStyle = color
  const dx = Math.abs(x1 - x0)
  const dy = Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  let err = dx - dy
  let cx = x0
  let cy = y0

  for (let steps = 0; steps < 12; steps++) {
    ctx.fillRect(cx, cy, 1, 1)
    if (cx === x1 && cy === y1) break
    const e2 = err * 2
    if (e2 > -dy) {
      err -= dy
      cx += sx
    }
    if (e2 < dx) {
      err += dx
      cy += sy
    }
  }
}

/**
 * Vintage pixel-art streetlamp with a live analog clock face.
 * Clicking it opens the schedule alert popover.
 */
export function drawStreetlampClock(
  ctx: CanvasRenderingContext2D,
  snapshot: SceneSnapshot,
  hovered: boolean,
  elapsedMs: number,
  style: StreetlampStyle
): void {
  const cx = CLOCK_CENTER_X
  const cy = CLOCK_CENTER_Y
  const isAlert = snapshot.lightMode === 'urgent-blink'
  const glowPulse = 0.85 + Math.sin(elapsedMs / (isAlert ? 180 : 650)) * 0.15
  const glowStrength = Math.max(0.35, snapshot.candleGlow) * glowPulse

  // Soft warm streetlamp halo around the top lantern
  const haloAlpha = (hovered ? 0.34 : 0.22 * glowStrength).toFixed(2)
  ctx.fillStyle = isAlert
    ? `rgba(253, 224, 71, ${(0.35 * glowPulse).toFixed(2)})`
    : `rgba(254, 240, 138, ${haloAlpha})`
  ctx.fillRect(cx - 7, 51, 15, 13)
  ctx.fillStyle = `rgba(254, 249, 195, ${(hovered ? 0.22 : 0.12 * glowStrength).toFixed(2)})`
  ctx.fillRect(cx - 9, 53, 19, 9)

  // Wrought-iron post & ornate stepped pedestal sitting on the ground (y = 75..115)
  ctx.fillStyle = '#1e293b'
  ctx.fillRect(cx - 1, 74, 3, 39)
  ctx.fillStyle = '#334155'
  ctx.fillRect(cx - 1, 74, 1, 39)

  // Gold decorative collar rings on the pole
  ctx.fillStyle = hovered ? '#fde047' : '#d97706'
  ctx.fillRect(cx - 2, 75, 5, 1)
  ctx.fillRect(cx - 2, 86, 5, 1)

  // Pedestal base
  ctx.fillStyle = '#1e293b'
  ctx.fillRect(cx - 3, 112, 7, 2)
  ctx.fillRect(cx - 4, 114, 9, 2)
  ctx.fillStyle = '#475569'
  ctx.fillRect(cx - 3, 112, 3, 1)

  // Vintage top lantern finial + roof hood (y = 50..60)
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(cx, 50, 1, 2) // finial tip
  ctx.fillRect(cx - 2, 52, 5, 1)
  ctx.fillRect(cx - 4, 53, 9, 2)
  ctx.fillRect(cx - 5, 55, 11, 1)

  // Seasonal cap on the lantern roof
  if (style === 'winter') {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(cx - 3, 52, 7, 1)
    ctx.fillRect(cx - 4, 53, 3, 1)
    ctx.fillStyle = '#dbeafe'
    ctx.fillRect(cx + 1, 53, 3, 1)
  } else {
    ctx.fillStyle = '#fbcfe8'
    ctx.fillRect(cx - 3, 52, 2, 1)
    ctx.fillRect(cx + 2, 53, 2, 1)
  }

  // Glowing lantern glass chamber (y = 56..60)
  ctx.fillStyle = '#1e293b'
  ctx.fillRect(cx - 4, 56, 9, 4)
  ctx.fillStyle = isAlert ? '#fef08a' : hovered ? '#fef9c3' : '#fde047'
  ctx.fillRect(cx - 3, 56, 7, 4)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(cx - 1, 57, 3, 2)
  // Lantern vertical muntin bars
  ctx.fillStyle = '#334155'
  ctx.fillRect(cx - 2, 56, 1, 4)
  ctx.fillRect(cx + 2, 56, 1, 4)
  // Lantern sill connecting down to clock housing
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(cx - 4, 60, 9, 1)

  // Round gold-rimmed pixel clock housing (cx = 146, cy = 67, diameter 13px)
  const rimOuter = hovered ? '#fef08a' : '#ca8a04'
  const rimInner = '#1e293b'
  const dialBg = hovered ? '#fffbeb' : '#fef3c7'

  // Outer brass bezel (rounded octagon)
  ctx.fillStyle = rimOuter
  ctx.fillRect(cx - 3, cy - 6, 7, 13)
  ctx.fillRect(cx - 5, cy - 5, 11, 11)
  ctx.fillRect(cx - 6, cy - 3, 13, 7)

  // Dark inner bevel
  ctx.fillStyle = rimInner
  ctx.fillRect(cx - 3, cy - 5, 7, 11)
  ctx.fillRect(cx - 5, cy - 3, 11, 7)
  ctx.fillRect(cx - 4, cy - 4, 9, 9)

  // Warm cream clock dial
  ctx.fillStyle = dialBg
  ctx.fillRect(cx - 2, cy - 4, 5, 9)
  ctx.fillRect(cx - 4, cy - 2, 9, 5)
  ctx.fillRect(cx - 3, cy - 3, 7, 7)

  // 12 / 3 / 6 / 9 tick marks
  ctx.fillStyle = '#92400e'
  ctx.fillRect(cx, cy - 4, 1, 1)
  ctx.fillRect(cx + 4, cy, 1, 1)
  ctx.fillRect(cx, cy + 4, 1, 1)
  ctx.fillRect(cx - 4, cy, 1, 1)

  // Live analog hands computed from snapshot.nowIso
  const now = new Date(snapshot.nowIso)
  const hours = (now.getHours() % 12) + now.getMinutes() / 60
  const minutes = now.getMinutes()

  const minAngle = (minutes / 60) * Math.PI * 2 - Math.PI / 2
  const hourAngle = (hours / 12) * Math.PI * 2 - Math.PI / 2

  const minX = Math.round(cx + Math.cos(minAngle) * 3.4)
  const minY = Math.round(cy + Math.sin(minAngle) * 3.4)
  const hourX = Math.round(cx + Math.cos(hourAngle) * 2.2)
  const hourY = Math.round(cy + Math.sin(hourAngle) * 2.2)

  // Minute hand (slate) + Hour hand (deep crimson/navy) + center pin
  drawPixelLine(ctx, cx, cy, minX, minY, '#334155')
  drawPixelLine(ctx, cx, cy, hourX, hourY, '#b91c1c')
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(cx, cy, 1, 1)
}
