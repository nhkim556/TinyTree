import { useState, type FormEvent } from 'react'
import { formatClock, formatScheduleCountdown } from '@shared/timeEngine'
import type { DecorSchedule, ScheduleItem, ScheduleLabel } from '@shared/types'

interface SchedulePopoverProps {
  now: Date
  schedules: ScheduleItem[]
  imminentIds: Set<string>
  decorSchedule: DecorSchedule
  onUpdateDecorSchedule: (next: DecorSchedule) => void
  onAdd: (item: ScheduleItem) => void
  onAcknowledge: (id: string) => void
  onDelete: (id: string) => void
  onClose: () => void
}

const DECOR_PRESETS: ReadonlyArray<{ label: string; schedule: DecorSchedule }> = [
  { label: '8~17시', schedule: { startHour: 8, startMinute: 0, endHour: 17, endMinute: 0 } },
  { label: '9~18시', schedule: { startHour: 9, startMinute: 0, endHour: 18, endMinute: 0 } },
  { label: '10~19시', schedule: { startHour: 10, startMinute: 0, endHour: 19, endMinute: 0 } },
  { label: '13~22시', schedule: { startHour: 13, startMinute: 0, endHour: 22, endMinute: 0 } }
]

const HALF_HOUR_SLOTS = Array.from({ length: 49 }, (_, i) => ({
  totalMinutes: i * 30,
  hour: Math.floor((i * 30) / 60),
  minute: (i * 30) % 60,
  label: `${String(Math.floor((i * 30) / 60)).padStart(2, '0')}:${String((i * 30) % 60).padStart(2, '0')}`
}))

function formatDecorTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export const SCHEDULE_LABELS: ReadonlyArray<{
  id: ScheduleLabel
  text: string
  color: string
  bg: string
}> = [
  { id: 'work', text: '업무', color: '#86efac', bg: 'rgba(21, 128, 61, 0.35)' },
  { id: 'meeting', text: '회의', color: '#93c5fd', bg: 'rgba(29, 78, 216, 0.35)' },
  { id: 'personal', text: '개인', color: '#d8b4fe', bg: 'rgba(126, 34, 206, 0.35)' },
  { id: 'important', text: '중요', color: '#fca5a5', bg: 'rgba(185, 28, 28, 0.4)' }
]

export function getScheduleLabelMeta(label?: ScheduleLabel) {
  return SCHEDULE_LABELS.find((l) => l.id === label) ?? SCHEDULE_LABELS[0]
}

function getInitialParts(now: Date): { meridiem: 'AM' | 'PM'; hour12: number; minute: number } {
  const next = new Date(now.getTime() + 15 * 60_000)
  const h24 = next.getHours()
  const roundedMin = Math.floor(next.getMinutes() / 5) * 5
  const meridiem: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM'
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12
  return { meridiem, hour12, minute: roundedMin }
}

function to24Hour(meridiem: 'AM' | 'PM', hour12: number): number {
  if (meridiem === 'AM') return hour12 === 12 ? 0 : hour12
  return hour12 === 12 ? 12 : hour12 + 12
}

const HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const
const MINUTES_STEP = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const

export function SchedulePopover({
  now,
  schedules,
  imminentIds,
  decorSchedule,
  onUpdateDecorSchedule,
  onAdd,
  onAcknowledge,
  onDelete,
  onClose
}: SchedulePopoverProps) {
  const initial = getInitialParts(now)
  const [title, setTitle] = useState('')
  const [label, setLabel] = useState<ScheduleLabel>('work')
  const [meridiem, setMeridiem] = useState<'AM' | 'PM'>(initial.meridiem)
  const [hour12, setHour12] = useState<number>(initial.hour12)
  const [minute, setMinute] = useState<number>(initial.minute)
  const [timePicked, setTimePicked] = useState(false)
  const [showTimePicker, setShowTimePicker] = useState(false)
  const [showDecorSettings, setShowDecorSettings] = useState(false)
  const [alertMinutesBefore, setAlertMinutesBefore] = useState(10)

  const startTotalMin = decorSchedule.startHour * 60 + decorSchedule.startMinute
  const endTotalMin = decorSchedule.endHour * 60 + decorSchedule.endMinute

  const handleStartChange = (nextStartMin: number): void => {
    const safeEndMin = Math.max(nextStartMin + 30, endTotalMin)
    const clampedEnd = Math.min(24 * 60, safeEndMin)
    onUpdateDecorSchedule({
      startHour: Math.floor(nextStartMin / 60),
      startMinute: nextStartMin % 60,
      endHour: Math.floor(clampedEnd / 60),
      endMinute: clampedEnd % 60
    })
  }

  const handleEndChange = (nextEndMin: number): void => {
    const safeStartMin = Math.min(startTotalMin, nextEndMin - 30)
    const clampedStart = Math.max(0, safeStartMin)
    onUpdateDecorSchedule({
      startHour: Math.floor(clampedStart / 60),
      startMinute: clampedStart % 60,
      endHour: Math.floor(nextEndMin / 60),
      endMinute: nextEndMin % 60
    })
  }

  const formattedSelectedTime = `${meridiem === 'AM' ? '오전' : '오후'} ${hour12}:${String(
    minute
  ).padStart(2, '0')}`

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) return

    const due = new Date(now)
    due.setHours(to24Hour(meridiem, hour12), minute, 0, 0)

    onAdd({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: trimmed,
      dueAt: due.toISOString(),
      alertMinutesBefore,
      createdAt: now.toISOString(),
      label,
      acknowledged: false
    })
    setTitle('')
    setShowTimePicker(false)
  }

  const handleQuickTest = (): void => {
    const due = new Date(now.getTime() + 5 * 60_000)
    onAdd({
      id: `quick-${Date.now()}`,
      title: '깜짝 테스트 일정',
      dueAt: due.toISOString(),
      alertMinutesBefore: 10,
      createdAt: now.toISOString(),
      label: 'important',
      acknowledged: false
    })
  }

  const sorted = [...schedules].sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
  )

  return (
    <aside className="popover-panel" aria-label="TinyTree 일정 관리">
      <header className="popover-header">
        <span className="popover-title">🎄 일정 알림 ({schedules.length})</span>
        <div className="popover-header-actions">
          <button
            type="button"
            className="mini-btn accent"
            onClick={handleQuickTest}
            title="현재 시각 5분 뒤로 임박 알림 테스트"
          >
            ⚡5분 뒤 테스트
          </button>
          <button
            type="button"
            className={`mini-btn ${showDecorSettings ? 'primary' : ''}`}
            onClick={() => setShowDecorSettings((prev) => !prev)}
            title="나무 꾸미기 시간 설정"
          >
            ⚙
          </button>
          <button type="button" className="mini-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
      </header>

      {showDecorSettings && (
        <section className="decor-settings" aria-label="나무 꾸미기 시간 설정">
          <div className="decor-settings-head">
            <span>🧝 나무 꾸미기 시간</span>
            <span className="decor-range-badge">
              {formatDecorTime(decorSchedule.startHour, decorSchedule.startMinute)} ~{' '}
              {formatDecorTime(decorSchedule.endHour, decorSchedule.endMinute)}
            </span>
          </div>
          <div className="decor-time-row">
            <select
              className="pixel-select"
              aria-label="꾸미기 시작 시간"
              value={startTotalMin}
              onChange={(e) => handleStartChange(Number(e.target.value))}
            >
              {HALF_HOUR_SLOTS.slice(0, 48).map((slot) => (
                <option key={slot.totalMinutes} value={slot.totalMinutes}>
                  {slot.label}
                </option>
              ))}
            </select>
            <span className="decor-tilde">~</span>
            <select
              className="pixel-select"
              aria-label="꾸미기 종료 시간"
              value={endTotalMin}
              onChange={(e) => handleEndChange(Number(e.target.value))}
            >
              {HALF_HOUR_SLOTS.slice(1).map((slot) => (
                <option key={slot.totalMinutes} value={slot.totalMinutes}>
                  {slot.label}
                </option>
              ))}
            </select>
          </div>
          <div className="preset-row">
            {DECOR_PRESETS.map((preset) => {
              const isSelected =
                preset.schedule.startHour === decorSchedule.startHour &&
                preset.schedule.startMinute === decorSchedule.startMinute &&
                preset.schedule.endHour === decorSchedule.endHour &&
                preset.schedule.endMinute === decorSchedule.endMinute
              return (
                <button
                  key={preset.label}
                  type="button"
                  className={`mini-btn ${isSelected ? 'primary' : ''}`}
                  onClick={() => onUpdateDecorSchedule(preset.schedule)}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
          <p className="decor-hint">
            설정한 시간 동안 엘프가 트리를 꾸미고 선물 4개가 차례로 완성돼요.
          </p>
        </section>
      )}

      <form className="schedule-form" onSubmit={handleSubmit}>
        <div className="field-group">
          <label className="field-label" htmlFor="schedule-title-input">
            일정 내용
          </label>
          <input
            id="schedule-title-input"
            type="text"
            className="pixel-input title-input"
            placeholder="예: 디자인 리뷰"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={32}
          />
        </div>

        <div className="field-group">
          <span className="field-label">일정 라벨</span>
          <div className="label-chip-row">
            {SCHEDULE_LABELS.map((item) => {
              const active = label === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`label-chip ${active ? 'active' : ''}`}
                  style={{
                    color: item.color,
                    background: active ? item.bg : 'rgba(30, 41, 59, 0.85)',
                    borderColor: active ? item.color : '#475569'
                  }}
                  onClick={() => setLabel(item.id)}
                >
                  {item.text}
                </button>
              )
            })}
          </div>
        </div>

        <div className="form-row">
          <button
            type="button"
            className={`pixel-input time-select-btn ${showTimePicker ? 'open' : ''}`}
            onClick={() => setShowTimePicker((prev) => !prev)}
          >
            <svg
              className="white-clock-icon"
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="#ffffff"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <polyline points="12 7 12 12 15.5 14" />
            </svg>
            <span>{timePicked ? formattedSelectedTime : '시간 선택'}</span>
          </button>

          <select
            className="pixel-input select-input"
            value={alertMinutesBefore}
            onChange={(e) => setAlertMinutesBefore(Number(e.target.value))}
            aria-label="미리 알림 시점"
          >
            <option value={5}>5분 전</option>
            <option value={10}>10분 전</option>
            <option value={15}>15분 전</option>
            <option value={30}>30분 전</option>
          </select>

          <button type="submit" className="mini-btn primary">
            추가
          </button>
        </div>

        {showTimePicker && (
          <div className="inline-time-picker">
            <div className="meridiem-group">
              <button
                type="button"
                className={`mini-btn ${meridiem === 'AM' ? 'primary' : ''}`}
                onClick={() => {
                  setMeridiem('AM')
                  setTimePicked(true)
                }}
              >
                오전
              </button>
              <button
                type="button"
                className={`mini-btn ${meridiem === 'PM' ? 'primary' : ''}`}
                onClick={() => {
                  setMeridiem('PM')
                  setTimePicked(true)
                }}
              >
                오후
              </button>
            </div>
            <select
              className="pixel-input picker-select"
              value={hour12}
              onChange={(e) => {
                setHour12(Number(e.target.value))
                setTimePicked(true)
              }}
              aria-label="시 선택"
            >
              {HOURS_12.map((h) => (
                <option key={h} value={h}>
                  {h}시
                </option>
              ))}
            </select>
            <select
              className="pixel-input picker-select"
              value={minute}
              onChange={(e) => {
                setMinute(Number(e.target.value))
                setTimePicked(true)
              }}
              aria-label="분 선택"
            >
              {MINUTES_STEP.map((m) => (
                <option key={m} value={m}>
                  {String(m).padStart(2, '0')}분
                </option>
              ))}
            </select>
            <button
              type="button"
              className="mini-btn primary"
              onClick={() => {
                setTimePicked(true)
                setShowTimePicker(false)
              }}
            >
              완료
            </button>
          </div>
        )}
      </form>

      <ul className="schedule-list">
        {sorted.length === 0 ? (
          <li className="schedule-empty">
            등록된 일정이 없어요. 일정을 등록하면 임박 시 트리 위에서 불꽃놀이가 터져요! 🎆
          </li>
        ) : (
          sorted.map((item) => {
            const isImminent = imminentIds.has(item.id)
            const dueDate = new Date(item.dueAt)
            const labelMeta = getScheduleLabelMeta(item.label)
            return (
              <li
                key={item.id}
                className={`schedule-item ${isImminent ? 'imminent' : ''} ${
                  item.acknowledged ? 'done' : ''
                }`}
              >
                <div className="schedule-info">
                  <span
                    className="schedule-label-badge"
                    style={{
                      color: labelMeta.color,
                      background: labelMeta.bg,
                      borderColor: labelMeta.color
                    }}
                  >
                    {labelMeta.text}
                  </span>
                  <span className="schedule-time">{formatClock(dueDate)}</span>
                  <span className="schedule-name">{item.title}</span>
                  <span className="schedule-meta">
                    {item.acknowledged
                      ? '확인됨'
                      : isImminent
                        ? `🔥 ${formatScheduleCountdown(now, item.dueAt)}`
                        : `${item.alertMinutesBefore}분 전`}
                  </span>
                </div>
                <div className="schedule-actions">
                  {isImminent && !item.acknowledged && (
                    <button
                      type="button"
                      className="mini-btn primary"
                      onClick={() => onAcknowledge(item.id)}
                    >
                      확인
                    </button>
                  )}
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => onDelete(item.id)}
                    aria-label="삭제"
                  >
                    ×
                  </button>
                </div>
              </li>
            )
          })
        )}
      </ul>
    </aside>
  )
}
