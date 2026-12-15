import type { Letter, LetterStamp } from '../src/shared/types'
import type { DeviceTelemetryRecord } from './telemetry'

export interface FirestorePersistence {
  loadLetters: () => Promise<Letter[]>
  saveLetter: (letter: Letter) => Promise<void>
  markLetterRead: (letterId: string, readAt: string) => Promise<void>
  loadAnonymousBroadcasts: () => Promise<Array<{ senderCode: string; letter: Letter }>>
  saveAnonymousBroadcast: (senderCode: string, letter: Letter) => Promise<void>
  loadMailboxSecrets?: () => Promise<Map<string, string>>
  saveMailboxSecret?: (code: string, secretHash: string) => Promise<void>
  loadDevices?: () => Promise<DeviceTelemetryRecord[]>
  saveDevice?: (device: DeviceTelemetryRecord) => Promise<void>
}

interface FirestoreFieldValue {
  stringValue?: string
  booleanValue?: boolean
  arrayValue?: {
    values?: Array<{ stringValue?: string }>
  }
}

interface FirestoreDocument {
  name?: string
  fields?: Record<string, FirestoreFieldValue>
}

interface TokenCache {
  token: string
  expiresAtMs: number
}

const METADATA_TOKEN_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token'
const METADATA_PROJECT_URL =
  'http://metadata.google.internal/computeMetadata/v1/project/project-id'

export function letterToFirestoreFields(letter: Letter): Record<string, FirestoreFieldValue> {
  const fields: Record<string, FirestoreFieldValue> = {
    id: { stringValue: letter.id },
    fromCode: { stringValue: letter.fromCode },
    fromNickname: { stringValue: letter.fromNickname },
    toCode: { stringValue: letter.toCode },
    body: { stringValue: letter.body },
    stamp: { stringValue: letter.stamp },
    sentAt: { stringValue: letter.sentAt }
  }
  if (letter.readAt) {
    fields.readAt = { stringValue: letter.readAt }
  }
  if (letter.editedAt) {
    fields.editedAt = { stringValue: letter.editedAt }
  }
  if (letter.isAnonymous) {
    fields.isAnonymous = { booleanValue: true }
  }
  return fields
}

export function firestoreDocToLetter(doc: FirestoreDocument): Letter | null {
  const f = doc.fields
  if (!f?.id?.stringValue || !f.fromCode?.stringValue || !f.toCode?.stringValue || !f.body?.stringValue) {
    return null
  }
  return {
    id: f.id.stringValue,
    fromCode: f.fromCode.stringValue,
    fromNickname: f.fromNickname?.stringValue ?? '익명',
    toCode: f.toCode.stringValue,
    body: f.body.stringValue,
    stamp: (f.stamp?.stringValue as LetterStamp | undefined) ?? 'tree',
    sentAt: f.sentAt?.stringValue ?? new Date().toISOString(),
    readAt: f.readAt?.stringValue,
    editedAt: f.editedAt?.stringValue,
    isAnonymous: f.isAnonymous?.booleanValue
  }
}

export function createFirestoreStore(options: {
  projectId?: string
  databaseId?: string
  fetchFn?: typeof fetch
} = {}): FirestorePersistence {
  const fetchFn = options.fetchFn ?? fetch
  const databaseId = options.databaseId ?? '(default)'
  let resolvedProjectId =
    options.projectId || process.env.FIRESTORE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || ''
  let tokenCache: TokenCache | null = null

  const getProjectId = async (): Promise<string> => {
    if (resolvedProjectId) return resolvedProjectId
    const res = await fetchFn(METADATA_PROJECT_URL, {
      headers: { 'Metadata-Flavor': 'Google' }
    })
    if (!res.ok) throw new Error(`Failed to detect GCP project ID (${res.status})`)
    resolvedProjectId = (await res.text()).trim()
    return resolvedProjectId
  }

  const getAccessToken = async (): Promise<string> => {
    if (tokenCache && Date.now() < tokenCache.expiresAtMs) {
      return tokenCache.token
    }
    const res = await fetchFn(METADATA_TOKEN_URL, {
      headers: { 'Metadata-Flavor': 'Google' }
    })
    if (!res.ok) throw new Error(`Failed to fetch GCP metadata token (${res.status})`)
    const data = (await res.json()) as { access_token: string; expires_in?: number }
    const ttlMs = Math.max(60, (data.expires_in ?? 300) - 60) * 1000
    tokenCache = { token: data.access_token, expiresAtMs: Date.now() + ttlMs }
    return data.access_token
  }

  const baseUrl = async (): Promise<string> => {
    const projectId = await getProjectId()
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents`
  }

  const authHeaders = async (): Promise<Record<string, string>> => {
    const token = await getAccessToken()
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  }

  return {
    async loadLetters(): Promise<Letter[]> {
      const url = `${await baseUrl()}/tinytree_letters?pageSize=200`
      const res = await fetchFn(url, { headers: await authHeaders() })
      if (!res.ok) return []
      const data = (await res.json()) as { documents?: FirestoreDocument[] }
      const loaded: Letter[] = []
      for (const doc of data.documents ?? []) {
        const letter = firestoreDocToLetter(doc)
        if (letter) loaded.push(letter)
      }
      return loaded
    },

    async saveLetter(letter: Letter): Promise<void> {
      const url = `${await baseUrl()}/tinytree_letters/${encodeURIComponent(letter.id)}`
      const res = await fetchFn(url, {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({ fields: letterToFirestoreFields(letter) })
      })
      if (!res.ok) {
        throw new Error(`Firestore saveLetter failed (${res.status})`)
      }
    },

    async markLetterRead(letterId: string, readAt: string): Promise<void> {
      const url = `${await baseUrl()}/tinytree_letters/${encodeURIComponent(
        letterId
      )}?updateMask.fieldPaths=readAt`
      const res = await fetchFn(url, {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({ fields: { readAt: { stringValue: readAt } } })
      })
      if (!res.ok) {
        throw new Error(`Firestore markLetterRead failed (${res.status})`)
      }
    },

    async loadAnonymousBroadcasts(): Promise<Array<{ senderCode: string; letter: Letter }>> {
      const url = `${await baseUrl()}/tinytree_anonymous?pageSize=20`
      const res = await fetchFn(url, { headers: await authHeaders() })
      if (!res.ok) return []
      const data = (await res.json()) as { documents?: FirestoreDocument[] }
      const loaded: Array<{ senderCode: string; letter: Letter }> = []
      for (const doc of data.documents ?? []) {
        const letter = firestoreDocToLetter(doc)
        const senderCode = doc.fields?.senderCode?.stringValue ?? ''
        if (letter) loaded.push({ senderCode, letter })
      }
      return loaded.sort(
        (a, b) => new Date(a.letter.sentAt).getTime() - new Date(b.letter.sentAt).getTime()
      )
    },

    async saveAnonymousBroadcast(senderCode: string, letter: Letter): Promise<void> {
      const url = `${await baseUrl()}/tinytree_anonymous/${encodeURIComponent(letter.id)}`
      const fields = {
        ...letterToFirestoreFields(letter),
        senderCode: { stringValue: senderCode }
      }
      const res = await fetchFn(url, {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({ fields })
      })
      if (!res.ok) {
        throw new Error(`Firestore saveAnonymousBroadcast failed (${res.status})`)
      }
    },

    async loadMailboxSecrets(): Promise<Map<string, string>> {
      const url = `${await baseUrl()}/tinytree_mailboxes?pageSize=500`
      const res = await fetchFn(url, { headers: await authHeaders() })
      const map = new Map<string, string>()
      if (!res.ok) return map
      const data = (await res.json()) as { documents?: FirestoreDocument[] }
      for (const doc of data.documents ?? []) {
        const code = doc.fields?.code?.stringValue
        const secretHash = doc.fields?.secretHash?.stringValue
        if (code && secretHash) {
          map.set(code, secretHash)
        }
      }
      return map
    },

    async saveMailboxSecret(code: string, secretHash: string): Promise<void> {
      const url = `${await baseUrl()}/tinytree_mailboxes/${encodeURIComponent(code)}`
      const res = await fetchFn(url, {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({
          fields: {
            code: { stringValue: code },
            secretHash: { stringValue: secretHash }
          }
        })
      })
      if (!res.ok) {
        throw new Error(`Firestore saveMailboxSecret failed (${res.status})`)
      }
    },

    async loadDevices(): Promise<DeviceTelemetryRecord[]> {
      const loaded: DeviceTelemetryRecord[] = []
      const base = await baseUrl()
      let pageToken = ''
      for (let page = 0; page < 25; page++) {
        const query = pageToken
          ? `?pageSize=500&pageToken=${encodeURIComponent(pageToken)}`
          : '?pageSize=500'
        const res = await fetchFn(`${base}/tinytree_devices${query}`, {
          headers: await authHeaders()
        })
        if (res.status === 404) return loaded
        if (!res.ok) {
          throw new Error(`Firestore loadDevices failed (${res.status})`)
        }
        const data = (await res.json()) as {
          documents?: FirestoreDocument[]
          nextPageToken?: string
        }
        for (const doc of data.documents ?? []) {
          const f = doc.fields
          const codeHash = f?.codeHash?.stringValue
          if (!codeHash) continue
          const activeDays = (f.activeDays?.arrayValue?.values ?? [])
            .map((v) => v.stringValue)
            .filter((d): d is string => typeof d === 'string')
          loaded.push({
            codeHash,
            firstSeenAt: f.firstSeenAt?.stringValue ?? new Date().toISOString(),
            lastSeenAt: f.lastSeenAt?.stringValue ?? new Date().toISOString(),
            lastActiveDay: f.lastActiveDay?.stringValue ?? '',
            activeDays,
            appVersion: f.appVersion?.stringValue ?? 'legacy',
            platform: f.platform?.stringValue ?? 'unknown'
          })
        }
        if (!data.nextPageToken) return loaded
        pageToken = data.nextPageToken
      }
      throw new Error('Firestore loadDevices exceeded pagination cap')
    },

    async saveDevice(device: DeviceTelemetryRecord): Promise<void> {
      const url = `${await baseUrl()}/tinytree_devices/${encodeURIComponent(device.codeHash)}`
      const res = await fetchFn(url, {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({
          fields: {
            codeHash: { stringValue: device.codeHash },
            firstSeenAt: { stringValue: device.firstSeenAt },
            lastSeenAt: { stringValue: device.lastSeenAt },
            lastActiveDay: { stringValue: device.lastActiveDay },
            activeDays: {
              arrayValue: {
                values: device.activeDays.map((d) => ({ stringValue: d }))
              }
            },
            appVersion: { stringValue: device.appVersion },
            platform: { stringValue: device.platform }
          }
        })
      })
      if (!res.ok) {
        throw new Error(`Firestore saveDevice failed (${res.status})`)
      }
    }
  }
}
