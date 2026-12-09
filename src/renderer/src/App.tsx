import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent
} from 'react'
import { evaluateScene, formatScheduleCountdown } from '@shared/timeEngine'
import type { ScheduleItem } from '@shared/types'
import { MailboxPopover } from './components/MailboxPopover'
import { SchedulePopover } from './components/SchedulePopover'
import { useMailbox } from './hooks/useMailbox'
import {
  createSnowflakes,
  createSnowWeather,
  getHoverZone,
  isOpaquePixel,
  PIXEL_HEIGHT,
  PIXEL_SCALE,
  PIXEL_WIDTH,
  renderTinyTreeScene,
  stepSnowWeather,
  type HoverZone
} from './pixelArt/sceneRenderer'

const LOCAL_STORAGE_KEY = 'tinytree:schedules'

interface TimePreset {
  label: string
  minutes: number | null
}

const TIME_PRESETS: readonly TimePreset[] = [
  { label: '실시간', minutes: null },
  { label: '09:00', minutes: 9 * 60 },
  { label: '11:00 🎅', minutes: 11 * 60 + 4 },
  { label: '13:30', minutes: 13 * 60 + 30 },
  { label: '17:00 🎅', minutes: 17 * 60 + 4 },
  { label: '18:00 ✨', minutes: 18 * 60 },
  { label: '22:00 ❄️', minutes: 22 * 60 }
]

type ActivePanel = 'none' | 'schedules' | 'mailbox' | 'time'

function makeDateAtMinutes(base: Date, minutes: number | null): Date {
  if (minutes === null) return base
  const d = new Date(base)
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return d
}

function loadLocalSchedules(): ScheduleItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ScheduleItem[]) : []
  } catch {
    return []
  }
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const flakesRef = useRef(createSnowflakes())
  const snowWeatherRef = useRef(createSnowWeather())
  const startMsRef = useRef<number | null>(null)
  const ignoreMouseRef = useRef<boolean | null>(null)
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null)

  const [realNow, setRealNow] = useState<Date>(() => new Date())
  const [simulatedMinutes, setSimulatedMinutes] = useState<number | null>(null)
  const [schedules, setSchedules] = useState<ScheduleItem[]>([])
  const [activePanel, setActivePanel] = useState<ActivePanel>('none')
  const [hoverZone, setHoverZone] = useState<HoverZone>('none')
  const [sceneHovered, setSceneHovered] = useState(false)

  const mailbox = useMailbox()
  const isElectron = Boolean(window.tinytree)

  const togglePanel = useCallback((panel: Exclude<ActivePanel, 'none'>) => {
    setActivePanel((prev) => (prev === panel ? 'none' : panel))
  }, [])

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

  const snapshot = useMemo(
    () => evaluateScene(effectiveNow, schedules),
    [effectiveNow, schedules]
  )

  const imminentIds = useMemo(
    () => new Set(snapshot.imminentSchedules.map((s) => s.id)),
    [snapshot.imminentSchedules]
  )

  const persistSchedules = useCallback((next: ScheduleItem[]) => {
    setSchedules(next)
    if (window.tinytree) {
      void window.tinytree.saveSchedules(next)
    } else {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next))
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

  // Animation loop
  useEffect(() => {
    let rafId = 0
    if (startMsRef.current === null) {
      startMsRef.current = performance.now()
    }

    const loop = (nowMs: number): void => {
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d', { willReadFrequently: true })
      const elapsedMs = nowMs - (startMsRef.current ?? nowMs)
      const weatherAlpha = stepSnowWeather(snowWeatherRef.current, elapsedMs)
      if (ctx) {
        renderTinyTreeScene(
          ctx,
          snapshot,
          flakesRef.current,
          elapsedMs,
          hoverZone,
          mailbox.unreadCount,
          weatherAlpha
        )
      }
      rafId = window.requestAnimationFrame(loop)
    }

    rafId = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(rafId)
  }, [hoverZone, mailbox.unreadCount, snapshot])

  const handleCanvasMouseMove = (e: ReactMouseEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * PIXEL_WIDTH
    const py = ((e.clientY - rect.top) / rect.height) * PIXEL_HEIGHT

    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const opaque = ctx ? isOpaquePixel(ctx, px, py) : false
    const zone = getHoverZone(px, py, snapshot.santaPresent)

    setHoverZone(opaque ? zone : 'none')
    setSceneHovered(opaque)

    if (activePanel === 'none' && !dragOriginRef.current) {
      setClickThrough(!opaque)
    }
  }

  const handleCanvasMouseLeave = (): void => {
    setHoverZone('none')
    setSceneHovered(false)
    if (activePanel === 'none' && !dragOriginRef.current) {
      setClickThrough(true)
    }
  }

  const handleCanvasClick = (): void => {
    if (hoverZone === 'mailbox') {
      togglePanel('mailbox')
    } else if (hoverZone === 'gifts' || hoverZone === 'tree') {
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
      return {
        kind: 'urgent' as const,
        text: `⏰ ${urgentItem.title} · ${formatScheduleCountdown(effectiveNow, urgentItem.dueAt)}`,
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
        text: '🎅 호호호! 산타가 찾아왔어요!'
      }
    }
    if (hoverZone === 'mailbox') {
      return { kind: 'hint' as const, text: '📮 우체통 열기 / 편지 쓰기' }
    }
    if (hoverZone === 'gifts') {
      return { kind: 'hint' as const, text: '🎁 클릭해서 일정 열기' }
    }
    if (hoverZone === 'rudolph') {
      return { kind: 'hint' as const, text: '🦌 반짝반짝 루돌프 코!' }
    }
    if (hoverZone === 'snowman') {
      return { kind: 'hint' as const, text: '⛄ 눈사람이 인사해요!' }
    }
    if (hoverZone === 'tree') {
      const pct = Math.round(snapshot.decorationProgress * 100)
      return {
        kind: 'hint' as const,
        text: snapshot.elvesWorking
          ? `🎄 엘프 꾸미기 ${pct}% (09~18시)`
          : pct >= 100
            ? '🎄 오늘 트리 완성! (18시 퇴근 완료)'
            : '🎄 9시부터 엘프들이 꾸밀 예정이에요'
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
    urgentItem
  ])

  const isCanvasClickable =
    hoverZone === 'mailbox' || hoverZone === 'gifts' || hoverZone === 'tree'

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
          <section className="time-sim-panel" aria-label="시간 시뮬레이터">
            <div className="time-sim-header">
              <span>⏱ 시간 미리보기 · {snapshot.clockLabel}</span>
              <span>트리 {Math.round(snapshot.decorationProgress * 100)}%</span>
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
              {TIME_PRESETS.map((p) => (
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
              onMouseEnter={() => setClickThrough(false)}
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
            onMouseEnter={() => setClickThrough(false)}
          >
            {isElectron && (
              <button
                type="button"
                className="ctrl-pill drag-handle"
                onMouseDown={handleDragStart}
                title="드래그하여 위치 이동"
              >
                ⋮⋮
              </button>
            )}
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
              title="시간 시뮬레이터"
            >
              ⏱ {snapshot.clockLabel}
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}
