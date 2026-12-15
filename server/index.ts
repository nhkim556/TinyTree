import { join } from 'path'
import { createFirestoreStore } from './firestoreStore'
import { createPostOfficeServer } from './postOffice'

const port = Number.parseInt(process.env.PORT ?? '4310', 10)
const host = process.env.HOST ?? '0.0.0.0'
const dataFilePath =
  process.env.TINYXMAS_POST_DATA ??
  process.env.TINYTREE_POST_DATA ??
  join(process.cwd(), 'post-data.json')

const useFirestore =
  process.env.USE_FIRESTORE === '1' || process.env.USE_FIRESTORE === 'true'
const firestore = useFirestore ? createFirestoreStore() : undefined
const statsAdminKey = process.env.STATS_ADMIN_KEY?.trim() || undefined

const postOffice = createPostOfficeServer({ dataFilePath, firestore, statsAdminKey })

postOffice
  .start(port, host)
  .then(({ url }) => {
    console.log(
      `[TinyTree PostOffice] listening on ${url} (storage: ${useFirestore ? 'firestore' : 'file/memory'})`
    )
  })
  .catch((err) => {
    console.error('[TinyTree PostOffice] failed to start:', err)
    process.exit(1)
  })
