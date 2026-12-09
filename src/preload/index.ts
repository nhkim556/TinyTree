import { contextBridge, ipcRenderer } from 'electron'
import type { ScheduleItem, TinyTreeBridge } from '@shared/types'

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
  onToggleSchedules: (callback: () => void) => {
    const listener = (): void => callback()
    ipcRenderer.on('overlay:toggle-schedules', listener)
    return () => {
      ipcRenderer.removeListener('overlay:toggle-schedules', listener)
    }
  },
  getSchedules: (): Promise<ScheduleItem[]> => {
    return ipcRenderer.invoke('schedules:get')
  },
  saveSchedules: (items: ScheduleItem[]): Promise<ScheduleItem[]> => {
    return ipcRenderer.invoke('schedules:save', items)
  },
  getPlatform: () => process.platform
}

contextBridge.exposeInMainWorld('tinytree', bridge)
