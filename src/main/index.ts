import { app, BrowserWindow, ipcMain, Menu, nativeImage, screen, Tray } from 'electron'
import { join } from 'path'
import type { ScheduleItem } from '@shared/types'
import { ScheduleStore } from './scheduleStore'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let scheduleStore: ScheduleStore | null = null

const OVERLAY_WIDTH = 380
const OVERLAY_HEIGHT = 440

function getDefaultPosition(): { x: number; y: number } {
  const { workArea } = screen.getPrimaryDisplay()
  return {
    x: Math.round(workArea.x + workArea.width - OVERLAY_WIDTH - 16),
    y: Math.round(workArea.y + workArea.height - OVERLAY_HEIGHT - 12)
  }
}

function createOverlayWindow(): BrowserWindow {
  const { x, y } = getDefaultPosition()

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

  win.setAlwaysOnTop(true, 'floating')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

function createTray(): void {
  const emptyIcon = nativeImage.createEmpty()
  tray = new Tray(emptyIcon)
  tray.setToolTip('TinyTree')
  if (process.platform === 'darwin') {
    tray.setTitle('🎄')
  }

  const menu = Menu.buildFromTemplate([
    {
      label: '일정 관리 열기/닫기',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        if (!mainWindow.isVisible()) mainWindow.show()
        mainWindow.webContents.send('overlay:toggle-schedules')
      }
    },
    {
      label: 'TinyTree 보이기/숨기기',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        if (mainWindow.isVisible()) {
          mainWindow.hide()
        } else {
          mainWindow.show()
        }
      }
    },
    {
      label: '위치 초기화 (우하단)',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        const { x, y } = getDefaultPosition()
        mainWindow.setPosition(x, y)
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

function registerIpc(): void {
  ipcMain.on('overlay:set-ignore-mouse-events', (_event, ignore: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.setIgnoreMouseEvents(ignore, { forward: true })
  })

  ipcMain.on('overlay:move-by', (_event, dx: number, dy: number) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    const [x, y] = mainWindow.getPosition()
    mainWindow.setPosition(Math.round(x + dx), Math.round(y + dy))
  })

  ipcMain.on('overlay:reset-position', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    const { x, y } = getDefaultPosition()
    mainWindow.setPosition(x, y)
  })

  ipcMain.handle('schedules:get', () => {
    return scheduleStore?.read() ?? []
  })

  ipcMain.handle('schedules:save', (_event, items: ScheduleItem[]) => {
    return scheduleStore?.write(items) ?? items
  })
}

app.whenReady().then(() => {
  scheduleStore = new ScheduleStore(app.getPath('userData'))
  registerIpc()
  mainWindow = createOverlayWindow()

  if (process.env.TINYTREE_SMOKE_TEST === '1') {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        app.quit()
      }, 300)
    })
    return
  }

  try {
    createTray()
  } catch {
    // Tray may not be available in minimal headless environments
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
