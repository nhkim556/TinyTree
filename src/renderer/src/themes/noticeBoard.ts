export type NoticeBoardStyle = 'winter' | 'spring'

export function isNoticeBoardHit(pixelX: number, pixelY: number): boolean {
  return pixelX >= 4 && pixelX <= 27 && pixelY >= 54 && pixelY <= 83
}

/**
 * Cozy pixel-art wooden village notice board perched on the left side of the scene.
 * Clicking it opens the dedicated Today's Todo popover.
 */
export function drawNoticeBoard(
  ctx: CanvasRenderingContext2D,
  hovered: boolean,
  elapsedMs: number,
  style: NoticeBoardStyle,
  todoPendingCount: number,
  todoTotalCount: number
): void {
  const bx = 5
  const by = 58
  const bw = 21
  const bh = 20

  // Soft warm hover highlight behind the board
  if (hovered) {
    ctx.fillStyle = 'rgba(253, 224, 71, 0.24)'
    ctx.fillRect(bx - 2, by - 4, bw + 4, bh + 7)
  }

  // Twin wooden support posts extending down behind the left companion
  ctx.fillStyle = '#451a03'
  ctx.fillRect(bx + 3, by + bh, 2, 19)
  ctx.fillRect(bx + bw - 5, by + bh, 2, 19)
  ctx.fillStyle = '#78350f'
  ctx.fillRect(bx + 3, by + bh, 1, 18)
  ctx.fillRect(bx + bw - 5, by + bh, 1, 18)

  // Outer dark oak frame
  ctx.fillStyle = hovered ? '#fde047' : '#451a03'
  ctx.fillRect(bx, by, bw, bh)

  // Inner wood trim
  ctx.fillStyle = '#92400e'
  ctx.fillRect(bx + 1, by + 1, bw - 2, bh - 2)

  // Warm corkboard surface
  ctx.fillStyle = '#d9a066'
  ctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4)
  // Subtle cork texture speckles
  ctx.fillStyle = '#c0844c'
  ctx.fillRect(bx + 3, by + 3, 1, 1)
  ctx.fillRect(bx + 16, by + 4, 1, 1)
  ctx.fillRect(bx + 10, by + 14, 1, 1)
  ctx.fillRect(bx + 4, by + 15, 1, 1)

  // Pitched wooden roof awning on top (y = 55..58)
  ctx.fillStyle = '#451a03'
  ctx.fillRect(bx - 1, by - 1, bw + 2, 2)
  ctx.fillRect(bx + 1, by - 2, bw - 2, 1)
  ctx.fillRect(bx + 3, by - 3, bw - 6, 1)

  if (style === 'winter') {
    // Cozy snow cap on the notice board roof
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(bx + 3, by - 3, bw - 6, 1)
    ctx.fillRect(bx + 1, by - 2, bw - 2, 1)
    ctx.fillStyle = '#e0f2fe'
    ctx.fillRect(bx, by - 1, 4, 1)
    ctx.fillRect(bx + bw - 4, by - 1, 4, 1)
  } else {
    // Spring sakura petals resting on the notice board roof
    ctx.fillStyle = '#fbcfe8'
    ctx.fillRect(bx + 3, by - 3, 5, 1)
    ctx.fillRect(bx + 12, by - 2, 4, 1)
    ctx.fillStyle = '#f472b6'
    ctx.fillRect(bx + 5, by - 2, 2, 1)
    ctx.fillRect(bx + 15, by - 1, 2, 1)
  }

  // Board content reflects live Todo state!
  if (todoTotalCount > 0 && todoPendingCount === 0) {
    // All todos done -> celebratory green check note in the center
    const pulse = Math.sin(elapsedMs / 450) > 0
    ctx.fillStyle = '#f0fdf4'
    ctx.fillRect(bx + 6, by + 5, 9, 10)
    ctx.fillStyle = '#22c55e'
    ctx.fillRect(bx + 10, by + 4, 1, 1) // green pushpin
    ctx.fillStyle = pulse ? '#16a34a' : '#22c55e'
    ctx.fillRect(bx + 8, by + 10, 1, 2)
    ctx.fillRect(bx + 9, by + 11, 1, 2)
    ctx.fillRect(bx + 10, by + 10, 1, 2)
    ctx.fillRect(bx + 11, by + 9, 1, 2)
    ctx.fillRect(bx + 12, by + 8, 1, 2)
  } else if (todoPendingCount > 0) {
    // Show up to 3 pinned pastel sticky notes for active pending todos
    const noteCount = Math.min(3, todoPendingCount)
    const notes: ReadonlyArray<{ x: number; y: number; bg: string; pin: string }> = [
      { x: bx + 3, y: by + 4, bg: '#fef08a', pin: '#ef4444' },
      { x: bx + 11, y: by + 4, bg: '#bae6fd', pin: '#f59e0b' },
      { x: bx + 7, y: by + 10, bg: '#fecdd3', pin: '#22c55e' }
    ]
    for (let i = 0; i < noteCount; i++) {
      const n = notes[i]
      // Note paper
      ctx.fillStyle = n.bg
      ctx.fillRect(n.x, n.y, 7, 6)
      // Shadow edge
      ctx.fillStyle = 'rgba(15, 23, 42, 0.2)'
      ctx.fillRect(n.x + 1, n.y + 6, 6, 1)
      // Tiny scribbled pixel text lines
      ctx.fillStyle = '#475569'
      ctx.fillRect(n.x + 1, n.y + 2, 5, 1)
      ctx.fillRect(n.x + 1, n.y + 4, 3, 1)
      // Colored pushpin on top
      ctx.fillStyle = n.pin
      ctx.fillRect(n.x + 3, n.y - 1, 1, 2)
    }
  } else {
    // Empty corkboard with a single neat blank memo card waiting for todos
    ctx.fillStyle = '#fef9c3'
    ctx.fillRect(bx + 6, by + 5, 9, 9)
    ctx.fillStyle = '#ef4444'
    ctx.fillRect(bx + 10, by + 4, 1, 2) // red pushpin
    ctx.fillStyle = '#94a3b8'
    ctx.fillRect(bx + 8, by + 8, 5, 1)
    ctx.fillRect(bx + 8, by + 10, 4, 1)
    ctx.fillRect(bx + 8, by + 12, 3, 1)
  }
}
