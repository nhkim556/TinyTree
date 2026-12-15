import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  Tray,
  type MenuItemConstructorOptions
} from 'electron'
import { lookup } from 'dns/promises'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type {
  AppSettings,
  AutoUpdateState,
  Letter,
  MailboxProfile,
  ScheduleItem,
  TinyTreeBackupBundle,
  UpdateInfo
} from '@shared/types'
import { explainCalendarHttpError } from '@shared/googleCalendar'
import {
  isAllowedExternalUrl,
  isAllowedNavigationUrl,
  isPrivateOrLoopbackIp,
  MAX_BACKUP_FILE_BYTES,
  MAX_ICS_BYTES,
  validateSafeIcsUrl
} from '@shared/security'
import { GITHUB_RELEASES_PAGE_URL } from '@shared/versionCheck'
import { AutoUpdateManager } from './autoUpdater'
import { GoogleCalendarAuth } from './googleCalendarAuth'
import { MailboxStore } from './mailboxStore'
import { ScheduleStore } from './scheduleStore'
import { SettingsStore } from './settingsStore'
import { TRAY_ICON_DATA_URL } from './trayIcon'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let scheduleStore: ScheduleStore | null = null
let mailboxStore: MailboxStore | null = null
let settingsStore: SettingsStore | null = null
let googleCalendarAuth: GoogleCalendarAuth | null = null
let autoUpdateManager: AutoUpdateManager | null = null
let alwaysOnTopEnabled = true
let keepOnTopTimer: NodeJS.Timeout | null = null

const OVERLAY_WIDTH = 400
const LEGACY_OVERLAY_HEIGHT = 640
const MAX_OVERLAY_HEIGHT = 820
const TOGGLE_SHORTCUT = 'CommandOrControl+Shift+T'
const DND_SHORTCUT = 'CommandOrControl+Shift+D'

function getPosFilePath(): string {
  return join(app.getPath('userData'), 'window-pos.json')
}

function getOverlayHeightForDisplay(display: Electron.Display): number {
  return Math.min(MAX_OVERLAY_HEIGHT, Math.max(540, display.workArea.height - 20))
}

function getCornerPositionForDisplay(display: Electron.Display): {
  x: number
  y: number
  height: number
} {
  const { workArea } = display
  const height = getOverlayHeightForDisplay(display)
  return {
    x: Math.round(workArea.x + workArea.width - OVERLAY_WIDTH - 16),
    y: Math.round(workArea.y + workArea.height - height - 12),
    height
  }
}

function getCursorDisplayPosition(): { x: number; y: number; height: number } {
  try {
    const cursor = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(cursor)
    return getCornerPositionForDisplay(display)
  } catch {
    return getCornerPositionForDisplay(screen.getPrimaryDisplay())
  }
}

function findDisplayForPoint(cx: number, cy: number): Electron.Display | null {
  const displays = screen.getAllDisplays()
  return (
    displays.find(
      ({ workArea }) =>
        cx >= workArea.x &&
        cx <= workArea.x + workArea.width &&
        cy >= workArea.y &&
        cy <= workArea.y + workArea.height
    ) ?? null
  )
}

function loadSavedPosition(): { x: number; y: number; height: number } {
  try {
    const file = getPosFilePath()
    if (existsSync(file)) {
      const parsed = JSON.parse(readFileSync(file, 'utf-8')) as {
        x?: number
        y?: number
        height?: number
      }
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        const savedHeight =
          typeof parsed.height === 'number' && parsed.height >= 400
            ? parsed.height
            : LEGACY_OVERLAY_HEIGHT
        const anchorCenterX = parsed.x + OVERLAY_WIDTH / 2
        const anchorBottomY = parsed.y + savedHeight
        const display = findDisplayForPoint(anchorCenterX, anchorBottomY - 80)
        if (display) {
          const height = getOverlayHeightForDisplay(display)
          const { workArea } = display
          // Preserve the visual tree bottom anchor when upgrading from 640px to taller overlay
          const adjustedY = anchorBottomY - height
          const clampedX = Math.max(
            workArea.x,
            Math.min(workArea.x + workArea.width - OVERLAY_WIDTH, parsed.x)
          )
          const clampedY = Math.max(
            workArea.y,
            Math.min(workArea.y + workArea.height - height, adjustedY)
          )
          return { x: Math.round(clampedX), y: Math.round(clampedY), height }
        }
      }
    }
  } catch {
    // Fall back to active cursor display corner
  }
  return getCursorDisplayPosition()
}

function savePosition(x: number, y: number, height?: number): void {
  try {
    const file = getPosFilePath()
    mkdirSync(dirname(file), { recursive: true })
    const h = height ?? mainWindow?.getBounds().height ?? MAX_OVERLAY_HEIGHT
    writeFileSync(
      file,
      JSON.stringify({ x: Math.round(x), y: Math.round(y), height: Math.round(h) }),
      'utf-8'
    )
  } catch {
    // Ignore disk write failures
  }
}

function reinforceAlwaysOnTop(win: BrowserWindow, moveToFront = false): void {
  if (win.isDestroyed() || !alwaysOnTopEnabled) return
  win.setAlwaysOnTop(true, 'screen-saver', 1)
  if (moveToFront && win.isVisible()) {
    win.moveTop()
  }
}

function bringToFront(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (!mainWindow.isVisible()) mainWindow.show()
  mainWindow.webContents.send('overlay:expand')
  reinforceAlwaysOnTop(mainWindow, true)
}

function toggleVisibility(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isVisible()) {
    mainWindow.hide()
  } else {
    bringToFront()
  }
}

function moveToDisplay(display: Electron.Display): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const { x, y, height } = getCornerPositionForDisplay(display)
  mainWindow.setBounds({ x, y, width: OVERLAY_WIDTH, height })
  savePosition(x, y, height)
  bringToFront()
}

function moveToNextDisplay(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const displays = screen.getAllDisplays()
  if (displays.length === 0) return
  if (displays.length === 1) {
    moveToDisplay(displays[0])
    return
  }
  const bounds = mainWindow.getBounds()
  const current = screen.getDisplayMatching(bounds)
  const currentIdx = displays.findIndex((d) => d.id === current.id)
  const next = displays[(currentIdx + 1) % displays.length]
  moveToDisplay(next)
}

function createOverlayWindow(): BrowserWindow {
  const { x, y, height } = loadSavedPosition()

  const win = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height,
    x,
    y,
    show: false,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  // Block unauthorized popups and external navigations inside the overlay renderer
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigationUrl(url, process.env.ELECTRON_RENDERER_URL)) {
      event.preventDefault()
    }
  })

  reinforceAlwaysOnTop(win, true)
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  win.setIgnoreMouseEvents(true, { forward: true })

  win.once('ready-to-show', () => {
    win.showInactive()
    win.setIgnoreMouseEvents(true, { forward: true })
    reinforceAlwaysOnTop(win, true)
  })

  // Fallback in case macOS delays ready-to-show on transparent overlay windows
  win.webContents.once('did-finish-load', () => {
    if (!win.isDestroyed() && !win.isVisible()) {
      win.showInactive()
      win.setIgnoreMouseEvents(true, { forward: true })
      reinforceAlwaysOnTop(win, true)
    }
  })

  win.on('hide', () => {
    win.setIgnoreMouseEvents(true, { forward: true })
  })

  win.on('show', () => {
    win.setIgnoreMouseEvents(true, { forward: true })
    reinforceAlwaysOnTop(win, true)
  })

  win.on('blur', () => {
    reinforceAlwaysOnTop(win, false)
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  if (keepOnTopTimer) clearInterval(keepOnTopTimer)
  keepOnTopTimer = setInterval(() => {
    if (!win.isDestroyed() && win.isVisible() && alwaysOnTopEnabled) {
      reinforceAlwaysOnTop(win, false)
    }
  }, 3000)
  keepOnTopTimer.unref()

  return win
}

function buildMonitorSubmenu(): MenuItemConstructorOptions[] {
  const primaryId = screen.getPrimaryDisplay().id
  const displays = screen.getAllDisplays()
  const items: MenuItemConstructorOptions[] = [
    {
      label: '다음 모니터로 이동',
      click: () => moveToNextDisplay()
    },
    {
      label: '현재 마우스 모니터로 이동',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        const { x, y, height } = getCursorDisplayPosition()
        mainWindow.setBounds({ x, y, width: OVERLAY_WIDTH, height })
        savePosition(x, y, height)
        bringToFront()
      }
    },
    { type: 'separator' }
  ]

  displays.forEach((d, idx) => {
    const tag = d.id === primaryId ? ' (기본)' : ''
    items.push({
      label: `모니터 ${idx + 1}${tag} (${d.size.width}×${d.size.height})`,
      click: () => moveToDisplay(d)
    })
  })

  return items
}

function getAutoLaunchEnabled(): boolean {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return false
  try {
    return Boolean(app.getLoginItemSettings().openAtLogin)
  } catch {
    return false
  }
}

function setAutoLaunchEnabled(enabled: boolean): void {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return
  try {
    app.setLoginItemSettings({ openAtLogin: enabled })
  } catch {
    // Ignore on unsupported environments
  }
  rebuildTrayMenu()
}

async function exportBackup(): Promise<void> {
  if (!scheduleStore || !mailboxStore || !settingsStore) return
  const today = new Date().toISOString().slice(0, 10)
  const result = await dialog.showSaveDialog({
    title: 'TinyTree 데이터 백업 저장',
    defaultPath: `tinytree-backup-${today}.json`,
    filters: [{ name: 'TinyTree 백업 (JSON)', extensions: ['json'] }]
  })
  if (result.canceled || !result.filePath) return

  const bundle: TinyTreeBackupBundle = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: settingsStore.read(),
    schedules: scheduleStore.read(),
    mailbox: mailboxStore.read()
  }
  writeFileSync(result.filePath, JSON.stringify(bundle, null, 2), 'utf-8')
}

async function importBackup(): Promise<void> {
  if (!scheduleStore || !mailboxStore || !settingsStore) return
  const result = await dialog.showOpenDialog({
    title: 'TinyTree 데이터 백업 불러오기',
    properties: ['openFile'],
    filters: [{ name: 'TinyTree 백업 (JSON)', extensions: ['json'] }]
  })
  if (result.canceled || result.filePaths.length === 0) return

  try {
    const filePath = result.filePaths[0]
    if (statSync(filePath).size > MAX_BACKUP_FILE_BYTES) {
      await dialog.showMessageBox({
        type: 'error',
        title: '복원 실패',
        message: '백업 파일 크기가 너무 큽니다 (최대 5MB).'
      })
      return
    }
    const raw = readFileSync(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as Partial<TinyTreeBackupBundle>
    if (parsed.version !== 1) {
      await dialog.showMessageBox({
        type: 'error',
        title: '복원 실패',
        message: '올바른 TinyTree 백업 파일이 아닙니다.'
      })
      return
    }
    if (parsed.settings) settingsStore.write(parsed.settings)
    if (Array.isArray(parsed.schedules)) scheduleStore.write(parsed.schedules)
    if (parsed.mailbox?.profile?.myCode) mailboxStore.write(parsed.mailbox)

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('overlay:data-restored')
    }
    await dialog.showMessageBox({
      type: 'info',
      title: '복원 완료',
      message: 'TinyTree 설정·일정·우체통 데이터를 성공적으로 복원했어요!'
    })
  } catch {
    await dialog.showMessageBox({
      type: 'error',
      title: '복원 실패',
      message: '백업 파일을 읽는 중 오류가 발생했습니다.'
    })
  }
}

async function checkLatestRelease(): Promise<UpdateInfo> {
  if (!autoUpdateManager) {
    return {
      currentVersion: app.getVersion(),
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: GITHUB_RELEASES_PAGE_URL
    }
  }
  await autoUpdateManager.checkForUpdates({ manual: false })
  return autoUpdateManager.toUpdateInfo()
}

async function handleTrayUpdateCheck(): Promise<void> {
  if (!autoUpdateManager) return
  const state = await autoUpdateManager.checkForUpdates({ manual: true })

  if (state.phase === 'downloaded' && state.latestVersion) {
    const res = await dialog.showMessageBox({
      type: 'info',
      title: 'TinyTree 업데이트 준비 완료',
      message: `새 버전 ${state.latestVersion} 다운로드가 완료되었어요! (현재 v${state.currentVersion})\n지금 재시작해서 바로 적용할까요?`,
      buttons: ['지금 재시작하여 업데이트', '나중에 (종료 시 적용)'],
      defaultId: 0
    })
    if (res.response === 0) {
      autoUpdateManager.installNow()
    }
    return
  }

  if (state.phase === 'downloading') {
    await dialog.showMessageBox({
      type: 'info',
      title: 'TinyTree 업데이트 다운로드 중',
      message: `새 버전 ${state.latestVersion ?? ''}을(를) 백그라운드에서 받고 있어요 (${state.progressPercent}%).\n완료되면 하단에 적용 버튼이 나타납니다!`
    })
    return
  }

  if (state.phase === 'available' && state.latestVersion) {
    const res = await dialog.showMessageBox({
      type: 'info',
      title: 'TinyTree 업데이트 안내',
      message: `새 버전 ${state.latestVersion}이 출시되었어요! (현재 v${state.currentVersion})`,
      buttons: ['다운로드 페이지 열기', '나중에'],
      defaultId: 0
    })
    if (res.response === 0) {
      void shell.openExternal(state.releaseUrl)
    }
    return
  }

  if (state.phase === 'error' && state.errorMessage) {
    await dialog.showMessageBox({
      type: 'warning',
      title: 'TinyTree 업데이트 확인 실패',
      message: state.errorMessage
    })
    return
  }

  await dialog.showMessageBox({
    type: 'info',
    title: 'TinyTree 업데이트 확인',
    message: `현재 최신 버전(v${state.currentVersion})을 사용 중이에요!`
  })
}

function buildUpdateTrayItem(): MenuItemConstructorOptions {
  const state: AutoUpdateState | null = autoUpdateManager?.getState() ?? null
  if (state?.phase === 'downloaded' && state.latestVersion) {
    return {
      label: `🔄 ${state.latestVersion} 업데이트 적용 (재시작)`,
      click: () => {
        autoUpdateManager?.installNow()
      }
    }
  }
  if (state?.phase === 'downloading') {
    return {
      label: `⬇ ${state.latestVersion ?? '새 버전'} 다운로드 중...`,
      enabled: false
    }
  }
  if (state?.phase === 'available' && !state.canAutoInstall && state.latestVersion) {
    return {
      label: `⬆ ${state.latestVersion} 새 버전 다운로드`,
      click: () => {
        void shell.openExternal(state.releaseUrl)
      }
    }
  }
  return {
    label: `업데이트 확인 (v${app.getVersion()})`,
    click: () => void handleTrayUpdateCheck()
  }
}

function rebuildTrayMenu(): void {
  if (!tray) return
  const shortcutLabel = process.platform === 'darwin' ? '⌘⇧T' : 'Ctrl+Shift+T'
  const dndShortcutLabel = process.platform === 'darwin' ? '⌘⇧D' : 'Ctrl+Shift+D'
  const menu = Menu.buildFromTemplate([
    {
      label: `트리 보이기/숨기기 (${shortcutLabel})`,
      click: () => toggleVisibility()
    },
    {
      label: `방해금지(회의) 모드 토글 (${dndShortcutLabel})`,
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        mainWindow.webContents.send('overlay:toggle-dnd')
      }
    },
    {
      label: '맨 앞으로 가져오기',
      click: () => bringToFront()
    },
    {
      label: '모니터 이동',
      submenu: buildMonitorSubmenu()
    },
    { type: 'separator' },
    {
      label: '우체통 열기/닫기',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        bringToFront()
        mainWindow.webContents.send('overlay:toggle-mailbox')
      }
    },
    {
      label: '일정 · 집중 타이머 열기/닫기',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        bringToFront()
        mainWindow.webContents.send('overlay:toggle-schedules')
      }
    },
    {
      label: '사용 가이드 보기',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        bringToFront()
        mainWindow.webContents.send('overlay:show-onboarding')
      }
    },
    {
      label: '항상 위에 표시',
      type: 'checkbox',
      checked: alwaysOnTopEnabled,
      click: (item) => {
        alwaysOnTopEnabled = item.checked
        if (!mainWindow || mainWindow.isDestroyed()) return
        if (alwaysOnTopEnabled) {
          reinforceAlwaysOnTop(mainWindow, true)
        } else {
          mainWindow.setAlwaysOnTop(false)
        }
      }
    },
    {
      label: 'PC 시작 시 자동 실행',
      type: 'checkbox',
      checked: getAutoLaunchEnabled(),
      enabled: process.platform === 'win32' || process.platform === 'darwin',
      click: (item) => {
        setAutoLaunchEnabled(item.checked)
      }
    },
    {
      label: '데이터 백업 / 복원',
      submenu: [
        {
          label: '백업 파일 저장 (.json)...',
          click: () => void exportBackup()
        },
        {
          label: '백업에서 복원 (.json)...',
          click: () => void importBackup()
        }
      ]
    },
    buildUpdateTrayItem(),
    { type: 'separator' },
    {
      label: '종료',
      click: () => {
        app.quit()
      }
    }
  ])
  tray.setContextMenu(menu)
}

function createTray(): void {
  const icon = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL).resize({ width: 18, height: 18 })
  tray = new Tray(icon)
  tray.setToolTip('TinyTree (Ctrl+Shift+T로 숨기기/보이기)')
  tray.on('click', () => bringToFront())
  rebuildTrayMenu()

  screen.on('display-added', () => rebuildTrayMenu())
  screen.on('display-removed', () => rebuildTrayMenu())
}

function registerIpc(): void {
  ipcMain.on('overlay:set-ignore-mouse-events', (_event, ignore: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.setIgnoreMouseEvents(ignore, { forward: true })
  })

  ipcMain.on('overlay:move-by', (_event, dx: number, dy: number) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    const [x, y] = mainWindow.getPosition()
    const nx = Math.round(x + dx)
    const ny = Math.round(y + dy)
    mainWindow.setPosition(nx, ny)
    savePosition(nx, ny)
  })

  ipcMain.on('overlay:reset-position', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    const { x, y, height } = getCursorDisplayPosition()
    mainWindow.setBounds({ x, y, width: OVERLAY_WIDTH, height })
    savePosition(x, y, height)
  })

  ipcMain.on('overlay:hide', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.hide()
  })

  ipcMain.on('overlay:next-display', () => {
    moveToNextDisplay()
  })

  ipcMain.handle('schedules:get', () => {
    return scheduleStore?.read() ?? []
  })

  ipcMain.handle('schedules:save', (_event, items: ScheduleItem[]) => {
    return scheduleStore?.write(items) ?? items
  })

  ipcMain.handle('mailbox:get', () => {
    return mailboxStore?.read()
  })

  ipcMain.handle('mailbox:save-profile', (_event, profile: MailboxProfile) => {
    return mailboxStore?.saveProfile(profile) ?? profile
  })

  ipcMain.handle('mailbox:save-letters', (_event, letters: Letter[]) => {
    return mailboxStore?.saveLetters(letters) ?? letters
  })

  ipcMain.handle('mailbox:save-sent-letters', (_event, sentLetters: Letter[]) => {
    return mailboxStore?.saveSentLetters(sentLetters) ?? sentLetters
  })

  ipcMain.handle('settings:get', () => {
    return settingsStore?.read()
  })

  ipcMain.handle('settings:save', (_event, patch: Partial<AppSettings>) => {
    return settingsStore?.update(patch)
  })

  ipcMain.handle('settings:get-auto-launch', () => {
    return getAutoLaunchEnabled()
  })

  ipcMain.handle('settings:set-auto-launch', (_event, enabled: boolean) => {
    setAutoLaunchEnabled(Boolean(enabled))
    return getAutoLaunchEnabled()
  })

  ipcMain.handle('update:check', async () => {
    return checkLatestRelease()
  })

  ipcMain.handle('update:get-state', (): AutoUpdateState => {
    return (
      autoUpdateManager?.getState() ?? {
        phase: 'idle',
        currentVersion: app.getVersion(),
        latestVersion: null,
        progressPercent: 0,
        releaseUrl: GITHUB_RELEASES_PAGE_URL,
        canAutoInstall: false,
        errorMessage: null
      }
    )
  })

  ipcMain.on('update:install', () => {
    autoUpdateManager?.installNow()
  })

  ipcMain.on('shell:open-external', (_event, rawUrl: string) => {
    if (isAllowedExternalUrl(rawUrl)) {
      void shell.openExternal(rawUrl)
    }
  })

  ipcMain.handle('gcal:status', () => {
    return (
      googleCalendarAuth?.getStatus() ?? {
        configured: false,
        connected: false,
        email: null
      }
    )
  })

  ipcMain.handle('gcal:signin', async () => {
    if (!googleCalendarAuth) {
      return { ok: false, error: '인증 모듈이 초기화되지 않았어요' }
    }
    return googleCalendarAuth.signIn()
  })

  ipcMain.on('gcal:cancel-signin', () => {
    googleCalendarAuth?.cancelSignIn()
  })

  ipcMain.handle('gcal:signout', async () => {
    if (!googleCalendarAuth) {
      return { configured: false, connected: false, email: null }
    }
    return googleCalendarAuth.signOut()
  })

  ipcMain.handle('gcal:events', async (_event, alertMinutesBefore: number) => {
    if (!googleCalendarAuth) {
      return { ok: false, error: '인증 모듈이 초기화되지 않았어요' }
    }
    return googleCalendarAuth.fetchTodayEvents(
      typeof alertMinutesBefore === 'number' && alertMinutesBefore >= 1 ? alertMinutesBefore : 10
    )
  })

  ipcMain.handle(
    'calendar:fetch-ics',
    async (_event, rawUrl: string): Promise<{ ok: boolean; icsText?: string; error?: string }> => {
      const initialCheck = validateSafeIcsUrl(rawUrl)
      if (!initialCheck.ok) {
        return { ok: false, error: initialCheck.error }
      }

      const verifyPublicHost = async (targetUrl: string): Promise<boolean> => {
        const hostname = new URL(targetUrl).hostname.replace(/^\[|\]$/g, '')
        const records = await lookup(hostname, { all: true })
        if (records.length === 0) return false
        return records.every((rec) => !isPrivateOrLoopbackIp(rec.address))
      }

      try {
        let currentUrl = initialCheck.url
        let res: Response | null = null

        for (let hop = 0; hop < 4; hop++) {
          const isPublic = await verifyPublicHost(currentUrl)
          if (!isPublic) {
            return { ok: false, error: '로컬·사내망 주소는 보안상 불러올 수 없어요' }
          }

          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 10_000)
          try {
            res = await fetch(currentUrl, { signal: controller.signal, redirect: 'manual' })
          } finally {
            clearTimeout(timer)
          }

          if (res.status >= 300 && res.status < 400) {
            const loc = res.headers.get('location')
            if (!loc) {
              return { ok: false, error: '캘린더 서버 리다이렉트를 처리할 수 없어요' }
            }
            const nextResolved = new URL(loc, currentUrl).toString()
            const nextCheck = validateSafeIcsUrl(nextResolved)
            if (!nextCheck.ok) {
              return { ok: false, error: nextCheck.error }
            }
            currentUrl = nextCheck.url
            continue
          }
          break
        }

        if (!res) {
          return { ok: false, error: '캘린더 서버에 연결할 수 없어요' }
        }
        if (res.status >= 300 && res.status < 400) {
          return { ok: false, error: '캘린더 주소 리다이렉트가 너무 많아요' }
        }
        if (!res.ok) {
          return { ok: false, error: explainCalendarHttpError(currentUrl, res.status) }
        }

        const contentLen = Number(res.headers.get('content-length') ?? '0')
        if (Number.isFinite(contentLen) && contentLen > MAX_ICS_BYTES) {
          return { ok: false, error: '캘린더 파일 크기가 너무 커요' }
        }

        const reader = res.body?.getReader()
        let text = ''
        if (reader) {
          const chunks: Uint8Array[] = []
          let totalBytes = 0
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            if (!value) continue
            totalBytes += value.byteLength
            if (totalBytes > MAX_ICS_BYTES) {
              await reader.cancel()
              return { ok: false, error: '캘린더 파일 크기가 너무 커요' }
            }
            chunks.push(value)
          }
          text = Buffer.concat(chunks).toString('utf-8')
        } else {
          text = await res.text()
          if (Buffer.byteLength(text, 'utf-8') > MAX_ICS_BYTES) {
            return { ok: false, error: '캘린더 파일 크기가 너무 커요' }
          }
        }

        if (!text.includes('BEGIN:VCALENDAR')) {
          return { ok: false, error: '올바른 iCal(.ics) 형식이 아니에요' }
        }
        return { ok: true, icsText: text }
      } catch {
        return { ok: false, error: '캘린더 서버에 연결할 수 없어요. 주소를 확인해 주세요' }
      }
    }
  )

  ipcMain.handle('app:get-version', () => app.getVersion())
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    bringToFront()
  })

  app.on('activate', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      mainWindow = createOverlayWindow()
    } else {
      bringToFront()
    }
  })

  app.whenReady().then(() => {
    const userDataDir = app.getPath('userData')
    scheduleStore = new ScheduleStore(userDataDir)
    mailboxStore = new MailboxStore(userDataDir)
    settingsStore = new SettingsStore(userDataDir)
    googleCalendarAuth = new GoogleCalendarAuth(userDataDir)
    autoUpdateManager = new AutoUpdateManager({
      onStateChange: (state, phaseChanged) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('update:state', state)
        }
        if (phaseChanged) {
          rebuildTrayMenu()
        }
      },
      onBeforeInstall: () => {
        // Actual timer/shortcut/tray teardown runs in app.on('will-quit') once quitAndInstall begins shutdown
      }
    })

    const initialSettings = settingsStore.read()
    if (!initialSettings.autoLaunchInitialized) {
      if (app.isPackaged && (process.platform === 'win32' || process.platform === 'darwin')) {
        try {
          app.setLoginItemSettings({ openAtLogin: true })
        } catch {
          // Ignore on unsupported environments
        }
      }
      settingsStore.update({ autoLaunchInitialized: true })
    }

    registerIpc()
    mainWindow = createOverlayWindow()

    if (process.env.TINYXMAS_SMOKE_TEST === '1' || process.env.TINYTREE_SMOKE_TEST === '1') {
      mainWindow.webContents.once('did-finish-load', () => {
        setTimeout(() => {
          app.quit()
        }, 300)
      })
      return
    }

    try {
      globalShortcut.register(TOGGLE_SHORTCUT, () => toggleVisibility())
      globalShortcut.register(DND_SHORTCUT, () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        mainWindow.webContents.send('overlay:toggle-dnd')
      })
    } catch {
      // Shortcut may already be claimed by another app
    }

    try {
      createTray()
    } catch {
      // Tray may not be available in minimal headless environments
    }

    autoUpdateManager.start()
  })
}

app.on('will-quit', () => {
  if (keepOnTopTimer) {
    clearInterval(keepOnTopTimer)
    keepOnTopTimer = null
  }
  if (tray) {
    tray.destroy()
    tray = null
  }
  autoUpdateManager?.dispose()
  googleCalendarAuth?.dispose()
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (keepOnTopTimer) clearInterval(keepOnTopTimer)
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
