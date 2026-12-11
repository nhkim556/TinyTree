import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { AutoUpdateState, UpdateInfo } from '@shared/types'
import {
  buildReleaseTagUrl,
  clampDownloadPercent,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_PAGE_URL,
  isNewerVersion,
  normalizeVersionTag,
  shouldThrottleBackgroundCheck,
  supportsNativeAutoUpdate
} from '@shared/versionCheck'

const STARTUP_CHECK_DELAY_MS = 8_000
const PERIODIC_CHECK_INTERVAL_MS = 4 * 60 * 60_000
const BACKGROUND_THROTTLE_MS = 10 * 60_000

export interface AutoUpdateManagerOptions {
  onStateChange: (state: AutoUpdateState, phaseChanged: boolean) => void
  onBeforeInstall: () => void
}

export class AutoUpdateManager {
  private readonly canAutoInstall: boolean
  private readonly onStateChange: (state: AutoUpdateState, phaseChanged: boolean) => void
  private readonly onBeforeInstall: () => void

  private state: AutoUpdateState
  private nativeInitialized = false
  private inFlightCheck: Promise<AutoUpdateState> | null = null
  private pendingManualCheck = false
  private lastCheckedAtMs = 0
  private startupTimer: NodeJS.Timeout | null = null
  private periodicTimer: NodeJS.Timeout | null = null
  private installing = false
  private disposed = false

  constructor(options: AutoUpdateManagerOptions) {
    this.onStateChange = options.onStateChange
    this.onBeforeInstall = options.onBeforeInstall
    this.canAutoInstall = supportsNativeAutoUpdate(process.platform, app.isPackaged)
    this.state = {
      phase: 'idle',
      currentVersion: app.getVersion(),
      latestVersion: null,
      progressPercent: 0,
      releaseUrl: GITHUB_RELEASES_PAGE_URL,
      canAutoInstall: this.canAutoInstall,
      errorMessage: null
    }
  }

  public getState(): AutoUpdateState {
    return { ...this.state }
  }

  public toUpdateInfo(): UpdateInfo {
    const hasUpdate = Boolean(
      this.state.latestVersion &&
        isNewerVersion(this.state.currentVersion, this.state.latestVersion)
    )
    return {
      currentVersion: this.state.currentVersion,
      latestVersion: this.state.latestVersion,
      hasUpdate,
      releaseUrl: this.state.releaseUrl
    }
  }

  public start(): void {
    if (this.disposed) return
    if (this.canAutoInstall) {
      this.initNativeUpdater()
    }

    this.startupTimer = setTimeout(() => {
      this.startupTimer = null
      void this.checkForUpdates({ manual: false })
    }, STARTUP_CHECK_DELAY_MS)
    this.startupTimer.unref()

    this.periodicTimer = setInterval(() => {
      void this.checkForUpdates({ manual: false })
    }, PERIODIC_CHECK_INTERVAL_MS)
    this.periodicTimer.unref()
  }

  public dispose(): void {
    this.disposed = true
    if (this.startupTimer) {
      clearTimeout(this.startupTimer)
      this.startupTimer = null
    }
    if (this.periodicTimer) {
      clearTimeout(this.periodicTimer)
      this.periodicTimer = null
    }
  }

  public async checkForUpdates(opts?: { manual?: boolean }): Promise<AutoUpdateState> {
    const manual = Boolean(opts?.manual)

    // Already downloaded or actively downloading — avoid duplicate requests
    if (this.state.phase === 'downloaded' || this.state.phase === 'downloading') {
      return this.getState()
    }

    if (manual) {
      this.pendingManualCheck = true
    }

    if (this.inFlightCheck) {
      return this.inFlightCheck
    }

    const now = Date.now()
    if (!manual && shouldThrottleBackgroundCheck(this.lastCheckedAtMs, now, BACKGROUND_THROTTLE_MS)) {
      return this.getState()
    }

    const run = this.canAutoInstall ? this.runNativeCheck() : this.runGitHubApiCheck()

    this.inFlightCheck = run
    try {
      return await run
    } finally {
      if (this.inFlightCheck === run) {
        this.inFlightCheck = null
        this.pendingManualCheck = false
      }
    }
  }

  public installNow(): boolean {
    if (!this.canAutoInstall || this.state.phase !== 'downloaded' || this.installing) {
      return false
    }
    this.installing = true
    try {
      this.onBeforeInstall()
      // Silent NSIS overwrite (/S) and automatic relaunch (--force-run)
      autoUpdater.quitAndInstall(true, true)
      return true
    } catch {
      this.installing = false
      this.updateState({
        phase: 'available',
        canAutoInstall: false,
        progressPercent: 0,
        errorMessage: '자동 설치를 시작하지 못했어요. 릴리즈 페이지에서 직접 설치해 주세요.'
      })
      return false
    }
  }

  private updateState(patch: Partial<AutoUpdateState>): void {
    if (this.disposed) return
    const prevPhase = this.state.phase
    const prevPct = this.state.progressPercent
    const prevVer = this.state.latestVersion
    const prevErr = this.state.errorMessage
    const prevCanAuto = this.state.canAutoInstall

    const next: AutoUpdateState = {
      ...this.state,
      ...patch
    }

    const phaseChanged =
      next.phase !== prevPhase ||
      next.latestVersion !== prevVer ||
      next.canAutoInstall !== prevCanAuto
    const meaningfulChange =
      phaseChanged || next.progressPercent !== prevPct || next.errorMessage !== prevErr

    this.state = next
    if (meaningfulChange) {
      this.onStateChange({ ...next }, phaseChanged)
    }
  }

  private initNativeUpdater(): void {
    if (this.nativeInitialized) return
    this.nativeInitialized = true

    autoUpdater.logger = null
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.allowPrerelease = false
    autoUpdater.allowDowngrade = false
    autoUpdater.disableWebInstaller = true

    autoUpdater.on('checking-for-update', () => {
      if (this.state.phase !== 'downloaded' && this.state.phase !== 'downloading') {
        this.updateState({ phase: 'checking', errorMessage: null })
      }
    })

    autoUpdater.on('update-available', (info) => {
      const normalized = normalizeVersionTag(info.version)
      if (!normalized || !isNewerVersion(this.state.currentVersion, normalized)) {
        this.updateState({ phase: 'idle', errorMessage: null })
        return
      }
      this.updateState({
        phase: 'downloading',
        latestVersion: normalized,
        progressPercent: 0,
        releaseUrl: buildReleaseTagUrl(normalized),
        errorMessage: null
      })
    })

    autoUpdater.on('download-progress', (progress) => {
      const pct = clampDownloadPercent(progress.percent)
      if (this.state.phase !== 'downloaded') {
        this.updateState({
          phase: 'downloading',
          progressPercent: pct,
          errorMessage: null
        })
      }
    })

    autoUpdater.on('update-downloaded', (info) => {
      const normalized = normalizeVersionTag(info.version) ?? this.state.latestVersion
      this.updateState({
        phase: 'downloaded',
        latestVersion: normalized,
        progressPercent: 100,
        releaseUrl: buildReleaseTagUrl(normalized),
        errorMessage: null
      })
    })

    autoUpdater.on('update-not-available', () => {
      if (this.state.phase !== 'downloaded') {
        this.updateState({
          phase: 'idle',
          latestVersion: null,
          progressPercent: 0,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          errorMessage: null
        })
      }
    })

    autoUpdater.on('error', () => {
      // Handle async quitAndInstall failure (e.g. antivirus removed temp installer)
      if (this.installing) {
        this.installing = false
        this.updateState({
          phase: 'available',
          canAutoInstall: false,
          progressPercent: 0,
          errorMessage: '자동 설치를 시작하지 못했어요. 릴리즈 페이지에서 직접 설치해 주세요.'
        })
        return
      }
      // Never disturb users with background updater errors; clear stale metadata so retry works cleanly
      if (this.state.phase !== 'downloaded') {
        this.lastCheckedAtMs = 0
        this.updateState({
          phase: this.pendingManualCheck ? 'error' : 'idle',
          latestVersion: null,
          progressPercent: 0,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          errorMessage: this.pendingManualCheck
            ? '인터넷 연결을 확인하거나 잠시 후 다시 시도해 주세요.'
            : null
        })
      }
    })
  }

  private async runNativeCheck(): Promise<AutoUpdateState> {
    this.initNativeUpdater()
    try {
      const result = await autoUpdater.checkForUpdates()
      this.lastCheckedAtMs = Date.now()
      // Prevent unhandled promise rejection if a background download fails mid-stream;
      // download errors are handled cleanly by autoUpdater.on('error').
      if (result?.downloadPromise) {
        void result.downloadPromise.catch(() => {})
      }
      return this.getState()
    } catch {
      this.lastCheckedAtMs = 0
      if (this.state.phase !== 'downloaded') {
        const isManual = this.pendingManualCheck
        this.updateState({
          phase: isManual ? 'error' : 'idle',
          latestVersion: null,
          progressPercent: 0,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          errorMessage: isManual ? '인터넷 연결을 확인하거나 잠시 후 다시 시도해 주세요.' : null
        })
      }
      return this.getState()
    }
  }

  private async runGitHubApiCheck(): Promise<AutoUpdateState> {
    const currentVersion = this.state.currentVersion
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8_000)
      const res = await fetch(GITHUB_RELEASES_API_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `TinyTree/${currentVersion}`
        },
        signal: controller.signal
      })
      clearTimeout(timer)
      if (!res.ok) {
        this.lastCheckedAtMs = 0
        const isManual = this.pendingManualCheck
        this.updateState({
          phase: isManual ? 'error' : 'idle',
          errorMessage: isManual
            ? '업데이트 서버 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.'
            : null
        })
        return this.getState()
      }
      this.lastCheckedAtMs = Date.now()
      const data = (await res.json()) as { tag_name?: string; html_url?: string }
      const rawTag = typeof data.tag_name === 'string' ? data.tag_name : null
      const normalized = normalizeVersionTag(rawTag)
      const releaseUrl =
        typeof data.html_url === 'string' && /^https:\/\//i.test(data.html_url)
          ? data.html_url
          : buildReleaseTagUrl(normalized)

      if (normalized && isNewerVersion(currentVersion, normalized)) {
        this.updateState({
          phase: 'available',
          latestVersion: normalized,
          progressPercent: 0,
          releaseUrl,
          errorMessage: null
        })
      } else {
        this.updateState({
          phase: 'idle',
          latestVersion: normalized,
          progressPercent: 0,
          releaseUrl,
          errorMessage: null
        })
      }
      return this.getState()
    } catch {
      this.lastCheckedAtMs = 0
      const isManual = this.pendingManualCheck
      this.updateState({
        phase: isManual ? 'error' : 'idle',
        errorMessage: isManual ? '인터넷 연결을 확인하거나 잠시 후 다시 시도해 주세요.' : null
      })
      return this.getState()
    }
  }
}
