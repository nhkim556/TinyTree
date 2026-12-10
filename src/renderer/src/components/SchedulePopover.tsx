import { useEffect, useState, type FormEvent } from 'react'
import { formatCountdownSeconds, POMODORO_PRESETS } from '@shared/pomodoro'
import {
  formatClock,
  formatScheduleCountdown,
  isScheduleAcknowledgedForDay,
  resolveEffectiveDueAt
} from '@shared/timeEngine'
import type { ScheduleItem, ScheduleLabel, ScheduleRepeat, TodoItem } from '@shared/types'
import type { UsePomodoroResult } from '../hooks/usePomodoro'

export type ClockPopoverTab = 'schedules' | 'todos' | 'pomodoro'

export interface CalendarSyncState {
  icsUrl: string
  alertMinutes: number
  syncing: boolean
  syncedCount: number
  lastSyncedAt: string | null
  error: string | null
  oauthConfigured: boolean
  oauthConnected: boolean
  oauthEmail: string | null
  oauthSigningIn: boolean
}

interface SchedulePopoverProps {
  now: Date
  initialTab?: ClockPopoverTab
  schedules: ScheduleItem[]
  imminentIds: Set<string>
  todos: TodoItem[]
  pomodoro: UsePomodoroResult
  calendarSync: CalendarSyncState
  onSaveCalendarUrl: (url: string) => void
  onSyncCalendarNow: () => void
  onGoogleSignIn: () => void
  onCancelGoogleSignIn: () => void
  onGoogleSignOut: () => void
  onAdd: (item: ScheduleItem) => void
  onUpdate: (item: ScheduleItem) => void
  onAcknowledge: (id: string) => void
  onDelete: (id: string) => void
  onAddTodo: (text: string) => void
  onToggleTodo: (id: string) => void
  onDeleteTodo: (id: string) => void
  onClearDoneTodos: () => void
  onClose: () => void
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

const REPEAT_OPTIONS: ReadonlyArray<{ id: ScheduleRepeat; text: string }> = [
  { id: 'once', text: '1회' },
  { id: 'daily', text: '매일' },
  { id: 'weekdays', text: '평일' }
]

export function getScheduleLabelMeta(label?: ScheduleLabel) {
  return SCHEDULE_LABELS.find((l) => l.id === label) ?? SCHEDULE_LABELS[0]
}

function getDateParts(date: Date): { meridiem: 'AM' | 'PM'; hour12: number; minute: number } {
  const h24 = date.getHours()
  const roundedMin = Math.floor(date.getMinutes() / 5) * 5
  const meridiem: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM'
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12
  return { meridiem, hour12, minute: roundedMin }
}

function getInitialParts(now: Date): { meridiem: 'AM' | 'PM'; hour12: number; minute: number } {
  return getDateParts(new Date(now.getTime() + 15 * 60_000))
}

function to24Hour(meridiem: 'AM' | 'PM', hour12: number): number {
  if (meridiem === 'AM') return hour12 === 12 ? 0 : hour12
  return hour12 === 12 ? 12 : hour12 + 12
}

const HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const
const MINUTES_STEP = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const

export function SchedulePopover({
  now,
  initialTab = 'schedules',
  schedules,
  imminentIds,
  todos,
  pomodoro,
  calendarSync,
  onSaveCalendarUrl,
  onSyncCalendarNow,
  onGoogleSignIn,
  onCancelGoogleSignIn,
  onGoogleSignOut,
  onAdd,
  onUpdate,
  onAcknowledge,
  onDelete,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  onClearDoneTodos,
  onClose
}: SchedulePopoverProps) {
  const [tab, setTab] = useState<ClockPopoverTab>(initialTab)
  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  const initial = getInitialParts(now)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showCalendarPanel, setShowCalendarPanel] = useState(false)
  const [showIcsSection, setShowIcsSection] = useState(
    () => Boolean(calendarSync.icsUrl) || !calendarSync.oauthConfigured
  )
  const [icsDraft, setIcsDraft] = useState(calendarSync.icsUrl)
  useEffect(() => {
    setIcsDraft(calendarSync.icsUrl)
  }, [calendarSync.icsUrl])

  const [title, setTitle] = useState('')
  const [label, setLabel] = useState<ScheduleLabel>('work')
  const [repeat, setRepeat] = useState<ScheduleRepeat>('once')
  const [meridiem, setMeridiem] = useState<'AM' | 'PM'>(initial.meridiem)
  const [hour12, setHour12] = useState<number>(initial.hour12)
  const [minute, setMinute] = useState<number>(initial.minute)
  const [timePicked, setTimePicked] = useState(false)
  const [showTimePicker, setShowTimePicker] = useState(false)
  const [alertMinutesBefore, setAlertMinutesBefore] = useState(10)

  const [todoDraft, setTodoDraft] = useState('')

  const formattedSelectedTime = `${meridiem === 'AM' ? '오전' : '오후'} ${hour12}:${String(
    minute
  ).padStart(2, '0')}`

  const resetForm = (): void => {
    const next = getInitialParts(now)
    setEditingId(null)
    setTitle('')
    setLabel('work')
    setRepeat('once')
    setMeridiem(next.meridiem)
    setHour12(next.hour12)
    setMinute(next.minute)
    setTimePicked(false)
    setShowTimePicker(false)
    setAlertMinutesBefore(10)
  }

  const handleStartEdit = (item: ScheduleItem): void => {
    if (item.source === 'google-ics' || item.source === 'google-oauth') return
    const due = new Date(item.dueAt)
    const parts = getDateParts(Number.isNaN(due.getTime()) ? now : due)
    setEditingId(item.id)
    setTitle(item.title)
    setLabel(item.label ?? 'work')
    setRepeat(item.repeat ?? 'once')
    setMeridiem(parts.meridiem)
    setHour12(parts.hour12)
    setMinute(parts.minute)
    setTimePicked(true)
    setAlertMinutesBefore(item.alertMinutesBefore)
    setShowTimePicker(false)
  }

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) return

    const due = new Date(now)
    due.setHours(to24Hour(meridiem, hour12), minute, 0, 0)

    if (editingId) {
      onUpdate({
        id: editingId,
        title: trimmed,
        dueAt: due.toISOString(),
        alertMinutesBefore,
        createdAt: now.toISOString(),
        label,
        repeat,
        acknowledged: false,
        acknowledgedDay: undefined,
        source: 'local'
      })
      resetForm()
      return
    }

    onAdd({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: trimmed,
      dueAt: due.toISOString(),
      alertMinutesBefore,
      createdAt: now.toISOString(),
      label,
      repeat,
      acknowledged: false,
      source: 'local'
    })
    setTitle('')
    setRepeat('once')
    setShowTimePicker(false)
  }

  const handleAddTodoSubmit = (e: FormEvent): void => {
    e.preventDefault()
    const trimmed = todoDraft.trim()
    if (!trimmed) return
    onAddTodo(trimmed)
    setTodoDraft('')
  }

  const sorted = [...schedules].sort((a, b) => {
    const da = (resolveEffectiveDueAt(a, now) ?? new Date(a.dueAt)).getTime()
    const db = (resolveEffectiveDueAt(b, now) ?? new Date(b.dueAt)).getTime()
    return da - db
  })

  const doneTodoCount = todos.filter((t) => t.done).length
  const remainingTodoCount = todos.length - doneTodoCount
  const timerProgress =
    pomodoro.totalSeconds > 0
      ? Math.min(1, Math.max(0, 1 - pomodoro.remainingSeconds / pomodoro.totalSeconds))
      : 0

  return (
    <aside className="popover-panel" aria-label="TinyTree 일정, 할 일 및 집중 타이머">
      <header className="popover-header">
        <span className="popover-title">🕰️ 일정 · 할 일 · 집중</span>
        <div className="popover-header-actions">
          <button
            type="button"
            className={`mini-btn ${
              calendarSync.oauthConnected || calendarSync.icsUrl ? 'primary' : ''
            }`}
            onClick={() => setShowCalendarPanel((prev) => !prev)}
            title="구글 캘린더 연동 설정"
          >
            📆 {calendarSync.oauthConnected || calendarSync.icsUrl ? '연동됨' : '캘린더'}
          </button>
          <button type="button" className="mini-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
      </header>

      {showCalendarPanel && (
        <section className="decor-settings" aria-label="구글 캘린더 연동 설정">
          <div className="decor-settings-head">
            <span>📆 구글 캘린더 연동</span>
            {(calendarSync.oauthConnected || calendarSync.icsUrl) && (
              <span className="decor-range-badge">
                {calendarSync.syncing
                  ? '동기화 중...'
                  : `오늘 ${calendarSync.syncedCount}건${
                      calendarSync.lastSyncedAt ? ` · ${calendarSync.lastSyncedAt}` : ''
                    }`}
              </span>
            )}
          </div>

          <div className="gcal-oauth-box">
            {calendarSync.oauthConnected ? (
              <div className="gcal-connected-row">
                <span className="gcal-account-email" title={calendarSync.oauthEmail ?? '구글 계정'}>
                  ✅ {calendarSync.oauthEmail ?? '구글 계정 연결됨'}
                </span>
                <div className="gcal-account-actions">
                  <button
                    type="button"
                    className="mini-btn"
                    disabled={calendarSync.syncing}
                    onClick={onSyncCalendarNow}
                  >
                    ↻ 동기화
                  </button>
                  <button type="button" className="mini-btn danger" onClick={onGoogleSignOut}>
                    로그아웃
                  </button>
                </div>
              </div>
            ) : calendarSync.oauthSigningIn ? (
              <div className="form-row">
                <button
                  type="button"
                  className="mini-btn primary gcal-signin-btn"
                  disabled
                >
                  브라우저에서 로그인 대기 중...
                </button>
                <button
                  type="button"
                  className="mini-btn danger"
                  onClick={onCancelGoogleSignIn}
                >
                  취소
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="mini-btn primary gcal-signin-btn"
                onClick={onGoogleSignIn}
              >
                🔐 구글 계정으로 로그인 (회사/개인 모두 가능)
              </button>
            )}
          </div>

          <button
            type="button"
            className="clear-read-btn gcal-ics-toggle"
            onClick={() => setShowIcsSection((prev) => !prev)}
          >
            {showIcsSection ? '▾ .ics 주소로 직접 연동 접기' : '▸ 또는 .ics 주소로 직접 연동'}
          </button>

          {showIcsSection && (
            <>
              <div className="form-row">
                <input
                  type="url"
                  className="pixel-input title-input"
                  placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                  value={icsDraft}
                  onChange={(e) => setIcsDraft(e.target.value)}
                />
                <button
                  type="button"
                  className="mini-btn primary"
                  disabled={calendarSync.syncing}
                  onClick={() => onSaveCalendarUrl(icsDraft.trim())}
                >
                  저장
                </button>
              </div>
              {calendarSync.icsUrl && (
                <div className="calendar-sync-actions">
                  <button
                    type="button"
                    className="mini-btn"
                    disabled={calendarSync.syncing}
                    onClick={onSyncCalendarNow}
                  >
                    ↻ 지금 동기화
                  </button>
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => {
                      setIcsDraft('')
                      onSaveCalendarUrl('')
                    }}
                  >
                    .ics 해제
                  </button>
                </div>
              )}
            </>
          )}

          {calendarSync.error ? (
            <p className="feedback-text err">{calendarSync.error}</p>
          ) : (
            <p className="decor-hint">
              로그인하면 오늘 회의·일정이 10분마다 자동 동기화돼요. (거절한 회의·종일 일정 제외)
            </p>
          )}
        </section>
      )}

      <div className="mailbox-tabs">
        <button
          type="button"
          className={`mini-btn tab-btn ${tab === 'schedules' ? 'primary' : ''}`}
          onClick={() => setTab('schedules')}
        >
          📅 일정 ({schedules.length})
        </button>
        <button
          type="button"
          className={`mini-btn tab-btn ${tab === 'todos' ? 'primary' : ''}`}
          onClick={() => setTab('todos')}
        >
          ✅ 할 일 {remainingTodoCount > 0 ? `(${remainingTodoCount})` : ''}
        </button>
        <button
          type="button"
          className={`mini-btn tab-btn ${tab === 'pomodoro' ? 'primary' : ''}`}
          onClick={() => setTab('pomodoro')}
        >
          {pomodoro.status !== 'idle'
            ? `${pomodoro.phase === 'focus' ? '🍅' : '☕'} ${formatCountdownSeconds(pomodoro.remainingSeconds)}`
            : '🍅 집중'}
        </button>
      </div>

      {tab === 'schedules' ? (
        <>
          <form className="schedule-form" onSubmit={handleSubmit}>
            <div className="field-group">
              <div className="field-label-row">
                <label className="field-label" htmlFor="schedule-title-input">
                  {editingId ? '일정 수정' : '일정 내용'}
                </label>
                {editingId && (
                  <button type="button" className="clear-read-btn" onClick={resetForm}>
                    수정 취소
                  </button>
                )}
              </div>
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
              <div className="field-label-row">
                <span className="field-label">라벨 · 반복</span>
                <div className="repeat-chip-row" role="radiogroup" aria-label="일정 반복">
                  {REPEAT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`filter-chip ${repeat === opt.id ? 'active' : ''}`}
                      onClick={() => setRepeat(opt.id)}
                    >
                      {opt.id !== 'once' ? `🔁 ${opt.text}` : opt.text}
                    </button>
                  ))}
                </div>
              </div>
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
                {editingId ? '저장' : '추가'}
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
                  className="mini-btn soft-confirm"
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
                등록된 일정이 없어요. 일정을 등록하면 임박 시 불꽃놀이(1분)와 상단 알림(2분)이 떠요! 🎆
              </li>
            ) : (
              sorted.map((item) => {
                const isImminent = imminentIds.has(item.id)
                const isEditing = editingId === item.id
                const isSynced =
                  item.source === 'google-ics' || item.source === 'google-oauth'
                const isAcked = isScheduleAcknowledgedForDay(item, now)
                const dueDate = resolveEffectiveDueAt(item, now) ?? new Date(item.dueAt)
                const labelMeta = getScheduleLabelMeta(item.label)
                const repeatBadge =
                  item.repeat === 'daily' ? '매일' : item.repeat === 'weekdays' ? '평일' : null
                return (
                  <li
                    key={item.id}
                    className={`schedule-item ${isImminent ? 'imminent' : ''} ${
                      isAcked ? 'done' : ''
                    } ${isEditing ? 'editing' : ''}`}
                  >
                    <div className="schedule-info">
                      <span
                        className="schedule-badge"
                        style={
                          isSynced
                            ? {
                                color: '#7dd3fc',
                                background: 'rgba(2, 132, 199, 0.3)',
                                borderColor: '#38bdf8'
                              }
                            : {
                                color: labelMeta.color,
                                background: labelMeta.bg,
                                borderColor: labelMeta.color
                              }
                        }
                      >
                        {isSynced ? '구글' : labelMeta.text}
                      </span>
                      <span className="schedule-time">{formatClock(dueDate)}</span>
                      <span className="schedule-name">{item.title}</span>
                      {repeatBadge && <span className="repeat-tag">🔁{repeatBadge}</span>}
                      <span className="schedule-meta">
                        {isAcked
                          ? '확인됨'
                          : isImminent
                            ? `🔥 ${formatScheduleCountdown(now, dueDate.toISOString())}`
                            : `${item.alertMinutesBefore}분 전`}
                      </span>
                    </div>
                    <div className="schedule-actions">
                      {isImminent && !isAcked && (
                        <button
                          type="button"
                          className="mini-btn primary"
                          onClick={() => onAcknowledge(item.id)}
                        >
                          확인
                        </button>
                      )}
                      {!isSynced && (
                        <>
                          <button
                            type="button"
                            className={`mini-btn ${isEditing ? 'primary' : ''}`}
                            onClick={() => handleStartEdit(item)}
                            title="일정 수정"
                            aria-label="일정 수정"
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            className="mini-btn danger"
                            onClick={() => {
                              if (editingId === item.id) resetForm()
                              onDelete(item.id)
                            }}
                            aria-label="삭제"
                          >
                            ×
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                )
              })
            )}
          </ul>
        </>
      ) : tab === 'todos' ? (
        <section className="todo-panel" aria-label="오늘의 할 일">
          <form className="form-row" onSubmit={handleAddTodoSubmit}>
            <input
              type="text"
              className="pixel-input title-input"
              placeholder="오늘 끝낼 일 (예: 보고서 초안, 영단어 1강)"
              value={todoDraft}
              maxLength={40}
              onChange={(e) => setTodoDraft(e.target.value)}
            />
            <button type="submit" className="mini-btn primary">
              추가
            </button>
          </form>

          {todos.length > 0 && (
            <div className="todo-summary-bar">
              <span className="decor-range-badge">
                완료 {doneTodoCount}/{todos.length}
              </span>
              {doneTodoCount > 0 && (
                <button type="button" className="clear-read-btn" onClick={onClearDoneTodos}>
                  완료 항목 정리
                </button>
              )}
            </div>
          )}

          <ul className="schedule-list mailbox-list">
            {todos.length === 0 ? (
              <li className="schedule-empty">
                시간 정해두지 않은 할 일을 적어두세요. 완료 체크할 때마다 트리 위에서 축하 불꽃이 터져요! ✨
              </li>
            ) : (
              todos.map((todo) => (
                <li
                  key={todo.id}
                  className={`schedule-item todo-row ${todo.done ? 'done' : ''}`}
                >
                  <label className="todo-check-label">
                    <input
                      type="checkbox"
                      checked={todo.done}
                      onChange={() => onToggleTodo(todo.id)}
                    />
                    <span className={`todo-text ${todo.done ? 'checked' : ''}`}>{todo.text}</span>
                  </label>
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => onDeleteTodo(todo.id)}
                    aria-label="할 일 삭제"
                  >
                    ×
                  </button>
                </li>
              ))
            )}
          </ul>
        </section>
      ) : (
        <section className="pomodoro-panel" aria-label="무음 집중 타이머">
          <div className="pomo-preset-grid">
            {POMODORO_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`mini-btn pomo-preset-btn ${pomodoro.preset.id === p.id ? 'primary' : ''}`}
                onClick={() => pomodoro.selectPreset(p.id)}
                title={p.label}
              >
                <span className="pomo-preset-focus">{p.focusMinutes}분 집중</span>
                <span className="pomo-preset-break">휴식 {p.breakMinutes}분</span>
              </button>
            ))}
          </div>

          <div className="pomodoro-clock-card">
            <span className={`pomodoro-phase-badge ${pomodoro.phase}`}>
              {pomodoro.phase === 'focus' ? '🍅 집중 시간' : '☕ 휴식 시간'}
            </span>
            <div className="pomodoro-digits">
              {formatCountdownSeconds(pomodoro.remainingSeconds)}
            </div>
            <div className="pomodoro-progress-track" aria-hidden="true">
              <div
                className={`pomodoro-progress-fill ${pomodoro.phase}`}
                style={{ width: `${Math.round(timerProgress * 100)}%` }}
              />
            </div>
          </div>

          <div className="pomodoro-actions">
            <button type="button" className="mini-btn primary" onClick={pomodoro.startOrPause}>
              {pomodoro.status === 'running'
                ? '⏸ 일시정지'
                : pomodoro.status === 'paused'
                  ? '▶ 이어하기'
                  : '▶ 시작'}
            </button>
            <button type="button" className="mini-btn" onClick={pomodoro.reset}>
              ↻ 초기화
            </button>
            <button
              type="button"
              className="mini-btn"
              onClick={() => pomodoro.switchPhase()}
              title="집중/휴식 모드 전환"
            >
              {pomodoro.phase === 'focus' ? '☕ 휴식으로' : '🍅 집중으로'}
            </button>
          </div>

          <div className="pomodoro-footer">
            <span className="pomodoro-count">오늘 집중 완료: 🍅 {pomodoro.completedToday}회</span>
            <span className="decor-hint">종료 시 무음 불꽃놀이(1분) · 완료 알림(2분)</span>
          </div>
        </section>
      )}
    </aside>
  )
}
