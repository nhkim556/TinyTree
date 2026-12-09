import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { createDefaultProfile, DEFAULT_POST_SERVER_URL } from '@shared/mailboxCode'
import type { Letter, MailboxProfile, MailboxState } from '@shared/types'

export class MailboxStore {
  private readonly filePath: string

  constructor(baseDir: string) {
    this.filePath = join(baseDir, 'mailbox.json')
  }

  read(): MailboxState {
    try {
      if (existsSync(this.filePath)) {
        const raw = readFileSync(this.filePath, 'utf-8')
        const parsed = JSON.parse(raw) as Partial<MailboxState>
        if (parsed.profile?.myCode) {
          const storedUrl = parsed.profile.serverUrl
          const serverUrl =
            !storedUrl || storedUrl === 'http://localhost:4310'
              ? DEFAULT_POST_SERVER_URL
              : storedUrl
          return {
            profile: {
              ...createDefaultProfile(),
              ...parsed.profile,
              serverUrl,
              friends: Array.isArray(parsed.profile.friends) ? parsed.profile.friends : []
            },
            letters: Array.isArray(parsed.letters) ? parsed.letters : []
          }
        }
      }
    } catch {
      // Fall through to default state
    }

    const initial: MailboxState = {
      profile: createDefaultProfile(),
      letters: []
    }
    this.write(initial)
    return initial
  }

  write(state: MailboxState): MailboxState {
    mkdirSync(dirname(this.filePath), { recursive: true })
    writeFileSync(this.filePath, JSON.stringify(state, null, 2), 'utf-8')
    return state
  }

  saveProfile(profile: MailboxProfile): MailboxProfile {
    const current = this.read()
    this.write({ ...current, profile })
    return profile
  }

  saveLetters(letters: Letter[]): Letter[] {
    const current = this.read()
    this.write({ ...current, letters })
    return letters
  }
}
