import type { DecorSchedule } from '@shared/types'

interface DecorSchedulePopoverProps {
  decorSchedule: DecorSchedule
  decorationProgress: number
  elvesWorking: boolean
  themeIcon: string
  onUpdateDecorSchedule: (next: DecorSchedule) => void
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
  label: `${String(Math.floor((i * 30) / 60)).padStart(2, '0')}:${String((i * 30) % 60).padStart(2, '0')}`
}))

function formatDecorTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function DecorSchedulePopover({
  decorSchedule,
  decorationProgress,
  elvesWorking,
  themeIcon,
  onUpdateDecorSchedule,
  onClose
}: DecorSchedulePopoverProps) {
  const startTotalMin = decorSchedule.startHour * 60 + decorSchedule.startMinute
  const endTotalMin = decorSchedule.endHour * 60 + decorSchedule.endMinute
  const pct = Math.round(decorationProgress * 100)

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

  const statusText = elvesWorking
    ? `꾸미는 중 · ${pct}%`
    : pct >= 100
      ? '오늘 완성! ✨'
      : '시작 대기 중'

  return (
    <aside className="popover-panel decor-popover" aria-label="나무 꾸미기 시간 설정">
      <header className="popover-header">
        <span className="popover-title">{themeIcon} 나무 꾸미기 시간</span>
        <div className="popover-header-actions">
          <span className="decor-range-badge">{statusText}</span>
          <button type="button" className="mini-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
      </header>

      <div className="decor-popover-body">
        <div className="decor-time-labels">
          <span>시작 시간</span>
          <span>종료 시간</span>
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
          {formatDecorTime(decorSchedule.startHour, decorSchedule.startMinute)} ~{' '}
          {formatDecorTime(decorSchedule.endHour, decorSchedule.endMinute)} 동안 엘프가 트리를 꾸미고 선물 4개가 차례로 완성돼요.
        </p>
      </div>
    </aside>
  )
}
