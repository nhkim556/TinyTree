import { contextBridge, ipcRenderer } from 'electron'
import type { ScheduleItem, TinyTreeBridge } from '@shared/types'

const bridge: TinyTreeBridge = {
  setIgnoreMouseEvents: (ignore: boolean) => {
    ipcRenderer.send('overlay:set-ignore-mouse-events', ignore)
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
