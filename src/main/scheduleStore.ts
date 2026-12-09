import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { ScheduleItem } from '@shared/types'

export class ScheduleStore {
  private readonly filePath: string

  constructor(baseDir: string) {
    this.filePath = join(baseDir, 'schedules.json')
  }

  read(): ScheduleItem[] {
    try {
      if (!existsSync(this.filePath)) return []
      const raw = readFileSync(this.filePath, 'utf-8')
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as ScheduleItem[]) : []
    } catch {
      return []
    }
  }

  write(items: ScheduleItem[]): ScheduleItem[] {
    mkdirSync(dirname(this.filePath), { recursive: true })
    writeFileSync(this.filePath, JSON.stringify(items, null, 2), 'utf-8')
    return items
  }
}
