import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
  type MenuItemConstructorOptions
} from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { Letter, MailboxProfile, ScheduleItem } from '@shared/types'
import { MailboxStore } from './mailboxStore'
import { ScheduleStore } from './scheduleStore'
import { TRAY_ICON_DATA_URL } from './trayIcon'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let scheduleStore: ScheduleStore | null = null
let mailboxStore: MailboxStore | null = null
let alwaysOnTopEnabled = true
let keepOnTopTimer: NodeJS.Timeout | null = null

const OVERLAY_WIDTH = 400
const OVERLAY_HEIGHT = 640
const TOGGLE_SHORTCUT = 'CommandOrControl+Shift+T'

function getPosFilePath(): string {
  return join(app.getPath('userData'), 'window-pos.json')
}

function getCornerPositionForDisplay(display: Electron.Display): { x: number; y: number } {
  const { workArea } = display
  return {
    x: Math.round(workArea.x + workArea.width - OVERLAY_WIDTH - 16),
    y: Math.round(workArea.y + workArea.height - OVERLAY_HEIGHT - 12)
  }
}

function getCursorDisplayPosition(): { x: number; y: number } {
  try {
    const cursor = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(cursor)
    return getCornerPositionForDisplay(display)
  } catch {
    return getCornerPositionForDisplay(screen.getPrimaryDisplay())
  }
}

function isPositionVisibleOnAnyDisplay(x: number, y: number): boolean {
  const displays = screen.getAllDisplays()
  return displays.some(({ workArea }) => {
    const cx = x + OVERLAY_WIDTH / 2
    const cy = y + OVERLAY_HEIGHT / 2
    return (
      cx >= workArea.x &&
      cx <= workArea.x + workArea.width &&
      cy >= workArea.y &&
      cy <= workArea.y + workArea.height
    )
  })
}

function loadSavedPosition(): { x: number; y: number } {
  try {
    const file = getPosFilePath()
    if (existsSync(file)) {
      const parsed = JSON.parse(readFileSync(file, 'utf-8')) as { x?: number; y?: number }
      if (
        typeof parsed.x === 'number' &&
        typeof parsed.y === 'number' &&
        isPositionVisibleOnAnyDisplay(parsed.x, parsed.y)
      ) {
        return { x: Math.round(parsed.x), y: Math.round(parsed.y) }
      }
    }
  } catch {
    // Fall back to active cursor display corner
  }
  return getCursorDisplayPosition()
}

function savePosition(x: number, y: number): void {
  try {
    const file = getPosFilePath()
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify({ x: Math.round(x), y: Math.round(y) }), 'utf-8')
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
  const { x, y } = getCornerPositionForDisplay(display)
  mainWindow.setPosition(x, y)
  savePosition(x, y)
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
  const { x, y } = loadSavedPosition()

  const win = new BrowserWindow({
    width: OVERLAY_WIDTH,
    height: OVERLAY_HEIGHT,
    x,
    y,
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
      sandbox: false
    }
  })

  reinforceAlwaysOnTop(win, true)
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  win.once('ready-to-show', () => {
    win.showInactive()
    reinforceAlwaysOnTop(win, true)
  })

  win.on('show', () => {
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
        const { x, y } = getCursorDisplayPosition()
        mainWindow.setPosition(x, y)
        savePosition(x, y)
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

function rebuildTrayMenu(): void {
  if (!tray) return
  const shortcutLabel = process.platform === 'darwin' ? '⌘⇧T' : 'Ctrl+Shift+T'
  const menu = Menu.buildFromTemplate([
    {
      label: `트리 보이기/숨기기 (${shortcutLabel})`,
      click: () => toggleVisibility()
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
      label: '일정 관리 열기/닫기',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        bringToFront()
        mainWindow.webContents.send('overlay:toggle-schedules')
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
    const { x, y } = getCursorDisplayPosition()
    mainWindow.setPosition(x, y)
    savePosition(x, y)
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
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    bringToFront()
  })

  app.whenReady().then(() => {
    const userDataDir = app.getPath('userData')
    scheduleStore = new ScheduleStore(userDataDir)
    mailboxStore = new MailboxStore(userDataDir)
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
    } catch {
      // Shortcut may already be claimed by another app
    }

    try {
      createTray()
    } catch {
      // Tray may not be available in minimal headless environments
    }
  })
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (keepOnTopTimer) clearInterval(keepOnTopTimer)
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
