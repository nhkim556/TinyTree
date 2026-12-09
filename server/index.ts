import { join } from 'path'
import { createPostOfficeServer } from './postOffice'

const port = Number.parseInt(process.env.PORT ?? '4310', 10)
const host = process.env.HOST ?? '0.0.0.0'
const dataFilePath =
  process.env.TINYXMAS_POST_DATA ??
  process.env.TINYTREE_POST_DATA ??
  join(process.cwd(), 'post-data.json')

const postOffice = createPostOfficeServer({ dataFilePath })

postOffice
  .start(port, host)
  .then(({ url }) => {
    console.log(`[TinyTree PostOffice] listening on ${url}`)
  })
  .catch((err) => {
    console.error('[TinyTree PostOffice] failed to start:', err)
    process.exit(1)
  })
