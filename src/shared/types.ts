export interface ScheduleItem {
  id: string
  title: string
  /** ISO-8601 timestamp or YYYY-MM-DDTHH:mm local time string */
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
  phase: TimeOfDayPhase
  /** 0..1 progress of elves decorating the tree from 09:00 to 18:00 */
  decorationProgress: number
  /** True while elves are actively decorating (09:00..18:00) */
  elvesWorking: boolean
  /** True during Santa's rare scheduled visits (11:00 and 17:00) */
  santaPresent: boolean
  /** Ambient snow intensity 0..1 based on time of day */
  snowIntensity: number
  /** Ambient candle glow intensity 0..1 based on time of day */
  candleGlow: number
  /** Tree light animation mode */
  lightMode: LightMode
  /** Schedules currently triggering the imminent alert */
  imminentSchedules: ScheduleItem[]
}

export interface TinyTreeBridge {
  setIgnoreMouseEvents: (ignore: boolean) => void
  getSchedules: () => Promise<ScheduleItem[]>
  saveSchedules: (items: ScheduleItem[]) => Promise<ScheduleItem[]>
  getPlatform: () => string
}
