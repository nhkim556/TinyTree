export interface ScheduleItem {
  id: string
  title: string
  /** ISO-8601 timestamp */
  dueAt: string
  /** Minutes before dueAt when tree lights enter urgent blinking mode */
  alertMinutesBefore: number
  acknowledged?: boolean
}

export type TimeOfDayPhase = 'dawn' | 'morning' | 'afternoon' | 'evening' | 'night'

export type LightMode = 'off' | 'ambient-twinkle' | 'urgent-blink'

export interface SantaWindow {
  hour: number
  minute: number
  durationMinutes: number
}

export interface TinyTreeConfig {
  elfWorkStartHour: number
  elfWorkEndHour: number
  santaWindows: SantaWindow[]
}

export interface SceneSnapshot {
  /** Current time evaluated */
  nowIso: string
  /** Formatted HH:MM clock string */
  clockLabel: string
  phase: TimeOfDayPhase
  /** 0..1 progress of elves decorating the tree from 09:00 to 18:00 */
  decorationProgress: number
  /** True while elves are actively decorating (09:00..18:00) */
  elvesWorking: boolean
  /** True during Santa's rare scheduled visits (11:00 and 17:00) */
  santaPresent: boolean
  /** 0..1 progress within Santa's active visit window (0 when not present) */
  santaVisitProgress: number
  /** Ambient snow intensity 0..1 based on time of day */
  snowIntensity: number
  /** Ambient candle glow intensity 0..1 based on time of day */
  candleGlow: number
  /** Ambient light brightness 0..1 based on time of day */
  ambientLightBrightness: number
  /** Tree light animation mode */
  lightMode: LightMode
  /** Schedules currently triggering the imminent alert */
  imminentSchedules: ScheduleItem[]
}

export type LetterStamp = 'tree' | 'santa' | 'rudolph' | 'snowman' | 'star'

export interface Letter {
  id: string
  fromCode: string
  fromNickname: string
  toCode: string
  body: string
  stamp: LetterStamp
  sentAt: string
  readAt?: string
}

export interface FriendContact {
  code: string
  nickname: string
}

export interface MailboxProfile {
  myCode: string
  nickname: string
  serverUrl: string
  friends: FriendContact[]
}

export interface MailboxState {
  profile: MailboxProfile
  letters: Letter[]
}

export type PostOfficeServerEvent =
  | { type: 'connected'; code: string }
  | { type: 'letter:new'; letter: Letter }
  | { type: 'letter:read'; letterId: string; readAt: string }

export interface TinyTreeBridge {
  setIgnoreMouseEvents: (ignore: boolean) => void
  moveOverlayBy: (dx: number, dy: number) => void
  resetOverlayPosition: () => void
  onToggleSchedules: (callback: () => void) => () => void
  onToggleMailbox: (callback: () => void) => () => void
  getSchedules: () => Promise<ScheduleItem[]>
  saveSchedules: (items: ScheduleItem[]) => Promise<ScheduleItem[]>
  getMailboxState: () => Promise<MailboxState>
  saveMailboxProfile: (profile: MailboxProfile) => Promise<MailboxProfile>
  saveLetters: (letters: Letter[]) => Promise<Letter[]>
  getPlatform: () => string
}
