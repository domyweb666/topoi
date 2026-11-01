// 擋寫死的色碼與字級(2026-11-01,Windows UIUX tokens 輪)。
// 畫面只准用 theme-apple.css 開頭的代號;真的要寫死,在那一行加「例外:原因」。
// 為什麼不靠 lint 規則:CSS 沒有 eslint,而且例外要寫原因,規則外掛表達不了。
// 用法:node scripts/check-tokens.mjs(npm run lint:tokens)。有命中就 exit 1。
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const SRC = join(ROOT, 'src')

// 這些檔的色碼是資料或畫在 canvas 上(canvas 讀不到 CSS 變數),整檔略過
const SKIP_FILES = [
  'card/cardColors.ts',
  'section/sectionColors.ts',
  'card/markdown/highlightColors.ts',
  'link/LinkRenderer.tsx', // 跟 canvas 畫的連線同色
  'persistence/export.ts', // 匯出 PNG 的白紙底
]
const SKIP_DIRS = ['canvas/'] // canvas 2D 只吃色碼字串

const HEX = /#[0-9a-fA-F]{3,8}\b/
const CSS_PX = /font-size:\s*[0-9.]+px/
const TSX_HEX = /\b(color|background|backgroundColor|border|borderColor|fill|stroke)\s*:\s*['"]#[0-9a-fA-F]{3,8}['"]/
const TSX_FS = /fontSize:\s*[0-9]/

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

const hits = []
for (const file of walk(SRC)) {
  const rel = relative(SRC, file).split(sep).join('/')
  if (rel.includes('.test.') || SKIP_FILES.includes(rel) || SKIP_DIRS.some((d) => rel.startsWith(d))) continue
  const isCss = rel.endsWith('.css')
  if (!isCss && !/\.tsx?$/.test(rel)) continue
  let inRoot = false
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      const s = line.trim()
      if (isCss) {
        // :root 是代號本身的定義處,色碼只准出現在這裡
        if (s.startsWith(':root')) inRoot = true
        if (inRoot) {
          if (s === '}') inRoot = false
          return
        }
      }
      if (line.includes('例外') || s.startsWith('/*') || s.startsWith('*') || s.startsWith('//')) return
      const code = line.split('/*')[0]
      const bad = isCss ? HEX.test(code) || CSS_PX.test(code) : TSX_HEX.test(code) || TSX_FS.test(code)
      if (bad) hits.push(`src/${rel}:${i + 1}  ${s}`)
    })
}

if (hits.length) {
  console.error(`[check-tokens] 寫死的色碼或字級 ${hits.length} 處(改用 --ap-* / --cb-* / --fs-* 代號,或在那一行寫「例外:原因」):`)
  for (const h of hits) console.error('  ' + h)
  process.exit(1)
}
console.log('[check-tokens] 沒有寫死的色碼與字級')
