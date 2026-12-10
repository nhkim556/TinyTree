import { readdirSync, readFileSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'

const rootDir = resolve(process.cwd())
const rendererDir = join(rootDir, 'out', 'renderer')
const assetsDir = join(rendererDir, 'assets')
const outFile = process.argv[2]
  ? resolve(process.argv[2])
  : join(rootDir, 'out', 'tinytree-preview.html')

const assetFiles = readdirSync(assetsDir)
const cssFile = assetFiles.find((f) => f.endsWith('.css'))
const jsFile = assetFiles.find((f) => f.endsWith('.js'))

if (!cssFile || !jsFile) {
  console.error('Built renderer assets not found. Run `pnpm build` first.')
  process.exit(1)
}

const css = readFileSync(join(assetsDir, cssFile), 'utf-8')
// Prevent literal </script> sequences inside bundled JS from closing the inline script tag
const js = readFileSync(join(assetsDir, jsFile), 'utf-8').replace(/<\/script>/gi, '<\\/script>')

const html = `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>TinyTree Live Interactive Preview</title>
    <style>
${css}
      html, body {
        min-height: 100vh;
        background: radial-gradient(circle at 50% 25%, #1e293b 0%, #0f172a 60%, #020617 100%);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: flex-end;
        padding: 16px 16px 24px;
      }
      .preview-header {
        position: fixed;
        top: 12px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 99;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 7px 14px;
        border-radius: 999px;
        border: 1px solid rgba(148, 163, 184, 0.35);
        background: rgba(15, 23, 42, 0.88);
        color: #e2e8f0;
        font-size: 12px;
        white-space: nowrap;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
      }
      .preview-header strong {
        color: #86efac;
      }
      #root {
        width: 400px;
        height: 780px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }
      .overlay-root.web-preview-mode {
        background: transparent;
      }
    </style>
  </head>
  <body>
    <div class="preview-header">
      <strong>🎄 TinyTree 라이브 프리뷰</strong>
      <span>트리(꾸미기·D-Day) · 게시판(할 일) · 가로등(일정/집중) · 우체통 클릭!</span>
    </div>
    <div id="root"></div>
    <script type="module">
${js}
    </script>
  </body>
</html>
`

writeFileSync(outFile, html, 'utf-8')
console.log(`[TinyTree Preview] Wrote self-contained interactive preview to ${outFile}`)
