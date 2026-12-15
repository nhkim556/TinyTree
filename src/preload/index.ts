import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSettings,
  AutoUpdateState,
  GoogleAuthStatus,
  Letter,
  MailboxProfile,
  MailboxState,
  ScheduleItem,
  TinyTreeBridge,
  UpdateInfo
} from '@shared/types'

const bridge: TinyTreeBridge = {
  setIgnoreMouseEvents: (ignore: boolean) => {
    ipcRenderer.send('overlay:set-ignore-mouse-events', ignore)
  },
  moveOverlayBy: (dx: number, dy: number) => {
    ipcRenderer.send('overlay:move-by', dx, dy)
  },
  resetOverlayPosition: () => {
    ipcRenderer.send('overlay:reset-position')
  },
  hideOverlay: () => {
    ipcRenderer.send('overlay:hide')
  },
  moveToNextDisplay: () => {
    ipcRenderer.send('overlay:next-display')
  },
  onToggleSchedules: (callback: () => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('overlay:toggle-schedules', listener)
    return () => {
      ipcRenderer.removeListener('overlay:toggle-schedules', listener)
    }
  },
  onToggleMailbox: (callback: () => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('overlay:toggle-mailbox', listener)
    return () => {
      ipcRenderer.removeListener('overlay:toggle-mailbox', listener)
    }
  },
  onToggleDnd: (callback: () => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('overlay:toggle-dnd', listener)
    return () => {
      ipcRenderer.removeListener('overlay:toggle-dnd', listener)
    }
  },
  onShowOnboarding: (callback: () => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('overlay:show-onboarding', listener)
    return () => {
      ipcRenderer.removeListener('overlay:show-onboarding', listener)
    }
  },
  onExpandOverlay: (callback: () => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('overlay:expand', listener)
    return () => {
      ipcRenderer.removeListener('overlay:expand', listener)
    }
  },
  onDataRestored: (callback: () => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('overlay:data-restored', listener)
    return () => {
      ipcRenderer.removeListener('overlay:data-restored', listener)
    }
  },
  getSchedules: (): Promise<ScheduleItem[]> => {
    return ipcRenderer.invoke('schedules:get')
  },
  saveSchedules: (items: ScheduleItem[]): Promise<ScheduleItem[]> => {
    return ipcRenderer.invoke('schedules:save', items)
  },
  getMailboxState: (): Promise<MailboxState> => {
    return ipcRenderer.invoke('mailbox:get')
  },
  saveMailboxProfile: (profile: MailboxProfile): Promise<MailboxProfile> => {
    return ipcRenderer.invoke('mailbox:save-profile', profile)
  },
  saveLetters: (letters: Letter[]): Promise<Letter[]> => {
    return ipcRenderer.invoke('mailbox:save-letters', letters)
  },
  saveSentLetters: (letters: Letter[]): Promise<Letter[]> => {
    return ipcRenderer.invoke('mailbox:save-sent-letters', letters)
  },
  getSettings: (): Promise<AppSettings> => {
    return ipcRenderer.invoke('settings:get')
  },
  saveSettings: (patch: Partial<AppSettings>): Promise<AppSettings> => {
    return ipcRenderer.invoke('settings:save', patch)
  },
  getAutoLaunch: (): Promise<boolean> => {
    return ipcRenderer.invoke('settings:get-auto-launch')
  },
  setAutoLaunch: (enabled: boolean): Promise<boolean> => {
    return ipcRenderer.invoke('settings:set-auto-launch', enabled)
  },
  fetchCalendarIcs: (
    url: string
  ): Promise<{ ok: boolean; icsText?: string; error?: string }> => {
    return ipcRenderer.invoke('calendar:fetch-ics', url)
  },
  getGoogleAuthStatus: (): Promise<GoogleAuthStatus> => {
    return ipcRenderer.invoke('gcal:status')
  },
  signInGoogleCalendar: (): Promise<{
    ok: boolean
    status?: GoogleAuthStatus
    error?: string
  }> => {
    return ipcRenderer.invoke('gcal:signin')
  },
  cancelGoogleSignIn: (): void => {
    ipcRenderer.send('gcal:cancel-signin')
  },
  signOutGoogleCalendar: (): Promise<GoogleAuthStatus> => {
    return ipcRenderer.invoke('gcal:signout')
  },
  fetchGoogleCalendarEvents: (
    alertMinutesBefore: number
  ): Promise<{ ok: boolean; items?: ScheduleItem[]; authExpired?: boolean; error?: string }> => {
    return ipcRenderer.invoke('gcal:events', alertMinutesBefore)
  },
  checkForUpdate: (): Promise<UpdateInfo> => {
    return ipcRenderer.invoke('update:check')
  },
  getAutoUpdateState: (): Promise<AutoUpdateState> => {
    return ipcRenderer.invoke('update:get-state')
  },
  installDownloadedUpdate: (): void => {
    ipcRenderer.send('update:install')
  },
  onAutoUpdateState: (callback: (state: AutoUpdateState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: AutoUpdateState): void => {
      callback(state)
    }
    ipcRenderer.on('update:state', listener)
    return () => {
      ipcRenderer.removeListener('update:state', listener)
    }
  },
  openExternalUrl: (url: string): void => {
    ipcRenderer.send('shell:open-external', url)
  },
  getPlatform: () => process.platform,
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version')
}

contextBridge.exposeInMainWorld('tinytree', bridge)
