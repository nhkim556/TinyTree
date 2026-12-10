import { useState, type FormEvent } from 'react'
import { computeDdayLabel } from '@shared/timeEngine'
import type {
  DdayConfig,
  DdayItem,
  DecorSchedule,
  DisplaySettings,
  OverlayOpacity,
  OverlayScale,
  WellnessConfig
} from '@shared/types'

interface DecorSchedulePopoverProps {
  now: Date
  decorSchedule: DecorSchedule
  decorationProgress: number
  elvesWorking: boolean
  themeIcon: string
  dday: DdayConfig
  wellness: WellnessConfig
  display: DisplaySettings
  dailySummary: {
    completedFocusCount: number
    todosDone: number
    todosTotal: number
  }
  onUpdateDecorSchedule: (next: DecorSchedule) => void
  onUpdateDday: (next: DdayConfig) => void
  onUpdateWellness: (next: WellnessConfig) => void
  onUpdateDisplay: (next: DisplaySettings) => void
  onClose: () => void
}

const WELLNESS_INTERVALS: ReadonlyArray<{ minutes: 30 | 60 | 120; label: string }> = [
  { minutes: 30, label: '30분' },
  { minutes: 60, label: '1시간' },
  { minutes: 120, label: '2시간' }
]

const OPACITY_OPTIONS: ReadonlyArray<{ value: OverlayOpacity; label: string }> = [
  { value: 1, label: '100%' },
  { value: 0.8, label: '80%' },
  { value: 0.6, label: '60%' }
]

const SCALE_OPTIONS: ReadonlyArray<{ value: OverlayScale; label: string }> = [
  { value: 0.85, label: '작게' },
  { value: 1, label: '보통' },
  { value: 1.15, label: '크게' }
]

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
  now,
  decorSchedule,
  decorationProgress,
  elvesWorking,
  themeIcon,
  dday,
  wellness,
  display,
  dailySummary,
  onUpdateDecorSchedule,
  onUpdateDday,
  onUpdateWellness,
  onUpdateDisplay,
  onClose
}: DecorSchedulePopoverProps) {
  const startTotalMin = decorSchedule.startHour * 60 + decorSchedule.startMinute
  const endTotalMin = decorSchedule.endHour * 60 + decorSchedule.endMinute
  const pct = Math.round(decorationProgress * 100)

  const ddayItems: DdayItem[] =
    Array.isArray(dday.items) && dday.items.length > 0
      ? dday.items
      : dday.targetDate
        ? [{ id: dday.pinnedId ?? 'dday-default', title: dday.title || 'D-Day', targetDate: dday.targetDate }]
        : []
  const pinnedItem = ddayItems.find((it) => it.id === dday.pinnedId) ?? ddayItems[0] ?? null
  const ddayInfo = pinnedItem ? computeDdayLabel(now, pinnedItem.targetDate) : null

  const defaultNewDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`
  const [newDdayTitle, setNewDdayTitle] = useState('')
  const [newDdayDate, setNewDdayDate] = useState(defaultNewDate)

  const commitDdayList = (nextItems: DdayItem[], nextPinnedId?: string): void => {
    const pinned =
      nextItems.find((it) => it.id === nextPinnedId) ??
      nextItems.find((it) => it.id === dday.pinnedId) ??
      nextItems[0]
    onUpdateDday({
      enabled: dday.enabled,
      title: pinned?.title ?? 'D-Day',
      targetDate: pinned?.targetDate ?? '',
      items: nextItems,
      pinnedId: pinned?.id
    })
  }

  const handleAddDday = (e: FormEvent): void => {
    e.preventDefault()
    const cleanTitle = newDdayTitle.trim().slice(0, 14)
    if (!cleanTitle || !/^\d{4}-\d{2}-\d{2}$/.test(newDdayDate)) return
    const item: DdayItem = {
      id: `dday-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: cleanTitle,
      targetDate: newDdayDate
    }
    const nextItems = [...ddayItems, item].slice(0, 10)
    commitDdayList(nextItems, item.id)
    setNewDdayTitle('')
  }

  const handleQuickPresetDday = (presetTitle: string, presetDate: string): void => {
    const existing = ddayItems.find(
      (it) => it.title === presetTitle && it.targetDate === presetDate
    )
    if (existing) {
      commitDdayList(ddayItems, existing.id)
      return
    }
    const item: DdayItem = {
      id: `dday-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: presetTitle,
      targetDate: presetDate
    }
    const nextItems = [...ddayItems, item].slice(0, 10)
    commitDdayList(nextItems, item.id)
  }

  const handlePinDday = (id: string): void => {
    commitDdayList(ddayItems, id)
  }

  const handleDeleteDday = (id: string): void => {
    const nextItems = ddayItems.filter((it) => it.id !== id)
    commitDdayList(nextItems, dday.pinnedId === id ? nextItems[0]?.id : dday.pinnedId)
  }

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
    <aside className="popover-panel decor-popover" aria-label="트리 설정">
      <header className="popover-header">
        <span className="popover-title">{themeIcon} 나무 꾸미기 · D-Day</span>
        <div className="popover-header-actions">
          <span className="decor-range-badge">{statusText}</span>
          <button type="button" className="mini-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
      </header>

      <div className="decor-popover-body">
        <div className="decor-time-labels">
          <span>꾸미기 시작</span>
          <span>꾸미기 종료</span>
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
          {formatDecorTime(decorSchedule.endHour, decorSchedule.endMinute)} 동안 엘프가 트리를 꾸미고, 종료 시 축하 불꽃놀이가 터져요.
        </p>

        <section className="dday-settings" aria-label="D-Day 배지 설정">
          <div className="decor-settings-head">
            <label className="setting-toggle-row">
              <input
                type="checkbox"
                checked={dday.enabled}
                onChange={(e) => onUpdateDday({ ...dday, enabled: e.target.checked })}
              />
              <span>🗓️ D-Day 배지 ({ddayItems.length})</span>
            </label>
            {dday.enabled && ddayInfo && (
              <span className="decor-range-badge">
                {pinnedItem?.title} {ddayInfo.badgeText}
              </span>
            )}
          </div>
          {dday.enabled && (
            <>
              <form className="form-row" onSubmit={handleAddDday}>
                <input
                  type="text"
                  className="pixel-input title-input"
                  placeholder="제목 (예: 시험, 휴가)"
                  maxLength={14}
                  value={newDdayTitle}
                  onChange={(e) => setNewDdayTitle(e.target.value)}
                />
                <input
                  type="date"
                  className="pixel-input dday-date-input"
                  value={newDdayDate}
                  onChange={(e) => {
                    if (e.target.value) setNewDdayDate(e.target.value)
                  }}
                />
                <button type="submit" className="mini-btn primary">
                  추가
                </button>
              </form>
              <div className="preset-row">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => handleQuickPresetDday('크리스마스', `${now.getFullYear()}-12-25`)}
                >
                  +🎄 크리스마스
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => handleQuickPresetDday('새해', `${now.getFullYear() + 1}-01-01`)}
                >
                  +🎍 새해
                </button>
              </div>
              {ddayItems.length > 0 && (
                <ul className="dday-list">
                  {ddayItems.map((item) => {
                    const info = computeDdayLabel(now, item.targetDate)
                    const isPinned = pinnedItem?.id === item.id
                    return (
                      <li key={item.id} className={`dday-row ${isPinned ? 'pinned' : ''}`}>
                        <span className="dday-row-info">
                          <strong>{item.title}</strong>
                          <small>{item.targetDate}</small>
                        </span>
                        <span className="dday-row-actions">
                          {info && <span className="dday-row-badge">{info.badgeText}</span>}
                          <button
                            type="button"
                            className={`mini-btn ${isPinned ? 'primary' : ''}`}
                            onClick={() => handlePinDday(item.id)}
                            title="화면 상단 대표 배지로 표시"
                          >
                            {isPinned ? '📌 대표' : '대표'}
                          </button>
                          <button
                            type="button"
                            className="mini-btn danger"
                            onClick={() => handleDeleteDday(item.id)}
                            aria-label="D-Day 삭제"
                          >
                            ×
                          </button>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )}
        </section>

        <section className="dday-settings" aria-label="건강 리마인더 설정">
          <div className="decor-settings-head">
            <label className="setting-toggle-row">
              <input
                type="checkbox"
                checked={wellness.enabled}
                onChange={(e) => onUpdateWellness({ ...wellness, enabled: e.target.checked })}
              />
              <span>💧 물 · 스트레칭 알림</span>
            </label>
            {wellness.enabled && (
              <div className="repeat-chip-row">
                {WELLNESS_INTERVALS.map((opt) => (
                  <button
                    key={opt.minutes}
                    type="button"
                    className={`filter-chip ${wellness.intervalMinutes === opt.minutes ? 'active' : ''}`}
                    onClick={() =>
                      onUpdateWellness({ ...wellness, intervalMinutes: opt.minutes })
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {wellness.enabled && (
            <p className="decor-hint">
              설정한 간격마다 조용히 물 마시기·기지개 알림이 30초간 떴다 사라져요.
            </p>
          )}
        </section>

        <section className="dday-settings" aria-label="화면 투명도 및 방해금지 설정">
          <div className="decor-settings-head">
            <span className="display-section-title">🕶️ 투명도</span>
            <div className="repeat-chip-row">
              {OPACITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`filter-chip ${display.opacity === opt.value ? 'active' : ''}`}
                  onClick={() => onUpdateDisplay({ ...display, opacity: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="decor-settings-head">
            <span className="display-section-title">📐 크기</span>
            <div className="repeat-chip-row">
              {SCALE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`filter-chip ${display.scale === opt.value ? 'active' : ''}`}
                  onClick={() => onUpdateDisplay({ ...display, scale: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <label className="setting-toggle-row">
            <input
              type="checkbox"
              checked={display.dndEnabled}
              onChange={(e) => onUpdateDisplay({ ...display, dndEnabled: e.target.checked })}
            />
            <span>🔕 방해금지(회의) 모드 — 알림·불꽃·건강알림 숨김</span>
          </label>
        </section>

        <section className="daily-summary-bar" aria-label="오늘의 하루 요약">
          <span className="daily-summary-title">🌙 오늘 요약</span>
          <div className="daily-summary-stats">
            <span>
              {themeIcon} {pct}%
            </span>
            <span>🍅 {dailySummary.completedFocusCount}회</span>
            <span>
              ✅ {dailySummary.todosDone}/{dailySummary.todosTotal}
            </span>
          </div>
        </section>
      </div>
    </aside>
  )
}
