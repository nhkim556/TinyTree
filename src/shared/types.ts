export type ThemeId = 'xmas' | 'spring'
export type ThemePreference = 'auto' | ThemeId

export type ScheduleLabel = 'work' | 'meeting' | 'personal' | 'important'
export type ScheduleRepeat = 'once' | 'daily' | 'weekdays'

export interface ScheduleItem {
  id: string
  title: string
  /** ISO-8601 timestamp */
  dueAt: string
  /** Minutes before dueAt when schedule alert triggers */
  alertMinutesBefore: number
  /** ISO-8601 timestamp when the schedule was created */
  createdAt?: string
  /** Optional category label badge */
  label?: ScheduleLabel
  /** Optional recurrence rule: once (default), daily, or weekdays (Mon-Fri) */
  repeat?: ScheduleRepeat
  acknowledged?: boolean
  /** Local YYYY-MM-DD day when a recurring schedule was last acknowledged */
  acknowledgedDay?: string
  /** 'google-ics' or 'google-oauth' for read-only synced external calendar events */
  source?: 'local' | 'google-ics' | 'google-oauth'
}

export interface TodoItem {
  id: string
  text: string
  done: boolean
  createdAt: string
}

export interface DdayItem {
  id: string
  title: string
  /** YYYY-MM-DD local target date */
  targetDate: string
}

export interface DdayConfig {
  enabled: boolean
  title: string
  /** YYYY-MM-DD local target date (currently pinned/displayed D-Day) */
  targetDate: string
  /** All saved D-Days (supports adding, pinning, and deleting multiple D-Days) */
  items?: DdayItem[]
  /** ID of the currently pinned D-Day shown on the overlay badge */
  pinnedId?: string
}

export interface WellnessConfig {
  enabled: boolean
  /** Reminder interval in minutes (30 | 60 | 120) */
  intervalMinutes: 30 | 60 | 120
}

export type OverlayOpacity = 0.6 | 0.8 | 1
export type OverlayScale = 0.85 | 1 | 1.15

export interface DisplaySettings {
  /** Scene opacity (0.6 | 0.8 | 1) */
  opacity: OverlayOpacity
  /** Visual tree scale (0.85 | 1 | 1.15) */
  scale: OverlayScale
  /** Do-Not-Disturb / meeting mode: suppresses alerts, fireworks, and nudges */
  dndEnabled: boolean
}

export type TimeOfDayPhase = 'dawn' | 'morning' | 'afternoon' | 'evening' | 'night'

export type LightMode = 'off' | 'ambient-twinkle' | 'urgent-blink'

export interface RareVisitorWindow {
  hour: number
  minute: number
  durationMinutes: number
}

export type SantaWindow = RareVisitorWindow

export interface TinyTreeConfig {
  elfWorkStartHour: number
  elfWorkStartMinute?: number
  elfWorkEndHour: number
  elfWorkEndMinute?: number
  santaWindows: RareVisitorWindow[]
}

export interface DecorSchedule {
  startHour: number
  startMinute: number
  endHour: number
  endMinute: number
}

export interface SceneSnapshot {
  /** Current time evaluated */
  nowIso: string
  /** Formatted HH:MM clock string */
  clockLabel: string
  phase: TimeOfDayPhase
  /** 0..1 daily progress from 09:00 to 18:00 (tree decoration / blossom bloom / props) */
  decorationProgress: number
  /** True while daytime workers are active (09:00..18:00) */
  elvesWorking: boolean
  /** True during rare scheduled visits (11:00 and 17:00) */
  santaPresent: boolean
  /** 0..1 progress within rare visitor's active visit window (0 when not present) */
  santaVisitProgress: number
  /** Ambient weather particle density 0..1 based on time of day */
  snowIntensity: number
  /** Ambient lantern/candle glow intensity 0..1 based on time of day */
  candleGlow: number
  /** Ambient tree light brightness 0..1 based on time of day */
  ambientLightBrightness: number
  /** Tree light animation mode */
  lightMode: LightMode
  /** True for 2 minutes right after the configured tree decorating end time */
  completionCelebration: boolean
  /** Schedules currently triggering the imminent alert */
  imminentSchedules: ScheduleItem[]
}

export type LetterStamp =
  | 'tree'
  | 'santa'
  | 'rudolph'
  | 'snowman'
  | 'star'
  | 'blossom'
  | 'cat'
  | 'sprout'

export interface Letter {
  id: string
  fromCode: string
  fromNickname: string
  toCode: string
  body: string
  stamp: LetterStamp
  sentAt: string
  readAt?: string
  /** ISO timestamp set when the sender edited this letter */
  editedAt?: string
  /** True for anonymous preset cheer letters broadcast to all TinyTree users */
  isAnonymous?: boolean
  /** True when user starred/archived this letter to keep it safe */
  archived?: boolean
}

export interface AnonymousLetterPreset {
  id: string
  stamp: LetterStamp
  shortLabel: string
  body: string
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
  /** Whether to receive anonymous cheer preset letters (defaults to true) */
  acceptAnonymous?: boolean
  /** Local-only random secret proving ownership of myCode to the Post Office server */
  mailboxSecret?: string
}

export interface MailboxState {
  profile: MailboxProfile
  letters: Letter[]
  sentLetters?: Letter[]
}

export type PostOfficeServerEvent =
  | { type: 'connected'; code: string }
  | { type: 'letter:new'; letter: Letter }
  | { type: 'letter:read'; letterId: string; readAt: string }
  | { type: 'letter:updated'; letter: Letter }

export interface AppSettings {
  themePref: ThemePreference
  decorSchedule: DecorSchedule
  googleCalendarIcsUrl: string
  googleCalendarAlertMinutes: number
  pomodoroStats: {
    day: string
    completedFocusCount: number
  }
  dismissedLetterIds: string[]
  todos: TodoItem[]
  dday: DdayConfig
  wellness: WellnessConfig
  display: DisplaySettings
  hasSeenOnboarding: boolean
  autoLaunchInitialized: boolean
}

export interface TinyTreeBackupBundle {
  version: 1
  exportedAt: string
  settings: AppSettings
  schedules: ScheduleItem[]
  mailbox: MailboxState
}

export interface UpdateInfo {
  currentVersion: string
  latestVersion: string | null
  hasUpdate: boolean
  releaseUrl: string
}

export type AutoUpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'error'

export interface AutoUpdateState {
  phase: AutoUpdatePhase
  currentVersion: string
  latestVersion: string | null
  progressPercent: number
  releaseUrl: string
  canAutoInstall: boolean
  errorMessage: string | null
}

export interface GoogleAuthStatus {
  configured: boolean
  connected: boolean
  email: string | null
}

export interface TinyTreeBridge {
  setIgnoreMouseEvents: (ignore: boolean) => void
  moveOverlayBy: (dx: number, dy: number) => void
  resetOverlayPosition: () => void
  hideOverlay: () => void
  moveToNextDisplay: () => void
  onToggleSchedules: (callback: () => void) => () => void
  onToggleMailbox: (callback: () => void) => () => void
  onToggleDnd: (callback: () => void) => () => void
  onShowOnboarding: (callback: () => void) => () => void
  onExpandOverlay: (callback: () => void) => () => void
  onDataRestored: (callback: () => void) => () => void
  getSchedules: () => Promise<ScheduleItem[]>
  saveSchedules: (items: ScheduleItem[]) => Promise<ScheduleItem[]>
  getMailboxState: () => Promise<MailboxState>
  saveMailboxProfile: (profile: MailboxProfile) => Promise<MailboxProfile>
  saveLetters: (letters: Letter[]) => Promise<Letter[]>
  saveSentLetters: (letters: Letter[]) => Promise<Letter[]>
  getSettings: () => Promise<AppSettings>
  saveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  getAutoLaunch: () => Promise<boolean>
  setAutoLaunch: (enabled: boolean) => Promise<boolean>
  fetchCalendarIcs: (url: string) => Promise<{ ok: boolean; icsText?: string; error?: string }>
  getGoogleAuthStatus: () => Promise<GoogleAuthStatus>
  signInGoogleCalendar: () => Promise<{ ok: boolean; status?: GoogleAuthStatus; error?: string }>
  cancelGoogleSignIn: () => void
  signOutGoogleCalendar: () => Promise<GoogleAuthStatus>
  fetchGoogleCalendarEvents: (
    alertMinutesBefore: number
  ) => Promise<{ ok: boolean; items?: ScheduleItem[]; authExpired?: boolean; error?: string }>
  checkForUpdate: () => Promise<UpdateInfo>
  getAutoUpdateState: () => Promise<AutoUpdateState>
  installDownloadedUpdate: () => void
  onAutoUpdateState: (callback: (state: AutoUpdateState) => void) => () => void
  openExternalUrl: (url: string) => void
  getPlatform: () => string
  getAppVersion: () => Promise<string>
}
