import {
  drawSprite,
  ENVELOPE_SPRITE,
  MAILBOX_IDLE,
  MAILBOX_UNREAD,
  PALETTE,
  type SpriteGrid
} from '../pixelArt/sprites'

const MAILBOX_SPRING_IDLE: SpriteGrid = [
  '.............',
  '.............',
  '...ppppp.....',
  '..phhhhhp....',
  '.krrrrrrrrk..',
  '.krhrrrrrrk..',
  '.krkrrrrrrk..',
  '.krrrrrrrRk..',
  '.kRRrRRRRkk..',
  '.kkkkkkkkk...',
  '....kbbk.....',
  '....kbbk.....',
  '....kbbk.....',
  '....kBBk.....',
  '....kBBk.....',
  '...kkBBkk....'
]

const MAILBOX_SPRING_UNREAD: SpriteGrid = [
  '.........yyy.',
  '.........yry.',
  '...ppppp..y..',
  '..phhhhhpy...',
  '.krrrrrrrrky.',
  '.krhrrrrrrky.',
  '.krkrrrrrrk..',
  '.krrrrrrrRk..',
  '.kRRrRRRRkk..',
  '.kkkkkkkkk...',
  '....kbbk.....',
  '....kbbk.....',
  '....kbbk.....',
  '....kBBk.....',
  '....kBBk.....',
  '...kkBBkk....'
]

export function drawSharedMailbox(
  ctx: CanvasRenderingContext2D,
  unreadCount: number,
  hovered: boolean,
  elapsedMs: number,
  roofStyle: 'snow' | 'blossom'
): void {
  const mx = 26
  const my = 97
  const hasUnread = unreadCount > 0
  const blinkOn = Math.floor(elapsedMs / 360) % 2 === 0

  const idleGrid = roofStyle === 'snow' ? MAILBOX_IDLE : MAILBOX_SPRING_IDLE
  const unreadGrid = roofStyle === 'snow' ? MAILBOX_UNREAD : MAILBOX_SPRING_UNREAD
  drawSprite(ctx, hasUnread ? unreadGrid : idleGrid, PALETTE, mx, my)

  // Blinking sky-blue beacon on mailbox & floating sky-blue bordered envelope when unread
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

    if (blinkOn) {
      ctx.fillStyle = '#7dd3fc'
      ctx.fillRect(mx - 1, bobY + 1, 1, 1)
      ctx.fillRect(mx + 11, bobY + 4, 1, 1)
    }
  } else if (hovered) {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.35)'
    ctx.fillRect(mx + 1, my + 4, 9, 5)
  }
}
