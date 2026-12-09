import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent
} from 'react'
import {
  DEFAULT_CONFIG,
  evaluateScene,
  formatClock,
  formatScheduleCountdown,
  generateDailySantaWindows,
  hashSeed,
  resolveThemeId
} from '@shared/timeEngine'
import type { DecorSchedule, ScheduleItem, ThemePreference } from '@shared/types'
import { DecorSchedulePopover } from './components/DecorSchedulePopover'
import { MailboxPopover } from './components/MailboxPopover'
import { getScheduleLabelMeta, SchedulePopover } from './components/SchedulePopover'
import { useMailbox } from './hooks/useMailbox'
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

const DEFAULT_DECOR_SCHEDULE: DecorSchedule = {
  startHour: DEFAULT_CONFIG.elfWorkStartHour,
  startMinute: 0,
  endHour: DEFAULT_CONFIG.elfWorkEndHour,
  endMinute: 0
}

type ActivePanel = 'none' | 'schedules' | 'mailbox' | 'decor'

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
  const hideTimerRef = useRef<number | null>(null)
  const controlsHoveredRef = useRef(false)

  const [now, setNow] = useState<Date>(() => new Date())
  const [themePref, setThemePref] = useState<ThemePreference>(() => loadThemePreference())
  const [decorSchedule, setDecorSchedule] = useState<DecorSchedule>(() => loadDecorSchedule())
  const [schedules, setSchedules] = useState<ScheduleItem[]>([])
  const [activePanel, setActivePanel] = useState<ActivePanel>('none')
  const [hoverZone, setHoverZone] = useState<HoverZone>('none')
  const [sceneHovered, setSceneHovered] = useState(false)
  const [controlsHovered, setControlsHovered] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(false)

  const mailbox = useMailbox()
  const isElectron = Boolean(window.tinytree)

  const togglePanel = useCallback((panel: Exclude<ActivePanel, 'none'>) => {
    setIsCollapsed(false)
    setActivePanel((prev) => (prev === panel ? 'none' : panel))
  }, [])

  const updateThemePref = useCallback((next: ThemePreference) => {
    setThemePref(next)
    try {
      window.localStorage.setItem(LOCAL_THEME_KEY, next)
    } catch {
      // ignore
    }
  }, [])

  const updateDecorSchedule = useCallback((next: DecorSchedule) => {
    setDecorSchedule(next)
    try {
      window.localStorage.setItem(LOCAL_DECOR_SCHEDULE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }, [])

  const cycleTheme = useCallback(() => {
    const next: ThemePreference = themePref === 'spring' ? 'xmas' : 'spring'
    updateThemePref(next)
  }, [themePref, updateThemePref])

  // Hydrate schedules from Electron JSON store or browser localStorage
  useEffect(() => {
    let mounted = true
    const load = async (): Promise<void> => {
      if (window.tinytree) {
        const items = await window.tinytree.getSchedules()
        if (mounted) setSchedules(items)
      } else {
        setSchedules(loadLocalSchedules())
      }
    }
    void load()
    return () => {
      mounted = false
    }
  }, [])

  // Subscribe to tray menu toggles
  useEffect(() => {
    if (!window.tinytree) return
    const offSchedules = window.tinytree.onToggleSchedules(() => togglePanel('schedules'))
    const offMailbox = window.tinytree.onToggleMailbox(() => togglePanel('mailbox'))
    const offExpand = window.tinytree.onExpandOverlay(() => setIsCollapsed(false))
    return () => {
      offSchedules()
      offMailbox()
      offExpand()
    }
  }, [togglePanel])

  // Tick live clock once per second
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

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
    () => evaluateScene(now, schedules, dailyConfig),
    [dailyConfig, now, schedules]
  )

  const imminentIds = useMemo(
    () => new Set(snapshot.imminentSchedules.map((s) => s.id)),
    [snapshot.imminentSchedules]
  )

  // Next upcoming (unacknowledged, not yet passed) schedule to preview above Rudolph
  const nextUpcomingSchedule = useMemo(() => {
    const nowMs = now.getTime()
    return (
      schedules
        .filter((item) => {
          if (item.acknowledged) return false
          const dueMs = new Date(item.dueAt).getTime()
          return !Number.isNaN(dueMs) && dueMs >= nowMs - 60_000
        })
        .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())[0] ?? null
    )
  }, [now, schedules])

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

  const handleAcknowledge = useCallback(
    (id: string) => {
      persistSchedules(
        schedules.map((item) => (item.id === id ? { ...item, acknowledged: true } : item))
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

  // Electron click-through helper
  const setClickThrough = useCallback((ignore: boolean) => {
    if (!window.tinytree) return
    if (ignoreMouseRef.current === ignore) return
    ignoreMouseRef.current = ignore
    window.tinytree.setIgnoreMouseEvents(ignore)
  }, [])

  useEffect(() => {
    if (activePanel !== 'none') {
      setClickThrough(false)
    }
  }, [activePanel, setClickThrough])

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
          snapshot,
          particles: particlesRef.current,
          elapsedMs,
          hoverZone,
          unreadLetterCount: mailbox.unreadCount,
          weatherAlpha
        })
      }
      rafId = window.requestAnimationFrame(loop)
    }

    rafId = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(rafId)
  }, [hoverZone, isCollapsed, mailbox.unreadCount, snapshot, themePack])

  const cancelHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  const scheduleHideControls = useCallback(() => {
    cancelHideTimer()
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null
      if (controlsHoveredRef.current || dragOriginRef.current) return
      setSceneHovered(false)
      if (activePanel === 'none') {
        setClickThrough(true)
      }
    }, 500)
  }, [activePanel, cancelHideTimer, setClickThrough])

  useEffect(() => {
    return () => cancelHideTimer()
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
    const inControlsBridge = (sceneHovered || controlsHovered) && py >= 106 && px >= 12 && px <= 148

    setHoverZone(opaque ? zone : 'none')

    if (opaque || inControlsBridge) {
      cancelHideTimer()
      setSceneHovered(true)
      if (!dragOriginRef.current) {
        setClickThrough(false)
      }
    } else if (activePanel === 'none' && !dragOriginRef.current && !controlsHoveredRef.current) {
      scheduleHideControls()
    }
  }

  const handleCanvasMouseLeave = (): void => {
    setHoverZone('none')
    if (activePanel === 'none' && !dragOriginRef.current) {
      scheduleHideControls()
    }
  }

  const handleCanvasClick = (): void => {
    if (hoverZone === 'mailbox') {
      togglePanel('mailbox')
    } else if (hoverZone === 'clock') {
      togglePanel('schedules')
    } else if (hoverZone === 'tree') {
      togglePanel('decor')
    }
  }

  const handleDragStart = (e: ReactMouseEvent<HTMLButtonElement>): void => {
    if (!window.tinytree) return
    dragOriginRef.current = { x: e.screenX, y: e.screenY }
    setClickThrough(false)

    const onMove = (ev: MouseEvent): void => {
      if (!dragOriginRef.current || !window.tinytree) return
      const dx = ev.screenX - dragOriginRef.current.x
      const dy = ev.screenY - dragOriginRef.current.y
      dragOriginRef.current = { x: ev.screenX, y: ev.screenY }
      window.tinytree.moveOverlayBy(dx, dy)
    }

    const onUp = (): void => {
      dragOriginRef.current = null
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const urgentItem = snapshot.imminentSchedules[0]

  const hoverBubble = useMemo(() => {
    if (urgentItem) {
      const lbl = getScheduleLabelMeta(urgentItem.label).text
      return {
        kind: 'urgent' as const,
        text: `🎆 [${lbl}] ${urgentItem.title} · ${formatScheduleCountdown(now, urgentItem.dueAt)}`,
        actionId: urgentItem.id
      }
    }
    if (hoverZone === 'mailbox') {
      return { kind: 'hint' as const, text: '📮 우체통 열기 / 편지 쓰기' }
    }
    if (hoverZone === 'clock') {
      return { kind: 'hint' as const, text: '🕰️ 가로등 시계 · 클릭해서 일정 등록' }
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
    hoverZone,
    now,
    snapshot.decorationProgress,
    snapshot.elvesWorking,
    themePack,
    urgentItem
  ])

  const isCanvasClickable =
    hoverZone === 'mailbox' || hoverZone === 'clock' || hoverZone === 'tree'

  if (isCollapsed) {
    const reopenLabel = urgentItem
      ? '🎆 열기'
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
              urgentItem ? 'alerting' : mailbox.unreadCount > 0 ? 'mail-alert' : ''
            }`}
            onClick={() => {
              setIsCollapsed(false)
              setClickThrough(false)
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

  return (
    <main
      className={`overlay-root ${isElectron ? 'electron-mode' : 'web-preview-mode'}`}
      onMouseEnter={() => {
        if (activePanel !== 'none') setClickThrough(false)
      }}
    >
      <div className="overlay-stack">
        {activePanel === 'mailbox' && (
          <MailboxPopover
            profile={mailbox.profile}
            letters={mailbox.letters}
            unreadCount={mailbox.unreadCount}
            connected={mailbox.connected}
            onUpdateProfile={mailbox.updateProfile}
            onSendLetter={mailbox.sendLetter}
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
            decorSchedule={decorSchedule}
            decorationProgress={snapshot.decorationProgress}
            elvesWorking={snapshot.elvesWorking}
            themeIcon={themePack.icon}
            onUpdateDecorSchedule={updateDecorSchedule}
            onClose={() => setActivePanel('none')}
          />
        )}

        {activePanel === 'schedules' && (
          <SchedulePopover
            now={now}
            schedules={schedules}
            imminentIds={imminentIds}
            onAdd={handleAddSchedule}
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
            Boolean(urgentItem) ||
            mailbox.unreadCount > 0
              ? 'controls-visible'
              : ''
          }`}
        >
          {hoverBubble && (
            <div
              className={`speech-bubble ${hoverBubble.kind}`}
              onClick={() => {
                if (hoverBubble.kind === 'urgent' && hoverBubble.actionId) {
                  handleAcknowledge(hoverBubble.actionId)
                }
              }}
              onMouseEnter={enterInteractiveUi}
              onMouseLeave={leaveInteractiveUi}
              role={hoverBubble.kind === 'urgent' ? 'button' : undefined}
            >
              <span>{hoverBubble.text}</span>
              {hoverBubble.kind === 'urgent' && <span className="ack-pill">확인</span>}
            </div>
          )}

          {/* Compact "열기" button perched right above the blinking mailbox envelope */}
          {mailbox.unreadCount > 0 && activePanel !== 'mailbox' && (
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

          {/* Compact upcoming schedule teaser perched above Rudolph on the right */}
          {nextUpcomingSchedule && upcomingMeta && activePanel !== 'schedules' && (
            <button
              type="button"
              className="upcoming-pill"
              style={{ borderColor: upcomingMeta.color }}
              onClick={() => setActivePanel('schedules')}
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
              width: PIXEL_WIDTH * PIXEL_SCALE,
              height: PIXEL_HEIGHT * PIXEL_SCALE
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
            {isElectron && (
              <>
                <button
                  type="button"
                  className="ctrl-pill drag-handle"
                  onMouseDown={handleDragStart}
                  title="드래그하여 위치 이동"
                >
                  ⋮⋮
                </button>
                <button
                  type="button"
                  className="ctrl-pill"
                  onClick={() => window.tinytree?.moveToNextDisplay()}
                  title="다음 모니터로 이동 (듀얼 모니터)"
                >
                  🖥
                </button>
              </>
            )}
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
                mailbox.unreadCount > 0 ? 'mail-alert' : ''
              }`}
              onClick={() => togglePanel('mailbox')}
              title="우체통 열기"
            >
              📮 {mailbox.unreadCount > 0 ? mailbox.unreadCount : ''}
            </button>
            <button
              type="button"
              className={`ctrl-pill ${activePanel === 'schedules' ? 'active' : ''} ${
                urgentItem ? 'alerting' : ''
              }`}
              onClick={() => togglePanel('schedules')}
              title="일정 관리"
            >
              📅 {schedules.length > 0 ? schedules.length : ''}
            </button>
            <span className="ctrl-pill clock-pill" title="현재 시각">
              {snapshot.clockLabel}
            </span>
            <button
              type="button"
              className="ctrl-pill"
              onClick={() => {
                cancelHideTimer()
                controlsHoveredRef.current = false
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
