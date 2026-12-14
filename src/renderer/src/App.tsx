import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent
} from 'react'
import {
  computeDdayLabel,
  DEFAULT_CONFIG,
  evaluateScene,
  formatClock,
  formatScheduleCountdown,
  generateDailySantaWindows,
  getLocalDateKey,
  hashSeed,
  isScheduleAcknowledgedForDay,
  resolveEffectiveDueAt,
  resolveThemeId
} from '@shared/timeEngine'
import { dedupeSyncedSchedules } from '@shared/googleCalendar'
import { parseTodayIcsEvents } from '@shared/icsParser'
import { formatCountdownSeconds } from '@shared/pomodoro'
import { getUpdatePillPresentation } from '@shared/versionCheck'
import type {
  AutoUpdateState,
  DdayConfig,
  DecorSchedule,
  DisplaySettings,
  GoogleAuthStatus,
  ScheduleItem,
  ThemePreference,
  TodoItem,
  WellnessConfig
} from '@shared/types'
import { DecorSchedulePopover } from './components/DecorSchedulePopover'
import { MailboxPopover } from './components/MailboxPopover'
import { OnboardingCard } from './components/OnboardingCard'
import {
  getScheduleLabelMeta,
  SchedulePopover,
  type CalendarSyncState,
  type ClockPopoverTab
} from './components/SchedulePopover'
import { HOVER_CONTROL_SELECTOR, shouldCaptureOverlayPointer } from './utils/overlayHitTest'
import { TodoPopover } from './components/TodoPopover'
import { useMailbox } from './hooks/useMailbox'
import { usePomodoro } from './hooks/usePomodoro'
import {
  createWeatherParticles,
  createWeatherState,
  getThemePack,
  isOpaquePixel,
  PIXEL_HEIGHT,
  PIXEL_SCALE,
  PIXEL_WIDTH,
  stepWeatherState,
  type HoverZone
} from './themes'

const LOCAL_SCHEDULES_KEY = 'tinytree:schedules'
const LOCAL_THEME_KEY = 'tinytree:theme'
const LOCAL_DECOR_SCHEDULE_KEY = 'tinytree:decor-schedule'
const LOCAL_TODOS_KEY = 'tinytree:todos'
const LOCAL_DDAY_KEY = 'tinytree:dday'
const LOCAL_WELLNESS_KEY = 'tinytree:wellness'
const LOCAL_DISPLAY_KEY = 'tinytree:display'
const LOCAL_ONBOARDING_KEY = 'tinytree:onboarding-seen'

const DEFAULT_DECOR_SCHEDULE: DecorSchedule = {
  startHour: DEFAULT_CONFIG.elfWorkStartHour,
  startMinute: 0,
  endHour: DEFAULT_CONFIG.elfWorkEndHour,
  endMinute: 0
}

const DEFAULT_DDAY: DdayConfig = {
  enabled: true,
  title: '크리스마스',
  targetDate: '2026-12-25',
  items: [{ id: 'dday-default', title: '크리스마스', targetDate: '2026-12-25' }],
  pinnedId: 'dday-default'
}

const DEFAULT_WELLNESS: WellnessConfig = {
  enabled: true,
  intervalMinutes: 60
}

const DEFAULT_DISPLAY: DisplaySettings = {
  opacity: 1,
  scale: 1,
  dndEnabled: false
}

const WELLNESS_MESSAGES = [
  '💧 물 한 잔 마실 시간이에요!',
  '🧘 어깨와 목을 잠깐 풀어주세요',
  '👀 먼 곳을 20초만 바라보며 눈을 쉬어주세요',
  '🌿 잠깐 일어나서 가볍게 기지개 쭉!'
] as const

type ActivePanel = 'none' | 'schedules' | 'mailbox' | 'decor' | 'todos'

function loadLocalSchedules(): ScheduleItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_SCHEDULES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ScheduleItem[]) : []
  } catch {
    return []
  }
}

function loadLocalTodos(): TodoItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_TODOS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as TodoItem[]) : []
  } catch {
    return []
  }
}

function loadLocalDday(): DdayConfig {
  try {
    const raw = window.localStorage.getItem(LOCAL_DDAY_KEY)
    if (!raw) return DEFAULT_DDAY
    const parsed = JSON.parse(raw) as Partial<DdayConfig>
    if (typeof parsed.enabled === 'boolean') {
      const items = Array.isArray(parsed.items)
        ? parsed.items.filter(
            (it) =>
              Boolean(it) &&
              typeof it.id === 'string' &&
              typeof it.title === 'string' &&
              typeof it.targetDate === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(it.targetDate)
          )
        : typeof parsed.title === 'string' &&
            typeof parsed.targetDate === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(parsed.targetDate)
          ? [{ id: 'dday-default', title: parsed.title, targetDate: parsed.targetDate }]
          : []
      const pinned = items.find((it) => it.id === parsed.pinnedId) ?? items[0]
      return {
        enabled: parsed.enabled,
        title: pinned?.title ?? parsed.title ?? DEFAULT_DDAY.title,
        targetDate: pinned?.targetDate ?? parsed.targetDate ?? '',
        items,
        pinnedId: pinned?.id
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_DDAY
}

function loadLocalWellness(): WellnessConfig {
  try {
    const raw = window.localStorage.getItem(LOCAL_WELLNESS_KEY)
    if (!raw) return DEFAULT_WELLNESS
    const parsed = JSON.parse(raw) as Partial<WellnessConfig>
    if (
      typeof parsed.enabled === 'boolean' &&
      (parsed.intervalMinutes === 30 ||
        parsed.intervalMinutes === 60 ||
        parsed.intervalMinutes === 120)
    ) {
      return {
        enabled: parsed.enabled,
        intervalMinutes: parsed.intervalMinutes
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_WELLNESS
}

function loadLocalDisplay(): DisplaySettings {
  try {
    const raw = window.localStorage.getItem(LOCAL_DISPLAY_KEY)
    if (!raw) return DEFAULT_DISPLAY
    const parsed = JSON.parse(raw) as Partial<DisplaySettings>
    return {
      opacity:
        parsed.opacity === 0.6 || parsed.opacity === 0.8 || parsed.opacity === 1
          ? parsed.opacity
          : DEFAULT_DISPLAY.opacity,
      scale:
        parsed.scale === 0.85 || parsed.scale === 1 || parsed.scale === 1.15
          ? parsed.scale
          : DEFAULT_DISPLAY.scale,
      dndEnabled:
        typeof parsed.dndEnabled === 'boolean' ? parsed.dndEnabled : DEFAULT_DISPLAY.dndEnabled
    }
  } catch {
    return DEFAULT_DISPLAY
  }
}

function loadHasSeenOnboarding(): boolean {
  try {
    return window.localStorage.getItem(LOCAL_ONBOARDING_KEY) === '1'
  } catch {
    return true
  }
}

function loadThemePreference(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(LOCAL_THEME_KEY)
    if (raw === 'auto' || raw === 'xmas' || raw === 'spring') return raw
  } catch {
    // ignore storage errors
  }
  return 'xmas'
}

function loadDecorSchedule(): DecorSchedule {
  try {
    const raw = window.localStorage.getItem(LOCAL_DECOR_SCHEDULE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DecorSchedule>
      if (
        typeof parsed.startHour === 'number' &&
        typeof parsed.startMinute === 'number' &&
        typeof parsed.endHour === 'number' &&
        typeof parsed.endMinute === 'number'
      ) {
        const startMin = parsed.startHour * 60 + parsed.startMinute
        const endMin = parsed.endHour * 60 + parsed.endMinute
        if (startMin >= 0 && endMin <= 24 * 60 && endMin > startMin) {
          return {
            startHour: parsed.startHour,
            startMinute: parsed.startMinute,
            endHour: parsed.endHour,
            endMinute: parsed.endMinute
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_DECOR_SCHEDULE
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const particlesRef = useRef(createWeatherParticles())
  const weatherStateRef = useRef(createWeatherState())
  const startMsRef = useRef<number | null>(null)
  const ignoreMouseRef = useRef<boolean | null>(null)
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null)
  const dragCleanupRef = useRef<(() => void) | null>(null)
  const pointerDownInOverlayRef = useRef(false)
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  const sceneHoveredRef = useRef(false)
  const controlsHoveredRef = useRef(false)
  const wellnessIdxRef = useRef(0)
  const syncSeqRef = useRef(0)
  const lastCalendarDayRef = useRef(getLocalDateKey(new Date()))

  const [now, setNow] = useState<Date>(() => new Date())
  const [themePref, setThemePref] = useState<ThemePreference>(() => loadThemePreference())
  const [decorSchedule, setDecorSchedule] = useState<DecorSchedule>(() => loadDecorSchedule())
  const [todos, setTodos] = useState<TodoItem[]>(() => loadLocalTodos())
  const [dday, setDday] = useState<DdayConfig>(() => loadLocalDday())
  const [wellness, setWellness] = useState<WellnessConfig>(() => loadLocalWellness())
  const [display, setDisplay] = useState<DisplaySettings>(() => loadLocalDisplay())
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => !loadHasSeenOnboarding())
  const [autoLaunch, setAutoLaunch] = useState<boolean>(true)
  const [wellnessNudge, setWellnessNudge] = useState<string | null>(null)
  const [autoUpdateState, setAutoUpdateState] = useState<AutoUpdateState | null>(null)
  const [todoSparkleUntilMs, setTodoSparkleUntilMs] = useState<number>(0)
  const [googleCalendarUrl, setGoogleCalendarUrl] = useState<string>(() => {
    try {
      return window.localStorage.getItem('tinytree:gcal-ics-url') ?? ''
    } catch {
      return ''
    }
  })
  const [googleCalendarAlertMin, setGoogleCalendarAlertMin] = useState<number>(10)
  const [syncedCalendarSchedules, setSyncedCalendarSchedules] = useState<ScheduleItem[]>([])
  const [ackedSyncedIds, setAckedSyncedIds] = useState<Set<string>>(() => new Set())
  const [calendarSyncing, setCalendarSyncing] = useState(false)
  const [calendarLastSyncedAt, setCalendarLastSyncedAt] = useState<string | null>(null)
  const [calendarSyncError, setCalendarSyncError] = useState<string | null>(null)
  const [googleAuth, setGoogleAuth] = useState<GoogleAuthStatus>({
    configured: false,
    connected: false,
    email: null
  })
  const [googleSigningIn, setGoogleSigningIn] = useState(false)

  const [schedules, setSchedules] = useState<ScheduleItem[]>([])
  const [activePanel, setActivePanel] = useState<ActivePanel>('none')
  const [scheduleTab, setScheduleTab] = useState<ClockPopoverTab>('schedules')
  const [hoverZone, setHoverZone] = useState<HoverZone>('none')
  const [sceneHovered, setSceneHovered] = useState(false)
  const [controlsHovered, setControlsHovered] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(false)

  const mailbox = useMailbox()
  const pomodoro = usePomodoro(now)
  const isElectron = Boolean(window.tinytree)
  const isMac = window.tinytree?.getPlatform() === 'darwin'

  const togglePanel = useCallback((panel: Exclude<ActivePanel, 'none'>) => {
    setIsCollapsed(false)
    setActivePanel((prev) => (prev === panel ? 'none' : panel))
  }, [])

  const openSchedulePanel = useCallback((tab: ClockPopoverTab) => {
    setIsCollapsed(false)
    setScheduleTab(tab)
    setActivePanel('schedules')
  }, [])

  const updateThemePref = useCallback((next: ThemePreference) => {
    setThemePref(next)
    try {
      window.localStorage.setItem(LOCAL_THEME_KEY, next)
    } catch {
      // ignore
    }
    if (window.tinytree) {
      void window.tinytree.saveSettings({ themePref: next })
    }
  }, [])

  const updateDecorSchedule = useCallback((next: DecorSchedule) => {
    setDecorSchedule(next)
    try {
      window.localStorage.setItem(LOCAL_DECOR_SCHEDULE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
    if (window.tinytree) {
      void window.tinytree.saveSettings({ decorSchedule: next })
    }
  }, [])

  const updateDday = useCallback((next: DdayConfig) => {
    setDday(next)
    try {
      window.localStorage.setItem(LOCAL_DDAY_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
    if (window.tinytree) {
      void window.tinytree.saveSettings({ dday: next })
    }
  }, [])

  const updateWellness = useCallback((next: WellnessConfig) => {
    setWellness(next)
    if (!next.enabled) {
      setWellnessNudge(null)
    }
    try {
      window.localStorage.setItem(LOCAL_WELLNESS_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
    if (window.tinytree) {
      void window.tinytree.saveSettings({ wellness: next })
    }
  }, [])

  const updateDisplay = useCallback((next: DisplaySettings) => {
    setDisplay(next)
    if (next.dndEnabled) {
      setWellnessNudge(null)
    }
    try {
      window.localStorage.setItem(LOCAL_DISPLAY_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
    if (window.tinytree) {
      void window.tinytree.saveSettings({ display: next })
    }
  }, [])

  const toggleDnd = useCallback(() => {
    setDisplay((prev) => {
      const next: DisplaySettings = { ...prev, dndEnabled: !prev.dndEnabled }
      if (next.dndEnabled) {
        setWellnessNudge(null)
      }
      try {
        window.localStorage.setItem(LOCAL_DISPLAY_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      if (window.tinytree) {
        void window.tinytree.saveSettings({ display: next })
      }
      return next
    })
  }, [])

  const dismissOnboarding = useCallback(() => {
    setShowOnboarding(false)
    try {
      window.localStorage.setItem(LOCAL_ONBOARDING_KEY, '1')
    } catch {
      // ignore
    }
    if (window.tinytree) {
      void window.tinytree.saveSettings({ hasSeenOnboarding: true })
    }
  }, [])

  const persistTodos = useCallback((updater: (prev: TodoItem[]) => TodoItem[]) => {
    setTodos((prev) => {
      const next = updater(prev)
      try {
        window.localStorage.setItem(LOCAL_TODOS_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      if (window.tinytree) {
        void window.tinytree.saveSettings({ todos: next })
      }
      return next
    })
  }, [])

  const handleAddTodo = useCallback(
    (text: string) => {
      const clean = text.trim().slice(0, 40)
      if (!clean) return
      const item: TodoItem = {
        id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: clean,
        done: false,
        createdAt: new Date().toISOString()
      }
      persistTodos((prev) => [item, ...prev].slice(0, 20))
    },
    [persistTodos]
  )

  const handleToggleTodo = useCallback(
    (id: string) => {
      let newlyCompleted = false
      persistTodos((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item
          if (!item.done) newlyCompleted = true
          return { ...item, done: !item.done }
        })
      )
      if (newlyCompleted) {
        setTodoSparkleUntilMs(Date.now() + 3500)
      }
    },
    [persistTodos]
  )

  const handleDeleteTodo = useCallback(
    (id: string) => {
      persistTodos((prev) => prev.filter((item) => item.id !== id))
    },
    [persistTodos]
  )

  const handleClearDoneTodos = useCallback(() => {
    persistTodos((prev) => prev.filter((item) => !item.done))
  }, [persistTodos])

  const saveCalendarUrl = useCallback((url: string) => {
    const clean = url.trim()
    setGoogleCalendarUrl(clean)
    setCalendarSyncError(null)
    if (!clean) {
      setSyncedCalendarSchedules([])
      setCalendarLastSyncedAt(null)
    }
    try {
      window.localStorage.setItem('tinytree:gcal-ics-url', clean)
    } catch {
      // ignore
    }
    if (window.tinytree) {
      void window.tinytree.saveSettings({ googleCalendarIcsUrl: clean })
    }
  }, [])

  const cycleTheme = useCallback(() => {
    const next: ThemePreference = themePref === 'spring' ? 'xmas' : 'spring'
    updateThemePref(next)
  }, [themePref, updateThemePref])

  // Hydrate unified settings & schedules from Electron userData (or browser localStorage)
  const hydrateAll = useCallback(async (): Promise<void> => {
    if (window.tinytree) {
      const [items, settings, loginEnabled, gAuth] = await Promise.all([
        window.tinytree.getSchedules(),
        window.tinytree.getSettings(),
        window.tinytree.getAutoLaunch(),
        window.tinytree.getGoogleAuthStatus()
      ])
      setSchedules(items)
      setAutoLaunch(loginEnabled)
      setGoogleAuth(gAuth)
      if (settings) {
        setThemePref(settings.themePref)
        setDecorSchedule(settings.decorSchedule)
        setGoogleCalendarUrl(settings.googleCalendarIcsUrl)
        setGoogleCalendarAlertMin(settings.googleCalendarAlertMinutes)
        if (Array.isArray(settings.todos)) setTodos(settings.todos)
        if (settings.dday) setDday(settings.dday)
        if (settings.wellness) setWellness(settings.wellness)
        if (settings.display) setDisplay(settings.display)
        if (typeof settings.hasSeenOnboarding === 'boolean') {
          setShowOnboarding(!settings.hasSeenOnboarding)
        }
      }
    } else {
      setSchedules(loadLocalSchedules())
    }
  }, [])

  const handleToggleAutoLaunch = useCallback((enabled: boolean) => {
    setAutoLaunch(enabled)
    if (window.tinytree) {
      void window.tinytree.setAutoLaunch(enabled).then((actual) => {
        setAutoLaunch(actual)
      })
    }
  }, [])

  useEffect(() => {
    void hydrateAll()
  }, [hydrateAll])

  // Periodic silent water / stretch / eye-rest reminder (auto-dismisses after 30s)
  useEffect(() => {
    if (!wellness.enabled || display.dndEnabled) return
    let autoHideTimer: number | null = null
    const interval = window.setInterval(() => {
      const msg = WELLNESS_MESSAGES[wellnessIdxRef.current % WELLNESS_MESSAGES.length]
      wellnessIdxRef.current += 1
      setWellnessNudge(msg)
      if (autoHideTimer !== null) {
        window.clearTimeout(autoHideTimer)
      }
      autoHideTimer = window.setTimeout(() => {
        setWellnessNudge(null)
        autoHideTimer = null
      }, 30_000)
    }, wellness.intervalMinutes * 60_000)

    return () => {
      window.clearInterval(interval)
      if (autoHideTimer !== null) {
        window.clearTimeout(autoHideTimer)
      }
    }
  }, [display.dndEnabled, wellness.enabled, wellness.intervalMinutes])

  // Subscribe to native auto-updater state (Electron only) & re-check quietly on network recovery
  useEffect(() => {
    const bridge = window.tinytree
    if (!bridge) return
    let cancelled = false

    void bridge.getAutoUpdateState().then((state) => {
      if (!cancelled) {
        setAutoUpdateState(state)
      }
    })

    const offState = bridge.onAutoUpdateState((state) => {
      if (!cancelled) {
        setAutoUpdateState(state)
      }
    })

    const handleOnline = (): void => {
      void bridge.checkForUpdate()
    }
    window.addEventListener('online', handleOnline)

    return () => {
      cancelled = true
      offState()
      window.removeEventListener('online', handleOnline)
    }
  }, [])

  // Sync Google Calendar (OAuth primary + optional .ics fallback) every 10 minutes & on network recovery
  const syncGoogleCalendar = useCallback(
    async (opts?: {
      urlOverride?: string
      oauthConnectedOverride?: boolean
      manual?: boolean
    }): Promise<void> => {
      const targetUrl = (opts?.urlOverride ?? googleCalendarUrl).trim()
      const useOAuth =
        Boolean(window.tinytree) && (opts?.oauthConnectedOverride ?? googleAuth.connected)

      if (!useOAuth && !targetUrl) {
        syncSeqRef.current += 1
        setSyncedCalendarSchedules([])
        setCalendarSyncError(null)
        return
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (opts?.manual) {
          setCalendarSyncError('인터넷 연결이 없어 동기화할 수 없어요 (연결되면 자동 동기화돼요)')
        }
        return
      }

      const mySeq = ++syncSeqRef.current
      setCalendarSyncing(true)
      setCalendarSyncError(null)

      const merged: ScheduleItem[] = []
      let lastError: string | null = null

      try {
        if (useOAuth && window.tinytree) {
          const oauthRes = await window.tinytree.fetchGoogleCalendarEvents(googleCalendarAlertMin)
          if (mySeq !== syncSeqRef.current) return
          if (oauthRes.ok && Array.isArray(oauthRes.items)) {
            merged.push(...oauthRes.items)
          } else {
            lastError = oauthRes.error ?? '구글 캘린더 동기화에 실패했어요'
            if (oauthRes.authExpired) {
              setGoogleAuth((prev) => ({ ...prev, connected: false, email: null }))
            }
          }
        }

        if (targetUrl) {
          try {
            let icsText: string | undefined
            if (window.tinytree) {
              const result = await window.tinytree.fetchCalendarIcs(targetUrl)
              if (mySeq !== syncSeqRef.current) return
              if (!result.ok || !result.icsText) {
                lastError = result.error ?? '캘린더 동기화에 실패했어요'
              } else {
                icsText = result.icsText
              }
            } else {
              const res = await fetch(targetUrl)
              if (!res.ok) throw new Error(`HTTP ${res.status}`)
              icsText = await res.text()
            }

            if (icsText) {
              const parsed = parseTodayIcsEvents(icsText, new Date(), googleCalendarAlertMin)
              merged.push(...parsed)
            }
          } catch {
            lastError = window.tinytree
              ? '캘린더를 불러올 수 없어요. 비공개 iCal 주소를 확인해 주세요'
              : '브라우저 프리뷰에서는 CORS 제한이 있어요 (데스크톱 앱에서 정상 동기화됨)'
          }
        }

        if (mySeq !== syncSeqRef.current) return
        const deduped = dedupeSyncedSchedules(merged)
        setSyncedCalendarSchedules(deduped)
        setCalendarSyncError(lastError)
        if (!lastError || deduped.length > 0) {
          setCalendarLastSyncedAt(formatClock(new Date()))
        }
      } finally {
        if (mySeq === syncSeqRef.current) {
          setCalendarSyncing(false)
        }
      }
    },
    [googleAuth.connected, googleCalendarAlertMin, googleCalendarUrl]
  )

  const handleGoogleSignIn = useCallback(async (): Promise<void> => {
    if (!window.tinytree) {
      setCalendarSyncError('구글 로그인은 데스크톱 앱에서 사용할 수 있어요')
      return
    }
    setGoogleSigningIn(true)
    setCalendarSyncError(null)
    try {
      const res = await window.tinytree.signInGoogleCalendar()
      if (!res.ok || !res.status) {
        setCalendarSyncError(res.error ?? '구글 로그인에 실패했어요')
        return
      }
      // Updating googleAuth.connected triggers the sync useEffect once cleanly
      setGoogleAuth(res.status)
    } finally {
      setGoogleSigningIn(false)
    }
  }, [])

  const handleCancelGoogleSignIn = useCallback(() => {
    window.tinytree?.cancelGoogleSignIn()
    setGoogleSigningIn(false)
  }, [])

  const handleGoogleSignOut = useCallback(async (): Promise<void> => {
    if (!window.tinytree) return
    syncSeqRef.current += 1
    const nextStatus = await window.tinytree.signOutGoogleCalendar()
    setGoogleAuth(nextStatus)
    setCalendarSyncError(null)
    if (!googleCalendarUrl) {
      setSyncedCalendarSchedules([])
      setCalendarLastSyncedAt(null)
    }
  }, [googleCalendarUrl])

  useEffect(() => {
    if (!googleAuth.connected && !googleCalendarUrl) {
      syncSeqRef.current += 1
      setSyncedCalendarSchedules([])
      setCalendarLastSyncedAt(null)
      return
    }
    void syncGoogleCalendar()
    const timer = window.setInterval(() => {
      void syncGoogleCalendar()
    }, 10 * 60_000)
    const handleOnline = (): void => {
      void syncGoogleCalendar()
    }
    window.addEventListener('online', handleOnline)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', handleOnline)
    }
  }, [googleAuth.connected, googleCalendarUrl, syncGoogleCalendar])

  // Clear yesterday's synced calendar events & ack cache immediately at midnight rollover
  const currentDayKey = getLocalDateKey(now)
  useEffect(() => {
    if (lastCalendarDayRef.current === currentDayKey) return
    lastCalendarDayRef.current = currentDayKey
    syncSeqRef.current += 1
    setSyncedCalendarSchedules([])
    setAckedSyncedIds(new Set())
    if (googleAuth.connected || googleCalendarUrl) {
      void syncGoogleCalendar()
    }
  }, [currentDayKey, googleAuth.connected, googleCalendarUrl, syncGoogleCalendar])

  // Subscribe to tray menu toggles and backup restore notification
  useEffect(() => {
    if (!window.tinytree) return
    const offSchedules = window.tinytree.onToggleSchedules(() => togglePanel('schedules'))
    const offMailbox = window.tinytree.onToggleMailbox(() => togglePanel('mailbox'))
    const offDnd = window.tinytree.onToggleDnd(() => toggleDnd())
    const offGuide = window.tinytree.onShowOnboarding(() => {
      setIsCollapsed(false)
      setActivePanel('none')
      setShowOnboarding(true)
    })
    const offExpand = window.tinytree.onExpandOverlay(() => {
      ignoreMouseRef.current = null
      lastPointerRef.current = null
      pointerDownInOverlayRef.current = false
      controlsHoveredRef.current = false
      sceneHoveredRef.current = false
      setControlsHovered(false)
      setSceneHovered(false)
      setIsCollapsed(false)
      window.tinytree?.setIgnoreMouseEvents(true)
    })
    const offRestored = window.tinytree.onDataRestored(() => {
      window.location.reload()
    })
    return () => {
      offSchedules()
      offMailbox()
      offDnd()
      offGuide()
      offExpand()
      offRestored()
    }
  }, [toggleDnd, togglePanel])

  // Tick live clock once per second
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  const allSchedules = useMemo<ScheduleItem[]>(() => {
    const syncedWithAck = syncedCalendarSchedules.map((item) =>
      ackedSyncedIds.has(item.id) ? { ...item, acknowledged: true } : item
    )
    return [...schedules, ...syncedWithAck]
  }, [ackedSyncedIds, schedules, syncedCalendarSchedules])

  const activeThemeId = useMemo(() => resolveThemeId(themePref, now), [now, themePref])
  const themePack = useMemo(() => getThemePack(activeThemeId), [activeThemeId])
  const year = now.getFullYear()
  const month = now.getMonth()
  const dayOfMonth = now.getDate()
  const dailyConfig = useMemo(
    () => ({
      ...DEFAULT_CONFIG,
      elfWorkStartHour: decorSchedule.startHour,
      elfWorkStartMinute: decorSchedule.startMinute,
      elfWorkEndHour: decorSchedule.endHour,
      elfWorkEndMinute: decorSchedule.endMinute,
      santaWindows: generateDailySantaWindows(
        new Date(year, month, dayOfMonth),
        hashSeed(mailbox.profile.myCode)
      )
    }),
    [year, month, dayOfMonth, decorSchedule, mailbox.profile.myCode]
  )
  const snapshot = useMemo(
    () => evaluateScene(now, allSchedules, dailyConfig),
    [allSchedules, dailyConfig, now]
  )
  const todoSparkleActive = now.getTime() < todoSparkleUntilMs
  const renderSnapshot = useMemo(() => {
    if (display.dndEnabled) {
      return {
        ...snapshot,
        lightMode:
          snapshot.ambientLightBrightness > 0 ? ('ambient-twinkle' as const) : ('off' as const),
        completionCelebration: false
      }
    }
    return pomodoro.fireworksActive || todoSparkleActive
      ? { ...snapshot, lightMode: 'urgent-blink' as const }
      : snapshot
  }, [display.dndEnabled, pomodoro.fireworksActive, snapshot, todoSparkleActive])

  const imminentIds = useMemo(
    () => new Set(snapshot.imminentSchedules.map((s) => s.id)),
    [snapshot.imminentSchedules]
  )

  // Next upcoming (unacknowledged today, not yet passed) schedule to preview above streetlamp clock
  const nextUpcomingSchedule = useMemo(() => {
    const nowMs = now.getTime()
    const candidates: Array<{ item: ScheduleItem; dueMs: number }> = []
    for (const item of allSchedules) {
      if (isScheduleAcknowledgedForDay(item, now)) continue
      const effectiveDue = resolveEffectiveDueAt(item, now)
      if (!effectiveDue) continue
      const dueMs = effectiveDue.getTime()
      if (dueMs >= nowMs - 60_000) {
        candidates.push({
          item: item.repeat && item.repeat !== 'once' ? { ...item, dueAt: effectiveDue.toISOString() } : item,
          dueMs
        })
      }
    }
    candidates.sort((a, b) => a.dueMs - b.dueMs)
    return candidates[0]?.item ?? null
  }, [allSchedules, now])

  const persistSchedules = useCallback((next: ScheduleItem[]) => {
    setSchedules(next)
    if (window.tinytree) {
      void window.tinytree.saveSchedules(next)
    } else {
      window.localStorage.setItem(LOCAL_SCHEDULES_KEY, JSON.stringify(next))
    }
  }, [])

  const handleAddSchedule = useCallback(
    (item: ScheduleItem) => {
      persistSchedules([...schedules, item])
    },
    [persistSchedules, schedules]
  )

  const handleUpdateSchedule = useCallback(
    (updated: ScheduleItem) => {
      persistSchedules(schedules.map((item) => (item.id === updated.id ? updated : item)))
    },
    [persistSchedules, schedules]
  )

  const handleAcknowledge = useCallback(
    (id: string) => {
      if (id.startsWith('ics-') || id.startsWith('gcal-')) {
        setAckedSyncedIds((prev) => new Set(prev).add(id))
        return
      }
      const todayKey = getLocalDateKey(new Date())
      persistSchedules(
        schedules.map((item) => {
          if (item.id !== id) return item
          if (item.repeat && item.repeat !== 'once') {
            return { ...item, acknowledgedDay: todayKey }
          }
          return { ...item, acknowledged: true }
        })
      )
    },
    [persistSchedules, schedules]
  )

  const handleDeleteSchedule = useCallback(
    (id: string) => {
      persistSchedules(schedules.filter((item) => item.id !== id))
    },
    [persistSchedules, schedules]
  )

  const calendarSyncState = useMemo<CalendarSyncState>(
    () => ({
      icsUrl: googleCalendarUrl,
      alertMinutes: googleCalendarAlertMin,
      syncing: calendarSyncing,
      syncedCount: syncedCalendarSchedules.length,
      lastSyncedAt: calendarLastSyncedAt,
      error: calendarSyncError,
      oauthConfigured: googleAuth.configured,
      oauthConnected: googleAuth.connected,
      oauthEmail: googleAuth.email,
      oauthSigningIn: googleSigningIn
    }),
    [
      calendarLastSyncedAt,
      calendarSyncError,
      calendarSyncing,
      googleAuth.configured,
      googleAuth.connected,
      googleAuth.email,
      googleCalendarAlertMin,
      googleCalendarUrl,
      googleSigningIn,
      syncedCalendarSchedules.length
    ]
  )

  const urgentItem = snapshot.imminentSchedules[0]
  const hasPomodoroBanner = pomodoro.bannerActive && Boolean(pomodoro.alert)
  const hasUrgentBanner = !display.dndEnabled && (Boolean(urgentItem) || hasPomodoroBanner)
  const showPomodoroPill =
    !display.dndEnabled && pomodoro.status !== 'idle' && activePanel !== 'schedules'
  const hasWellnessBanner = !display.dndEnabled && Boolean(wellnessNudge)
  const hasUnreadMailBtn = !display.dndEnabled && mailbox.unreadCount > 0 && activePanel !== 'mailbox'
  const hasUpcomingPill =
    !display.dndEnabled && Boolean(nextUpcomingSchedule) && activePanel !== 'schedules'

  // Electron click-through helper (deduplicated to avoid redundant IPC)
  const setClickThrough = useCallback((ignore: boolean) => {
    if (!window.tinytree) return
    if (ignoreMouseRef.current === ignore) return
    ignoreMouseRef.current = ignore
    window.tinytree.setIgnoreMouseEvents(ignore)
  }, [])

  const cancelHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  const isCanvasPointInteractive = useCallback((clientX: number, clientY: number): boolean => {
    const canvas = canvasRef.current
    if (!canvas) return false
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return false
    const px = ((clientX - rect.left) / rect.width) * PIXEL_WIDTH
    const py = ((clientY - rect.top) / rect.height) * PIXEL_HEIGHT
    if (px < 0 || px > PIXEL_WIDTH || py < 0 || py > PIXEL_HEIGHT) return false
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const opaque = ctx ? isOpaquePixel(ctx, px, py) : false
    const inControlsBridge =
      (sceneHoveredRef.current || controlsHoveredRef.current) &&
      py >= 106 &&
      px >= 12 &&
      px <= 148
    return opaque || inControlsBridge
  }, [])

  const scheduleHideControlsRef = useRef<() => void>(() => {})

  const updateClickThroughAt = useCallback(
    (clientX: number, clientY: number) => {
      const target = document.elementFromPoint(clientX, clientY)
      // Self-heal controlsHovered if a hovered pill/banner unmounted without firing onMouseLeave
      if (controlsHoveredRef.current && (!target || !target.closest(HOVER_CONTROL_SELECTOR))) {
        controlsHoveredRef.current = false
        setControlsHovered(false)
        scheduleHideControlsRef.current()
      }
      const capture = shouldCaptureOverlayPointer({
        target,
        canvas: canvasRef.current,
        isDragging: dragOriginRef.current !== null || pointerDownInOverlayRef.current,
        isCanvasPointInteractive: () => isCanvasPointInteractive(clientX, clientY)
      })
      setClickThrough(!capture)
    },
    [isCanvasPointInteractive, setClickThrough]
  )

  const scheduleHideControls = useCallback(() => {
    cancelHideTimer()
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null
      if (controlsHoveredRef.current || dragOriginRef.current) return
      sceneHoveredRef.current = false
      setSceneHovered(false)
      const pos = lastPointerRef.current
      if (pos) {
        updateClickThroughAt(pos.x, pos.y)
      } else {
        setClickThrough(true)
      }
    }, 500)
  }, [cancelHideTimer, setClickThrough, updateClickThroughAt])

  useEffect(() => {
    scheduleHideControlsRef.current = scheduleHideControls
  }, [scheduleHideControls])

  // Global pixel/element-exact hit-testing so transparent areas above/around popovers pass clicks through
  useEffect(() => {
    if (!window.tinytree) return
    ignoreMouseRef.current = null
    setClickThrough(true)

    const isNativePopupActive = (): boolean => {
      const active = document.activeElement
      if (!active || !active.closest('.popover-panel')) return false
      if (active.tagName === 'SELECT') return true
      if (active instanceof HTMLInputElement && active.type === 'date') return true
      return false
    }

    const onWindowMouseMove = (e: MouseEvent): void => {
      if (pointerDownInOverlayRef.current && (e.buttons & 1) === 0) {
        pointerDownInOverlayRef.current = false
      }
      lastPointerRef.current = { x: e.clientX, y: e.clientY }
      updateClickThroughAt(e.clientX, e.clientY)
    }

    const onWindowMouseDown = (e: MouseEvent): void => {
      if (e.button !== 0) return
      lastPointerRef.current = { x: e.clientX, y: e.clientY }
      const target = document.elementFromPoint(e.clientX, e.clientY)
      const capture = shouldCaptureOverlayPointer({
        target,
        canvas: canvasRef.current,
        isDragging: false,
        isCanvasPointInteractive: () => isCanvasPointInteractive(e.clientX, e.clientY)
      })
      if (capture) {
        pointerDownInOverlayRef.current = true
        setClickThrough(false)
      }
    }

    const onWindowMouseUp = (e: MouseEvent): void => {
      if (!pointerDownInOverlayRef.current) return
      pointerDownInOverlayRef.current = false
      lastPointerRef.current = { x: e.clientX, y: e.clientY }
      updateClickThroughAt(e.clientX, e.clientY)
    }

    const onDocumentMouseLeave = (): void => {
      if (dragOriginRef.current || pointerDownInOverlayRef.current) return
      if (isNativePopupActive()) return
      lastPointerRef.current = null
      setClickThrough(true)
    }

    const onDocumentChange = (e: Event): void => {
      const target = e.target
      if (target instanceof Element && target.closest('.popover-panel')) {
        ignoreMouseRef.current = null
        setClickThrough(false)
      }
    }

    const onWindowBlur = (): void => {
      // Clear renderer cache so any main-side hide/show click-through reset never desyncs
      ignoreMouseRef.current = null
      pointerDownInOverlayRef.current = false
      if (!dragOriginRef.current && !isNativePopupActive()) {
        lastPointerRef.current = null
        setClickThrough(true)
      }
    }

    const onVisibilityChange = (): void => {
      ignoreMouseRef.current = null
      if (document.hidden) {
        pointerDownInOverlayRef.current = false
        lastPointerRef.current = null
        controlsHoveredRef.current = false
        sceneHoveredRef.current = false
        setControlsHovered(false)
        setSceneHovered(false)
        setClickThrough(true)
      }
    }

    window.addEventListener('mousemove', onWindowMouseMove)
    window.addEventListener('mousedown', onWindowMouseDown)
    window.addEventListener('mouseup', onWindowMouseUp)
    window.addEventListener('blur', onWindowBlur)
    document.addEventListener('mouseleave', onDocumentMouseLeave)
    document.addEventListener('change', onDocumentChange, true)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove)
      window.removeEventListener('mousedown', onWindowMouseDown)
      window.removeEventListener('mouseup', onWindowMouseUp)
      window.removeEventListener('blur', onWindowBlur)
      document.removeEventListener('mouseleave', onDocumentMouseLeave)
      document.removeEventListener('change', onDocumentChange, true)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [isCanvasPointInteractive, setClickThrough, updateClickThroughAt])

  // Re-evaluate click-through right after panels/onboarding/pills/banners mount or unmount
  useEffect(() => {
    if (!window.tinytree) return
    const rafId = window.requestAnimationFrame(() => {
      if (dragOriginRef.current || pointerDownInOverlayRef.current) {
        setClickThrough(false)
        return
      }
      const pos = lastPointerRef.current
      if (pos) {
        updateClickThroughAt(pos.x, pos.y)
      } else {
        if (controlsHoveredRef.current) {
          controlsHoveredRef.current = false
          setControlsHovered(false)
        }
        setClickThrough(true)
      }
    })
    return () => window.cancelAnimationFrame(rafId)
  }, [
    activePanel,
    display.dndEnabled,
    hasUnreadMailBtn,
    hasUpcomingPill,
    hasUrgentBanner,
    hasWellnessBanner,
    isCollapsed,
    setClickThrough,
    showOnboarding,
    showPomodoroPill,
    updateClickThroughAt
  ])

  // Allow Escape key to close any open popover or onboarding card cleanly
  useEffect(() => {
    if (activePanel === 'none' && !showOnboarding) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      if (activePanel !== 'none') {
        setActivePanel('none')
      } else if (showOnboarding) {
        dismissOnboarding()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activePanel, dismissOnboarding, showOnboarding])

  const todoPendingCount = useMemo(() => todos.filter((t) => !t.done).length, [todos])
  const todoTotalCount = todos.length

  // Animation loop delegated cleanly to the active ThemePack
  useEffect(() => {
    if (isCollapsed) return
    let rafId = 0
    if (startMsRef.current === null) {
      startMsRef.current = performance.now()
    }

    const loop = (nowMs: number): void => {
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d', { willReadFrequently: true })
      const elapsedMs = nowMs - (startMsRef.current ?? nowMs)
      const weatherAlpha = stepWeatherState(weatherStateRef.current, elapsedMs)
      if (ctx) {
        themePack.render({
          ctx,
          snapshot: renderSnapshot,
          particles: particlesRef.current,
          elapsedMs,
          hoverZone,
          unreadLetterCount: mailbox.unreadCount,
          todoPendingCount,
          todoTotalCount,
          weatherAlpha
        })
      }
      rafId = window.requestAnimationFrame(loop)
    }

    rafId = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(rafId)
  }, [
    hoverZone,
    isCollapsed,
    mailbox.unreadCount,
    renderSnapshot,
    themePack,
    todoPendingCount,
    todoTotalCount
  ])

  useEffect(() => {
    return () => {
      cancelHideTimer()
      dragCleanupRef.current?.()
    }
  }, [cancelHideTimer])

  const enterInteractiveUi = useCallback(() => {
    cancelHideTimer()
    controlsHoveredRef.current = true
    setControlsHovered(true)
    setClickThrough(false)
  }, [cancelHideTimer, setClickThrough])

  const leaveInteractiveUi = useCallback(() => {
    controlsHoveredRef.current = false
    setControlsHovered(false)
    scheduleHideControls()
  }, [scheduleHideControls])

  const handleCanvasMouseMove = (e: ReactMouseEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * PIXEL_WIDTH
    const py = ((e.clientY - rect.top) / rect.height) * PIXEL_HEIGHT

    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const opaque = ctx ? isOpaquePixel(ctx, px, py) : false
    const zone = themePack.getHoverZone(px, py, snapshot.santaPresent)
    const inControlsBridge =
      (sceneHoveredRef.current || controlsHoveredRef.current) &&
      py >= 106 &&
      px >= 12 &&
      px <= 148

    setHoverZone(opaque ? zone : 'none')

    if (opaque || inControlsBridge) {
      cancelHideTimer()
      sceneHoveredRef.current = true
      setSceneHovered(true)
      if (!dragOriginRef.current) {
        setClickThrough(false)
      }
    } else if (!dragOriginRef.current && !controlsHoveredRef.current && !pointerDownInOverlayRef.current) {
      setClickThrough(true)
      if (activePanel === 'none') {
        scheduleHideControls()
      }
    }
  }

  const handleCanvasMouseLeave = (): void => {
    setHoverZone('none')
    if (activePanel === 'none' && !dragOriginRef.current) {
      scheduleHideControls()
    }
  }

  const handleCanvasClick = (): void => {
    if (hoverZone === 'board') {
      togglePanel('todos')
    } else if (hoverZone === 'mailbox') {
      togglePanel('mailbox')
    } else if (hoverZone === 'clock') {
      togglePanel('schedules')
    } else if (hoverZone === 'tree') {
      togglePanel('decor')
    }
  }

  const handleDragStart = (e: ReactMouseEvent<HTMLButtonElement>): void => {
    if (e.button !== 0 || !window.tinytree) return
    dragCleanupRef.current?.()
    dragOriginRef.current = { x: e.screenX, y: e.screenY }
    setClickThrough(false)

    const finishDrag = (ev?: MouseEvent): void => {
      dragOriginRef.current = null
      pointerDownInOverlayRef.current = false
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onCancel)
      dragCleanupRef.current = null
      if (ev) {
        lastPointerRef.current = { x: ev.clientX, y: ev.clientY }
        updateClickThroughAt(ev.clientX, ev.clientY)
      } else {
        setClickThrough(true)
      }
      if (!controlsHoveredRef.current) {
        scheduleHideControls()
      }
    }

    const onMove = (ev: MouseEvent): void => {
      if (!dragOriginRef.current || !window.tinytree) return
      if ((ev.buttons & 1) === 0) {
        finishDrag(ev)
        return
      }
      const dx = ev.screenX - dragOriginRef.current.x
      const dy = ev.screenY - dragOriginRef.current.y
      dragOriginRef.current = { x: ev.screenX, y: ev.screenY }
      window.tinytree.moveOverlayBy(dx, dy)
    }

    const onUp = (ev: MouseEvent): void => finishDrag(ev)
    const onCancel = (): void => finishDrag()

    dragCleanupRef.current = () => {
      dragOriginRef.current = null
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onCancel)
      dragCleanupRef.current = null
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', onCancel)
  }

  const hoverBubble = useMemo(() => {
    if (!display.dndEnabled && urgentItem) {
      const lbl = getScheduleLabelMeta(urgentItem.label).text
      return {
        kind: 'urgent' as const,
        text: `🎆 [${lbl}] ${urgentItem.title} · ${formatScheduleCountdown(now, urgentItem.dueAt)}`,
        ackLabel: '확인',
        action: () => handleAcknowledge(urgentItem.id)
      }
    }
    if (!display.dndEnabled && pomodoro.bannerActive && pomodoro.alert) {
      const finishedFocus = pomodoro.alert.finishedPhase === 'focus'
      return {
        kind: 'urgent' as const,
        text: finishedFocus
          ? '🍅 집중 완료! 잠깐 쉬어가요'
          : '☕ 휴식 끝! 다시 집중해 볼까요?',
        ackLabel: finishedFocus ? '휴식 시작' : '확인',
        action: () => {
          if (finishedFocus) {
            pomodoro.switchPhase('break', true)
          } else {
            pomodoro.dismissAlert()
          }
        }
      }
    }
    if (!display.dndEnabled && wellnessNudge) {
      return {
        kind: 'wellness' as const,
        text: wellnessNudge,
        ackLabel: '확인',
        action: () => setWellnessNudge(null)
      }
    }
    if (hoverZone === 'board') {
      const status =
        todoTotalCount === 0
          ? '오늘의 할 일 적기'
          : todoPendingCount === 0
            ? '오늘 할 일 모두 완료! ✨'
            : `남은 할 일 ${todoPendingCount}개`
      return { kind: 'hint' as const, text: `📋 할 일 게시판 · ${status}` }
    }
    if (hoverZone === 'mailbox') {
      return { kind: 'hint' as const, text: '📮 우체통 열기 / 편지 쓰기' }
    }
    if (hoverZone === 'clock') {
      return { kind: 'hint' as const, text: '🕰️ 가로등 시계 · 일정 & 집중 타이머' }
    }
    if (hoverZone === 'props') {
      return { kind: 'hint' as const, text: themePack.labels.propsHint }
    }
    if (hoverZone === 'rightCompanion') {
      return { kind: 'hint' as const, text: themePack.labels.rightCompanionHint }
    }
    if (hoverZone === 'leftCompanion') {
      return { kind: 'hint' as const, text: themePack.labels.leftCompanionHint }
    }
    if (hoverZone === 'tree') {
      const pct = Math.round(snapshot.decorationProgress * 100)
      const startLabel = `${String(decorSchedule.startHour).padStart(2, '0')}:${String(
        decorSchedule.startMinute
      ).padStart(2, '0')}`
      const endLabel = `${String(decorSchedule.endHour).padStart(2, '0')}:${String(
        decorSchedule.endMinute
      ).padStart(2, '0')}`
      const rangeLabel = `${startLabel}~${endLabel}`
      return {
        kind: 'hint' as const,
        text: snapshot.elvesWorking
          ? themePack.labels.treeWorkingHint(pct, rangeLabel)
          : pct >= 100
            ? themePack.labels.treeDoneHint(endLabel)
            : themePack.labels.treeBeforeWorkHint(startLabel)
      }
    }
    return null
  }, [
    decorSchedule.endHour,
    decorSchedule.endMinute,
    decorSchedule.startHour,
    decorSchedule.startMinute,
    display.dndEnabled,
    handleAcknowledge,
    hoverZone,
    now,
    pomodoro,
    snapshot.decorationProgress,
    snapshot.elvesWorking,
    themePack,
    todoPendingCount,
    todoTotalCount,
    urgentItem,
    wellnessNudge
  ])

  const dailySummary = useMemo(
    () => ({
      completedFocusCount: pomodoro.completedToday,
      todosDone: todos.filter((t) => t.done).length,
      todosTotal: todos.length
    }),
    [pomodoro.completedToday, todos]
  )

  const isCanvasClickable =
    hoverZone === 'board' ||
    hoverZone === 'mailbox' ||
    hoverZone === 'clock' ||
    hoverZone === 'tree'

  if (isCollapsed) {
    const reopenLabel = display.dndEnabled
      ? '🔕 열기'
      : hasUrgentBanner
        ? '🎆 열기'
        : pomodoro.status === 'running'
          ? `${pomodoro.phase === 'focus' ? '🍅' : '☕'} ${formatCountdownSeconds(pomodoro.remainingSeconds)}`
          : mailbox.unreadCount > 0
            ? `📮 열기 (${mailbox.unreadCount})`
            : `${themePack.icon} 열기`

    return (
      <main className={`overlay-root ${isElectron ? 'electron-mode' : 'web-preview-mode'}`}>
        <div
          className="collapsed-dock"
          onMouseEnter={() => setClickThrough(false)}
          onMouseLeave={() => setClickThrough(true)}
        >
          <button
            type="button"
            className={`ctrl-pill reopen-pill ${
              hasUrgentBanner
                ? 'alerting'
                : !display.dndEnabled && mailbox.unreadCount > 0
                  ? 'mail-alert'
                  : ''
            }`}
            onClick={() => {
              setIsCollapsed(false)
            }}
            title="TinyTree 다시 열기"
          >
            {reopenLabel}
          </button>
        </div>
      </main>
    )
  }

  const upcomingMeta = nextUpcomingSchedule
    ? getScheduleLabelMeta(nextUpcomingSchedule.label)
    : null
  const updatePill = getUpdatePillPresentation(autoUpdateState, display.dndEnabled)

  return (
    <main className={`overlay-root ${isElectron ? 'electron-mode' : 'web-preview-mode'}`}>
      <div className="overlay-stack">
        {showOnboarding && activePanel === 'none' && (
          <OnboardingCard
            isMac={isMac}
            autoLaunch={isElectron ? autoLaunch : undefined}
            onToggleAutoLaunch={isElectron ? handleToggleAutoLaunch : undefined}
            onDismiss={dismissOnboarding}
          />
        )}

        {activePanel === 'mailbox' && (
          <MailboxPopover
            profile={mailbox.profile}
            letters={mailbox.letters}
            sentLetters={mailbox.sentLetters}
            unreadCount={mailbox.unreadCount}
            connected={mailbox.connected}
            onUpdateProfile={mailbox.updateProfile}
            onSendLetter={mailbox.sendLetter}
            onEditSentLetter={mailbox.editSentLetter}
            onDeleteSentLetter={mailbox.deleteSentLetter}
            onSendAnonymousCheer={mailbox.sendAnonymousCheer}
            onMarkRead={mailbox.markAsRead}
            onToggleArchive={mailbox.toggleArchiveLetter}
            onClearRead={mailbox.clearReadLetters}
            onDeleteLetter={mailbox.deleteLetter}
            onClose={() => setActivePanel('none')}
          />
        )}

        {activePanel === 'decor' && (
          <DecorSchedulePopover
            now={now}
            decorSchedule={decorSchedule}
            decorationProgress={snapshot.decorationProgress}
            elvesWorking={snapshot.elvesWorking}
            themeIcon={themePack.icon}
            dday={dday}
            wellness={wellness}
            display={display}
            dailySummary={dailySummary}
            onUpdateDecorSchedule={updateDecorSchedule}
            onUpdateDday={updateDday}
            onUpdateWellness={updateWellness}
            onUpdateDisplay={updateDisplay}
            onClose={() => setActivePanel('none')}
          />
        )}

        {activePanel === 'todos' && (
          <TodoPopover
            todos={todos}
            onAddTodo={handleAddTodo}
            onToggleTodo={handleToggleTodo}
            onDeleteTodo={handleDeleteTodo}
            onClearDoneTodos={handleClearDoneTodos}
            onClose={() => setActivePanel('none')}
          />
        )}

        {activePanel === 'schedules' && (
          <SchedulePopover
            now={now}
            initialTab={scheduleTab}
            schedules={allSchedules}
            imminentIds={imminentIds}
            pomodoro={pomodoro}
            calendarSync={calendarSyncState}
            onSaveCalendarUrl={saveCalendarUrl}
            onSyncCalendarNow={() => void syncGoogleCalendar({ manual: true })}
            onGoogleSignIn={() => void handleGoogleSignIn()}
            onCancelGoogleSignIn={handleCancelGoogleSignIn}
            onGoogleSignOut={() => void handleGoogleSignOut()}
            onAdd={handleAddSchedule}
            onUpdate={handleUpdateSchedule}
            onAcknowledge={handleAcknowledge}
            onDelete={handleDeleteSchedule}
            onClose={() => setActivePanel('none')}
          />
        )}

        <div
          className={`scene-stage ${
            sceneHovered ||
            controlsHovered ||
            activePanel !== 'none' ||
            hasUrgentBanner ||
            (!display.dndEnabled && mailbox.unreadCount > 0) ||
            display.dndEnabled ||
            Boolean(updatePill)
              ? 'controls-visible'
              : ''
          }`}
          style={{ opacity: display.opacity }}
        >
          {hoverBubble && (
            <div
              className={`speech-bubble ${hoverBubble.kind}`}
              onClick={() => {
                if (
                  (hoverBubble.kind === 'urgent' || hoverBubble.kind === 'wellness') &&
                  hoverBubble.action
                ) {
                  hoverBubble.action()
                }
              }}
              onMouseEnter={enterInteractiveUi}
              onMouseLeave={leaveInteractiveUi}
              role={
                hoverBubble.kind === 'urgent' || hoverBubble.kind === 'wellness'
                  ? 'button'
                  : undefined
              }
            >
              <span>{hoverBubble.text}</span>
              {(hoverBubble.kind === 'urgent' || hoverBubble.kind === 'wellness') && (
                <span className="ack-pill">{hoverBubble.ackLabel}</span>
              )}
            </div>
          )}

          {/* Subtle D-Day pill perched cleanly on the top-left */}
          {!display.dndEnabled && dday.enabled && activePanel !== 'decor' && (() => {
            const allDdays =
              Array.isArray(dday.items) && dday.items.length > 0
                ? dday.items
                : dday.targetDate
                  ? [{ id: 'dday-default', title: dday.title, targetDate: dday.targetDate }]
                  : []
            const pinned = allDdays.find((it) => it.id === dday.pinnedId) ?? allDdays[0]
            if (!pinned) return null
            const info = computeDdayLabel(now, pinned.targetDate)
            if (!info) return null
            const extraCount = Math.max(0, allDdays.length - 1)
            const tooltipLines = allDdays.map((it) => {
              const li = computeDdayLabel(now, it.targetDate)
              return `${it.title} ${li ? li.badgeText : it.targetDate}`
            })
            return (
              <button
                type="button"
                className="dday-pill"
                onClick={() => togglePanel('decor')}
                onMouseEnter={enterInteractiveUi}
                onMouseLeave={leaveInteractiveUi}
                title={`${tooltipLines.join(' · ')} — 클릭해서 D-Day 추가/관리`}
              >
                <span>{pinned.title}</span>
                <span className="dday-pill-count">{info.badgeText}</span>
                {extraCount > 0 && <span className="dday-pill-extra">+{extraCount}</span>}
              </button>
            )
          })()}

          {/* Compact "열기" button perched right above the blinking mailbox envelope */}
          {!display.dndEnabled && mailbox.unreadCount > 0 && activePanel !== 'mailbox' && (
            <button
              type="button"
              className="mailbox-open-btn"
              onClick={() => setActivePanel('mailbox')}
              onMouseEnter={enterInteractiveUi}
              onMouseLeave={leaveInteractiveUi}
              title={`새 편지 ${mailbox.unreadCount}통 읽기`}
            >
              열기
            </button>
          )}

          {/* Live silent Pomodoro countdown pill perched above the streetlamp clock */}
          {showPomodoroPill && (
            <button
              type="button"
              className={`pomodoro-pill ${pomodoro.phase} ${pomodoro.status === 'paused' ? 'paused' : ''}`}
              onClick={() => openSchedulePanel('pomodoro')}
              onMouseEnter={enterInteractiveUi}
              onMouseLeave={leaveInteractiveUi}
              title={
                pomodoro.status === 'paused'
                  ? '집중 타이머 일시정지됨 (클릭해서 열기)'
                  : '집중 타이머 진행 중 (클릭해서 열기)'
              }
            >
              <span>{pomodoro.phase === 'focus' ? '🍅' : '☕'}</span>
              <span>{formatCountdownSeconds(pomodoro.remainingSeconds)}</span>
            </button>
          )}

          {/* Compact upcoming schedule teaser perched above the streetlamp clock */}
          {!display.dndEnabled &&
            nextUpcomingSchedule &&
            upcomingMeta &&
            activePanel !== 'schedules' && (
              <button
                type="button"
                className={`upcoming-pill ${showPomodoroPill ? 'shifted' : ''}`}
                style={{ borderColor: upcomingMeta.color }}
                onClick={() => openSchedulePanel('schedules')}
                onMouseEnter={enterInteractiveUi}
                onMouseLeave={leaveInteractiveUi}
                title={`${formatClock(new Date(nextUpcomingSchedule.dueAt))} [${upcomingMeta.text}] ${nextUpcomingSchedule.title}`}
              >
                <span
                  className="upcoming-dot"
                  style={{ backgroundColor: upcomingMeta.color }}
                />
                <span className="upcoming-time">
                  {formatClock(new Date(nextUpcomingSchedule.dueAt))}
                </span>
                <span className="upcoming-title">{nextUpcomingSchedule.title}</span>
              </button>
            )}

          <canvas
            ref={canvasRef}
            width={PIXEL_WIDTH}
            height={PIXEL_HEIGHT}
            style={{
              width: Math.round(PIXEL_WIDTH * PIXEL_SCALE * display.scale),
              height: Math.round(PIXEL_HEIGHT * PIXEL_SCALE * display.scale)
            }}
            className={`pixel-canvas ${isCanvasClickable ? 'clickable' : ''}`}
            onMouseMove={handleCanvasMouseMove}
            onMouseLeave={handleCanvasMouseLeave}
            onClick={handleCanvasClick}
          />

          <div
            className="floating-controls"
            onMouseEnter={enterInteractiveUi}
            onMouseLeave={leaveInteractiveUi}
          >
            <button
              type="button"
              className="ctrl-pill drag-handle"
              onMouseDown={isElectron ? handleDragStart : undefined}
              title={
                isElectron
                  ? '드래그하여 위치 이동'
                  : '드래그하여 위치 이동 (데스크톱 앱에서 동작)'
              }
              aria-label="드래그하여 위치 이동"
            >
              <svg
                className="move-icon"
                viewBox="0 0 16 16"
                width="12"
                height="12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M8 1.5v13M1.5 8h13" />
                <path d="M5.7 3.8 8 1.5l2.3 2.3" />
                <path d="M5.7 12.2 8 14.5l2.3-2.3" />
                <path d="M3.8 5.7 1.5 8l2.3 2.3" />
                <path d="M12.2 5.7 14.5 8l-2.3 2.3" />
              </svg>
            </button>
            <button
              type="button"
              className="ctrl-pill"
              onClick={cycleTheme}
              title={`테마 전환 (현재: ${themePack.name})`}
            >
              {themePack.icon}
            </button>
            <button
              type="button"
              className={`ctrl-pill ${activePanel === 'mailbox' ? 'active' : ''} ${
                !display.dndEnabled && mailbox.unreadCount > 0 ? 'mail-alert' : ''
              }`}
              onClick={() => togglePanel('mailbox')}
              title="우체통 열기"
            >
              📮 {mailbox.unreadCount > 0 ? mailbox.unreadCount : ''}
            </button>
            <button
              type="button"
              className={`ctrl-pill ${activePanel === 'todos' ? 'active' : ''}`}
              onClick={() => togglePanel('todos')}
              title="할 일 게시판 열기"
            >
              📋 {todoPendingCount > 0 ? todoPendingCount : ''}
            </button>
            <button
              type="button"
              className={`ctrl-pill ${activePanel === 'schedules' ? 'active' : ''} ${
                !display.dndEnabled && urgentItem ? 'alerting' : ''
              }`}
              onClick={() => togglePanel('schedules')}
              title="일정 관리"
            >
              📅 {allSchedules.length > 0 ? allSchedules.length : ''}
            </button>
            <button
              type="button"
              className={`ctrl-pill ${display.dndEnabled ? 'dnd-active' : ''}`}
              onClick={toggleDnd}
              title={
                display.dndEnabled
                  ? '방해금지(회의) 모드 켜짐 — 클릭해서 해제 (Ctrl+Shift+D)'
                  : '방해금지(회의) 모드 켜기 (Ctrl+Shift+D)'
              }
            >
              {display.dndEnabled ? '🔕 회의중' : '🔕'}
            </button>
            <span className="ctrl-pill clock-pill" title="현재 시각">
              {snapshot.clockLabel}
            </span>
            {updatePill &&
              (updatePill.kind === 'downloading' ? (
                <span className="ctrl-pill update-pill downloading" title={updatePill.title}>
                  {updatePill.label}
                </span>
              ) : (
                <button
                  type="button"
                  className={`ctrl-pill update-pill ${updatePill.kind === 'ready' ? 'ready' : ''}`}
                  onClick={() => {
                    if (updatePill.kind === 'ready') {
                      window.tinytree?.installDownloadedUpdate()
                    } else if (autoUpdateState?.releaseUrl) {
                      window.tinytree?.openExternalUrl(autoUpdateState.releaseUrl)
                    }
                  }}
                  title={updatePill.title}
                >
                  {updatePill.label}
                </button>
              ))}
            <button
              type="button"
              className="ctrl-pill"
              onClick={() => {
                cancelHideTimer()
                controlsHoveredRef.current = false
                sceneHoveredRef.current = false
                setControlsHovered(false)
                setSceneHovered(false)
                setActivePanel('none')
                setIsCollapsed(true)
                setClickThrough(true)
              }}
              title="트리 접기 (열기 버튼으로 다시 표시 · 완전 숨김은 Ctrl+Shift+T)"
            >
              🙈
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}
