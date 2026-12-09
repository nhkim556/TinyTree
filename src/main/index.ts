import { app, BrowserWindow, ipcMain, Menu, nativeImage, screen, Tray } from 'electron'
import { join } from 'path'
import type { ScheduleItem } from '@shared/types'
import { ScheduleStore } from './scheduleStore'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let scheduleStore: ScheduleStore | null = null

const OVERLAY_WIDTH = 360
const OVERLAY_HEIGHT = 340

function createOverlayWindow(): BrowserWindow {
  const { workArea } = screen.getPrimaryDisplay()
  const x = Math.round(workArea.x + workArea.width - OVERLAY_WIDTH - 16)
  const y = Math.round(workArea.y + workArea.height - OVERLAY_HEIGHT - 16)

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
      label: 'TinyTree 보이기/숨기기',
      click: () => {
        if (!mainWindow) return
        if (mainWindow.isVisible()) {
          mainWindow.hide()
        } else {
          mainWindow.show()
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

function registerIpc(): void {
  ipcMain.on('overlay:set-ignore-mouse-events', (_event, ignore: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.setIgnoreMouseEvents(ignore, { forward: true })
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
