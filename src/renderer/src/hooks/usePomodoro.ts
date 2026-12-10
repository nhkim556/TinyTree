import { useCallback, useEffect, useState } from 'react'
import {
  getLocalDayStamp,
  isPomodoroBannerActive,
  isPomodoroFireworksActive,
  POMODORO_PRESETS,
  type PomodoroAlert,
  type PomodoroPhase,
  type PomodoroPreset,
  type PomodoroStatus
} from '@shared/pomodoro'

const LOCAL_POMODORO_STATS_KEY = 'tinytree:pomodoro-stats'

interface StoredPomodoroStats {
  day: string
  completedFocusCount: number
}

function loadTodayCompletedCount(now: Date): number {
  const today = getLocalDayStamp(now)
  try {
    const raw = window.localStorage.getItem(LOCAL_POMODORO_STATS_KEY)
    if (!raw) return 0
    const parsed = JSON.parse(raw) as Partial<StoredPomodoroStats>
    if (parsed.day === today && typeof parsed.completedFocusCount === 'number') {
      return Math.max(0, parsed.completedFocusCount)
    }
  } catch {
    // ignore storage errors
  }
  return 0
}

function saveTodayCompletedCount(day: string, count: number): void {
  try {
    window.localStorage.setItem(
      LOCAL_POMODORO_STATS_KEY,
      JSON.stringify({ day, completedFocusCount: count } satisfies StoredPomodoroStats)
    )
  } catch {
    // ignore storage errors
  }
}

export interface UsePomodoroResult {
  preset: PomodoroPreset
  phase: PomodoroPhase
  status: PomodoroStatus
  remainingSeconds: number
  totalSeconds: number
  completedToday: number
  alert: PomodoroAlert | null
  fireworksActive: boolean
  bannerActive: boolean
  selectPreset: (presetId: string) => void
  startOrPause: () => void
  reset: () => void
  switchPhase: (nextPhase?: PomodoroPhase, autoStart?: boolean) => void
  dismissAlert: () => void
}

export function usePomodoro(now: Date): UsePomodoroResult {
  const [presetId, setPresetId] = useState<string>(POMODORO_PRESETS[0].id)
  const [phase, setPhase] = useState<PomodoroPhase>('focus')
  const [status, setStatus] = useState<PomodoroStatus>('idle')
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    POMODORO_PRESETS[0].focusMinutes * 60
  )
  const [endAtMs, setEndAtMs] = useState<number | null>(null)
  const [alert, setAlert] = useState<PomodoroAlert | null>(null)
  const [statsDay, setStatsDay] = useState<string>(() => getLocalDayStamp(now))
  const [completedToday, setCompletedToday] = useState<number>(() => loadTodayCompletedCount(now))

  const preset = POMODORO_PRESETS.find((p) => p.id === presetId) ?? POMODORO_PRESETS[0]
  const totalSeconds = (phase === 'focus' ? preset.focusMinutes : preset.breakMinutes) * 60
  const nowMs = now.getTime()
  const todayStamp = getLocalDayStamp(now)

  // Reset daily completed counter at midnight
  useEffect(() => {
    if (todayStamp !== statsDay) {
      setStatsDay(todayStamp)
      setCompletedToday(0)
      saveTodayCompletedCount(todayStamp, 0)
    }
  }, [statsDay, todayStamp])

  // Drive countdown from real wall clock so timers never drift if backgrounded
  useEffect(() => {
    if (status !== 'running' || endAtMs === null) return

    const diffSec = Math.ceil((endAtMs - nowMs) / 1000)
    if (diffSec > 0) {
      setRemainingSeconds(diffSec)
      return
    }

    // Session finished!
    const finishedPhase = phase
    const nextPhase: PomodoroPhase = finishedPhase === 'focus' ? 'break' : 'focus'
    const nextDurationSec =
      (nextPhase === 'focus' ? preset.focusMinutes : preset.breakMinutes) * 60

    setStatus('idle')
    setEndAtMs(null)
    setPhase(nextPhase)
    setRemainingSeconds(nextDurationSec)
    setAlert({ finishedPhase, triggeredAtMs: nowMs })

    if (finishedPhase === 'focus') {
      setCompletedToday((prev) => {
        const nextCount = prev + 1
        saveTodayCompletedCount(todayStamp, nextCount)
        return nextCount
      })
    }
  }, [endAtMs, nowMs, phase, preset.breakMinutes, preset.focusMinutes, status, todayStamp])

  const fireworksActive = isPomodoroFireworksActive(alert, nowMs)
  const bannerActive = isPomodoroBannerActive(alert, nowMs)

  // Auto-clear expired alert object after 2-minute banner window ends
  useEffect(() => {
    if (alert && !bannerActive) {
      setAlert(null)
    }
  }, [alert, bannerActive])

  const selectPreset = useCallback((nextId: string) => {
    const found = POMODORO_PRESETS.find((p) => p.id === nextId)
    if (!found) return
    setPresetId(found.id)
    setPhase('focus')
    setStatus('idle')
    setEndAtMs(null)
    setRemainingSeconds(found.focusMinutes * 60)
    setAlert(null)
  }, [])

  const startOrPause = useCallback(() => {
    if (status === 'running') {
      const left = endAtMs ? Math.max(1, Math.ceil((endAtMs - Date.now()) / 1000)) : remainingSeconds
      setRemainingSeconds(left)
      setEndAtMs(null)
      setStatus('paused')
      return
    }
    const baseSec = remainingSeconds > 0 ? remainingSeconds : totalSeconds
    setAlert(null)
    setRemainingSeconds(baseSec)
    setEndAtMs(Date.now() + baseSec * 1000)
    setStatus('running')
  }, [endAtMs, remainingSeconds, status, totalSeconds])

  const reset = useCallback(() => {
    setStatus('idle')
    setEndAtMs(null)
    setRemainingSeconds(totalSeconds)
    setAlert(null)
  }, [totalSeconds])

  const switchPhase = useCallback(
    (explicitPhase?: PomodoroPhase, autoStart = false) => {
      const targetPhase: PomodoroPhase = explicitPhase ?? (phase === 'focus' ? 'break' : 'focus')
      const nextSec = (targetPhase === 'focus' ? preset.focusMinutes : preset.breakMinutes) * 60
      setPhase(targetPhase)
      setAlert(null)
      setRemainingSeconds(nextSec)
      if (autoStart) {
        setEndAtMs(Date.now() + nextSec * 1000)
        setStatus('running')
      } else {
        setEndAtMs(null)
        setStatus('idle')
      }
    },
    [phase, preset.breakMinutes, preset.focusMinutes]
  )

  const dismissAlert = useCallback(() => {
    setAlert(null)
  }, [])

  return {
    preset,
    phase,
    status,
    remainingSeconds,
    totalSeconds,
    completedToday,
    alert,
    fireworksActive,
    bannerActive,
    selectPreset,
    startOrPause,
    reset,
    switchPhase,
    dismissAlert
  }
}
