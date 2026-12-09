export type SpriteGrid = readonly string[]
export type Palette = Readonly<Record<string, string>>

/**
 * Draw a pixel-art character grid onto a Canvas 2D context at integer coordinates.
 * '.' or ' ' represents a transparent pixel.
 */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  grid: SpriteGrid,
  palette: Palette,
  x: number,
  y: number,
  flipX = false
): void {
  const ox = Math.round(x)
  const oy = Math.round(y)
  for (let row = 0; row < grid.length; row++) {
    const line = grid[row]
    const width = line.length
    for (let col = 0; col < width; col++) {
      const ch = line[col]
      if (ch === '.' || ch === ' ') continue
      const color = palette[ch]
      if (!color) continue
      const px = flipX ? ox + (width - 1 - col) : ox + col
      ctx.fillStyle = color
      ctx.fillRect(px, oy + row, 1, 1)
    }
  }
}

export const PALETTE: Palette = {
  // Outlines & Neutrals
  k: '#1a1c2c',
  w: '#f8fafc',
  s: '#dbeafe',
  g: '#94a3b8',
  d: '#475569',
  // Warm Skin & Blush
  f: '#ffccb3',
  p: '#f472b6',
  // Reds & Crimsons
  r: '#ef4444',
  R: '#b91c1c',
  h: '#fca5a5',
  // Greens
  e: '#22c55e',
  E: '#15803d',
  t: '#166534',
  T: '#14532d',
  // Golds & Yellows
  y: '#fde047',
  Y: '#eab308',
  o: '#fb923c',
  O: '#ea580c',
  // Browns & Wood
  b: '#92400e',
  B: '#78350f',
  c: '#b45309',
  a: '#d97706',
  // Blues & Teals & Plums
  u: '#38bdf8',
  U: '#0284c7',
  m: '#a855f7',
  M: '#7e22ce',
  q: '#14b8a6',
  Q: '#0f766e'
}

// 13x12 Golden Tree Topper Star (2 brightness frames)
export const STAR_SPRITE_A: SpriteGrid = [
  '......y......',
  '......y......',
  '.....yYy.....',
  '....yYwYy....',
  '.yyyYwwwYyyy.',
  '..yYYwwwYYy..',
  '...yYwwwYy...',
  '...yYYwYYy...',
  '..yYy...yYy..',
  '.yy.......yy.'
]

export const STAR_SPRITE_B: SpriteGrid = [
  '......w......',
  '.....ywy.....',
  '.....ywy.....',
  '....ywwwy....',
  'yyyywwwwwyyyy',
  '..yywwwwwyy..',
  '...ywwwwwy...',
  '...yYwwwYy...',
  '..yYy...yYy..',
  '.y.........y.'
]

// 14x22 Cozy Snowman (2 frames: idle & waving arm)
export const SNOWMAN_IDLE: SpriteGrid = [
  '....kkkkkk....',
  '....kddddk....',
  '....krrrrk....',
  '..kkkkkkkkkk..',
  '....kwwwwk....',
  '...kwwkwwkk...',
  '...kwwwoook...',
  '...kswwwwsk...',
  '...krrrrrrk...',
  '..krrwwwwrrk..',
  '.b.kwwkwwwk.b.',
  'b.kwwwwwwwwk.b',
  '..kwwwkwwwwk..',
  '..kswwwwwwsk..',
  '..ksswwwwssk..',
  '...kssssssk...',
  '....kkkkkk....'
]

export const SNOWMAN_WAVE: SpriteGrid = [
  '....kkkkkk....',
  '....kddddk....',
  '....krrrrk....',
  '..kkkkkkkkkk..',
  '....kwwwwk....',
  '...kwwkwwkk...',
  '...kwwwoook...',
  '.b.kswwwwsk...',
  '..bkrrrrrrk.b.',
  '..krrwwwwrrk..',
  '...kwwkwwwk...',
  '..kwwwwwwwwk..',
  '..kwwwkwwwwk..',
  '..kswwwwwwsk..',
  '..ksswwwwssk..',
  '...kssssssk...',
  '....kkkkkk....'
]

// 18x20 Cute Pixel Rudolph (facing left, glowing nose drawn dynamically)
export const RUDOLPH_IDLE: SpriteGrid = [
  '..a...a...........',
  '...a.a.a..........',
  '..a.a.a...........',
  '...kkk............',
  '..kccck...........',
  '.kcfccck..........',
  'kNcccck...........',
  '.kkkkcck..........',
  '....krrrk.........',
  '...krrerrkkkkkkkk.',
  '...kerrkccccccccck',
  '....kkkcccccccccck',
  '.....kccccccccbckw',
  '.....kcccccccbcck.',
  '......kcccccccck..',
  '......kcck..kcck..',
  '......kcck..kcck..',
  '......kBBk..kBBk..',
  '......kkkk..kkkk..'
]

export const RUDOLPH_HOP: SpriteGrid = [
  '..a...a...........',
  '...a.a.a..........',
  '..a.a.a...........',
  '...kkk............',
  '..kccck...........',
  '.kcfccck..........',
  'kNcccck...........',
  '.kkkkcck..........',
  '....krrrk.........',
  '...krrerrkkkkkkkk.',
  '...kerrkccccccccck',
  '....kkkcccccccccck',
  '.....kccccccccbckw',
  '.....kcccccccbcck.',
  '.....kcck....kcck.',
  '....kcck......kcck',
  '....kBBk......kBBk',
  '....kkkk......kkkk',
  '..................'
]

// 11x16 Green-tunic Decorator Elf (2 animation frames)
export const ELF_GREEN_A: SpriteGrid = [
  '....rrr....',
  '...rrrrr...',
  '..rwwwwwr..',
  '..kfffffk..',
  '..kfkfkfk..',
  '..kfpffpk..',
  '...krrrk...',
  '..keeeeek..',
  '.kfekykefk.',
  '..keeeeek..',
  '...kEEEk...',
  '...krkrk...',
  '...kBBBk...',
  '..kk...kk..'
]

export const ELF_GREEN_B: SpriteGrid = [
  '.....rrr...',
  '...rrrrr...',
  '..rwwwwwr..',
  '..kfffffk..',
  '..kfkfkfk..',
  '..kfpffpk..',
  '.fk.krrrk..',
  '..keekeeek.',
  '...kekyek..',
  '..keeeeek..',
  '...kEEEk...',
  '..krk.krk..',
  '..kBk.kBk..',
  '..kk...kk..'
]

// 11x14 Red-tunic Helper Elf (2 frames)
export const ELF_RED_A: SpriteGrid = [
  '....eee....',
  '...eeeee...',
  '..ewwwwwe..',
  '..kfffffk..',
  '..kfkfkfk..',
  '..kfpffpk..',
  '...keeek...',
  '..krrrrrk..',
  '.kfrkykrfk.',
  '..krrrrrk..',
  '...kRRRk...',
  '...kekek...',
  '...kBBBk...',
  '..kk...kk..'
]

export const ELF_RED_B: SpriteGrid = [
  '...eee.....',
  '...eeeee...',
  '..ewwwwwe..',
  '..kfffffk..',
  '..kfkfkfk..',
  '..kfpffpk..',
  '...keeek.fk',
  '..krrrrrk..',
  '..krkykrk..',
  '..krrrrrk..',
  '...kRRRk...',
  '..kek.kek..',
  '..kBk.kBk..',
  '..kk...kk..'
]

// 18x22 Santa Claus with gift sack (2 frames: walk & wave!)
export const SANTA_WALK: SpriteGrid = [
  '......rrrrw.......',
  '.....rrrrrrw......',
  '....wwwwwwww......',
  '....kffffffk......',
  '....kfkffkfk......',
  '....kfppfpkk......',
  '...kwwwwwwwwk.....',
  '...kwwwwwwwwk.bbb.',
  '..krrwwwwwwrrkbbBb',
  '.krrrwwwwwwrrrbBBb',
  '.kfrrrrrrrrrrkbBBb',
  '..krrkkYYkkrrkbbb.',
  '..krrrrrrrrrrk....',
  '..kwwwwwwwwwwk....',
  '...krrrrrrrrk.....',
  '...krrr..rrrk.....',
  '...kRRk..kRRk.....',
  '...kkkk..kkkk.....'
]

export const SANTA_WAVE: SpriteGrid = [
  '......rrrrw.......',
  '.....rrrrrrw......',
  '....wwwwwwww...ff.',
  '....kffffffk..krrk',
  '....kfkffkfk..krrk',
  '....kfppfpkk.krrk.',
  '...kwwwwwwwwkrrk..',
  '...kwwwwwwwwkrk...',
  '..krrwwwwwwrrk....',
  '.krrrwwwwwwrrk....',
  '.kfrrrrrrrrrrk....',
  '..krrkkYYkkrrk....',
  '..krrrrrrrrrrk....',
  '..kwwwwwwwwwwk....',
  '...krrrrrrrrk.....',
  '...krrr..rrrk.....',
  '...kRRk..kRRk.....',
  '...kkkk..kkkk.....'
]

// Gift boxes
export const GIFT_RED: SpriteGrid = [
  '...yy.yy...',
  '..yyyyyyy..',
  '.krrryrrrk.',
  '.krrryrrrk.',
  '.kyyyyyyyk.',
  '.krrryrrrk.',
  '.kRRRyRRRk.',
  '.kkkkkkkkk.'
]

export const GIFT_TEAL: SpriteGrid = [
  '..ww.ww..',
  '.wwwwwww.',
  'kqqqwqqqk',
  'kqqqwqqqk',
  'kwwwwwwwk',
  'kqqqwqqqk',
  'kqqqwqqqk',
  'kQQQwQQQk',
  'kkkkkkkkk'
]

export const GIFT_PLUM: SpriteGrid = [
  '..yy.yy..',
  '.kmmymmk.',
  '.kyyyyyk.',
  '.kmmymmk.',
  '.kMMyMMk.',
  '.kkkkkkk.'
]

export const GIFT_SKY: SpriteGrid = [
  '..rr.rr..',
  '.kuuruuk.',
  '.krrrrrk.',
  '.kUUrUUk.',
  '.kkkkkkk.'
]

// 13x18 Snowy Crimson Mailbox (flag down vs flag popped up)
export const MAILBOX_IDLE: SpriteGrid = [
  '.............',
  '.............',
  '...wwwwww....',
  '..wssssssw...',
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

export const MAILBOX_UNREAD: SpriteGrid = [
  '.........yyy.',
  '.........yry.',
  '...wwwwww.y..',
  '..wsssssswy..',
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

// 9x7 Cute Pixel Envelope with sky-blue border floating above mailbox when unread
export const ENVELOPE_SPRITE: SpriteGrid = [
  'uuuuuuuuu',
  'uwwwwwwwu',
  'uwUwwwUwu',
  'uwwUrUwwu',
  'uwUwwwUwu',
  'uwwwwwwwu',
  'uuuuuuuuu'
]

