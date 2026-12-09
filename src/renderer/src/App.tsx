import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent
} from 'react'
import { evaluateScene, formatScheduleCountdown, resolveThemeId } from '@shared/timeEngine'
import type { ScheduleItem, ThemePreference } from '@shared/types'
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
  THEME_LIST,
  type HoverZone
} from './themes'

const LOCAL_SCHEDULES_KEY = 'tinytree:schedules'
const LOCAL_THEME_KEY = 'tinytree:theme'

type ActivePanel = 'none' | 'schedules' | 'mailbox' | 'time'

function makeDateAtMinutes(base: Date, minutes: number | null): Date {
  if (minutes === null) return base
  const d = new Date(base)
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return d
}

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

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const particlesRef = useRef(createWeatherParticles())
  const weatherStateRef = useRef(createWeatherState())
  const startMsRef = useRef<number | null>(null)
  const ignoreMouseRef = useRef<boolean | null>(null)
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  const controlsHoveredRef = useRef(false)

  const [realNow, setRealNow] = useState<Date>(() => new Date())
  const [simulatedMinutes, setSimulatedMinutes] = useState<number | null>(null)
  const [themePref, setThemePref] = useState<ThemePreference>(() => loadThemePreference())
  const [schedules, setSchedules] = useState<ScheduleItem[]>([])
  const [activePanel, setActivePanel] = useState<ActivePanel>('none')
  const [hoverZone, setHoverZone] = useState<HoverZone>('none')
  const [sceneHovered, setSceneHovered] = useState(false)
  const [controlsHovered, setControlsHovered] = useState(false)

  const mailbox = useMailbox()
  const isElectron = Boolean(window.tinytree)

  const togglePanel = useCallback((panel: Exclude<ActivePanel, 'none'>) => {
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

  const cycleTheme = useCallback(() => {
    const order: ThemePreference[] = ['auto', 'xmas', 'spring']
    const nextIdx = (order.indexOf(themePref) + 1) % order.length
    updateThemePref(order[nextIdx])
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
    return () => {
      offSchedules()
      offMailbox()
    }
  }, [togglePanel])

  // Tick live clock once per second
  useEffect(() => {
    const timer = window.setInterval(() => {
      setRealNow(new Date())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  const effectiveNow = useMemo(
    () => makeDateAtMinutes(realNow, simulatedMinutes),
    [realNow, simulatedMinutes]
  )

  const activeThemeId = useMemo(
    () => resolveThemeId(themePref, effectiveNow),
    [effectiveNow, themePref]
  )

  const themePack = useMemo(() => getThemePack(activeThemeId), [activeThemeId])

  const snapshot = useMemo(
    () => evaluateScene(effectiveNow, schedules),
    [effectiveNow, schedules]
  )

  const imminentIds = useMemo(
    () => new Set(snapshot.imminentSchedules.map((s) => s.id)),
    [snapshot.imminentSchedules]
  )

  const timePresets = useMemo(
    () => [
      { label: '실시간', minutes: null },
      { label: '09:00', minutes: 9 * 60 },
      { label: themePack.labels.preset11Label, minutes: 11 * 60 + 4 },
      { label: '13:30', minutes: 13 * 60 + 30 },
      { label: themePack.labels.preset17Label, minutes: 17 * 60 + 4 },
      { label: '18:00 ✨', minutes: 18 * 60 },
      { label: themePack.labels.preset22Label, minutes: 22 * 60 }
    ],
    [themePack]
  )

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
  }, [hoverZone, mailbox.unreadCount, snapshot, themePack])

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

  const handleCanvasMouseMove = (e: ReactMouseEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * PIXEL_WIDTH
    const py = ((e.clientY - rect.top) / rect.height) * PIXEL_HEIGHT

    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const opaque = ctx ? isOpaquePixel(ctx, px, py) : false
    const zone = themePack.getHoverZone(px, py, snapshot.santaPresent)
    // Treat the narrow band just beneath the snow mound as a bridge to floating controls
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
    } else if (hoverZone === 'props' || hoverZone === 'tree') {
      togglePanel('schedules')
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
        text: `⏰ [${lbl}] ${urgentItem.title} · ${formatScheduleCountdown(effectiveNow, urgentItem.dueAt)}`,
        actionId: urgentItem.id
      }
    }
    if (mailbox.unreadCount > 0 && activePanel !== 'mailbox') {
      return {
        kind: 'mail' as const,
        text: `📮 새 편지 ${mailbox.unreadCount}통 도착! 클릭해서 읽기`
      }
    }
    if (snapshot.santaPresent) {
      return {
        kind: 'santa' as const,
        text: themePack.labels.rareVisitorBubble
      }
    }
    if (hoverZone === 'mailbox') {
      return { kind: 'hint' as const, text: '📮 우체통 열기 / 편지 쓰기' }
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
      return {
        kind: 'hint' as const,
        text: snapshot.elvesWorking
          ? themePack.labels.treeWorkingHint(pct)
          : pct >= 100
            ? themePack.labels.treeDoneHint
            : themePack.labels.treeBeforeWorkHint
      }
    }
    return null
  }, [
    activePanel,
    effectiveNow,
    hoverZone,
    mailbox.unreadCount,
    snapshot.decorationProgress,
    snapshot.elvesWorking,
    snapshot.santaPresent,
    themePack,
    urgentItem
  ])

  const isCanvasClickable =
    hoverZone === 'mailbox' || hoverZone === 'props' || hoverZone === 'tree'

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
            onMarkRead={mailbox.markAsRead}
            onDeleteLetter={mailbox.deleteLetter}
            onSimulateIncoming={mailbox.simulateIncomingLetter}
            onClose={() => setActivePanel('none')}
          />
        )}

        {activePanel === 'schedules' && (
          <SchedulePopover
            now={effectiveNow}
            schedules={schedules}
            imminentIds={imminentIds}
            onAdd={handleAddSchedule}
            onAcknowledge={handleAcknowledge}
            onDelete={handleDeleteSchedule}
            onClose={() => setActivePanel('none')}
          />
        )}

        {activePanel === 'time' && (
          <section className="time-sim-panel" aria-label="테마 및 시간 시뮬레이터">
            <div className="time-sim-header">
              <span>
                {themePack.icon} {themePack.name} · {snapshot.clockLabel}
              </span>
              <span>진행 {Math.round(snapshot.decorationProgress * 100)}%</span>
            </div>
            <div className="preset-row" style={{ marginBottom: 6 }}>
              <button
                type="button"
                className={`mini-btn ${themePref === 'auto' ? 'primary' : ''}`}
                onClick={() => updateThemePref('auto')}
              >
                자동 계절
              </button>
              {THEME_LIST.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  className={`mini-btn ${themePref === pack.id ? 'primary' : ''}`}
                  onClick={() => updateThemePref(pack.id)}
                >
                  {pack.icon} {pack.name}
                </button>
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={23 * 60 + 55}
              step={5}
              value={
                simulatedMinutes ??
                effectiveNow.getHours() * 60 + effectiveNow.getMinutes()
              }
              onChange={(e) => setSimulatedMinutes(Number(e.target.value))}
              className="time-slider"
            />
            <div className="preset-row">
              {timePresets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`mini-btn ${simulatedMinutes === p.minutes ? 'primary' : ''}`}
                  onClick={() => setSimulatedMinutes(p.minutes)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </section>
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
                } else if (hoverBubble.kind === 'mail') {
                  setActivePanel('mailbox')
                }
              }}
              onMouseEnter={() => {
                cancelHideTimer()
                controlsHoveredRef.current = true
                setControlsHovered(true)
                setClickThrough(false)
              }}
              onMouseLeave={() => {
                controlsHoveredRef.current = false
                setControlsHovered(false)
                scheduleHideControls()
              }}
              role={
                hoverBubble.kind === 'urgent' || hoverBubble.kind === 'mail'
                  ? 'button'
                  : undefined
              }
            >
              <span>{hoverBubble.text}</span>
              {hoverBubble.kind === 'urgent' && <span className="ack-pill">확인</span>}
              {hoverBubble.kind === 'mail' && <span className="ack-pill">열기</span>}
            </div>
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
            onMouseEnter={() => {
              cancelHideTimer()
              controlsHoveredRef.current = true
              setControlsHovered(true)
              setClickThrough(false)
            }}
            onMouseLeave={() => {
              controlsHoveredRef.current = false
              setControlsHovered(false)
              scheduleHideControls()
            }}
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
              title={`테마 전환 (현재: ${themePref === 'auto' ? '자동' : themePack.name})`}
            >
              {themePack.icon} {themePref === 'auto' ? '자동' : ''}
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
            <button
              type="button"
              className={`ctrl-pill ${
                activePanel === 'time' || simulatedMinutes !== null ? 'active' : ''
              }`}
              onClick={() => togglePanel('time')}
              title="테마 & 시간 시뮬레이터"
            >
              ⏱ {snapshot.clockLabel}
            </button>
            {isElectron && (
              <button
                type="button"
                className="ctrl-pill"
                onClick={() => window.tinytree?.hideOverlay()}
                title="트리 숨기기 (Ctrl+Shift+T 또는 트레이에서 다시 열기)"
              >
                🙈
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
