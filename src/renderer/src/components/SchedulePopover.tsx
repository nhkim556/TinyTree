import { useState, type FormEvent } from 'react'
import { formatClock, formatScheduleCountdown } from '@shared/timeEngine'
import type { ScheduleItem } from '@shared/types'

interface SchedulePopoverProps {
  now: Date
  schedules: ScheduleItem[]
  imminentIds: Set<string>
  onAdd: (item: ScheduleItem) => void
  onAcknowledge: (id: string) => void
  onDelete: (id: string) => void
  onClose: () => void
}

function toDefaultTimeInput(now: Date): string {
  const next = new Date(now.getTime() + 15 * 60_000)
  return formatClock(next)
}

export function SchedulePopover({
  now,
  schedules,
  imminentIds,
  onAdd,
  onAcknowledge,
  onDelete,
  onClose
}: SchedulePopoverProps) {
  const [title, setTitle] = useState('')
  const [timeStr, setTimeStr] = useState(() => toDefaultTimeInput(now))
  const [alertMinutesBefore, setAlertMinutesBefore] = useState(10)

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) return

    const [hh, mm] = timeStr.split(':').map((n) => Number.parseInt(n, 10))
    if (Number.isNaN(hh) || Number.isNaN(mm)) return

    const due = new Date(now)
    due.setHours(hh, mm, 0, 0)

    onAdd({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: trimmed,
      dueAt: due.toISOString(),
      alertMinutesBefore,
      acknowledged: false
    })
    setTitle('')
  }

  const handleQuickTest = (): void => {
    const due = new Date(now.getTime() + 5 * 60_000)
    onAdd({
      id: `quick-${Date.now()}`,
      title: '깜짝 테스트 일정',
      dueAt: due.toISOString(),
      alertMinutesBefore: 10,
      acknowledged: false
    })
  }

  const sorted = [...schedules].sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
  )

  return (
    <aside className="popover-panel" aria-label="TinyXmas 일정 관리">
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
            className="mini-btn"
            onClick={onClose}
            aria-label="닫기"
          >
            ✕
          </button>
        </div>
      </header>

      <form className="schedule-form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="pixel-input title-input"
          placeholder="예: 디자인 리뷰"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={32}
        />
        <div className="form-row">
          <input
            type="time"
            className="pixel-input time-input"
            value={timeStr}
            onChange={(e) => setTimeStr(e.target.value)}
          />
          <select
            className="pixel-input select-input"
            value={alertMinutesBefore}
            onChange={(e) => setAlertMinutesBefore(Number(e.target.value))}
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
      </form>

      <ul className="schedule-list">
        {sorted.length === 0 ? (
          <li className="schedule-empty">
            등록된 일정이 없어요. 일정을 등록하면 임박 시 전구가 빠르게 반짝여요!
          </li>
        ) : (
          sorted.map((item) => {
            const isImminent = imminentIds.has(item.id)
            const dueDate = new Date(item.dueAt)
            return (
              <li
                key={item.id}
                className={`schedule-item ${isImminent ? 'imminent' : ''} ${
                  item.acknowledged ? 'done' : ''
                }`}
              >
                <div className="schedule-info">
                  <span className="schedule-time">{formatClock(dueDate)}</span>
                  <span className="schedule-name">{item.title}</span>
                  <span className="schedule-meta">
                    {item.acknowledged
                      ? '확인됨'
                      : isImminent
                        ? `🔥 ${formatScheduleCountdown(now, item.dueAt)}`
                        : `${item.alertMinutesBefore}분 전 알림`}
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
