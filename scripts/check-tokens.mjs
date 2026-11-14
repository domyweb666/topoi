// 擋寫死的色碼與字級(2026-11-01,Windows UIUX tokens 輪)。
// 畫面只准用設計代號(src/design/,domy-design 產生;藕記自己的在 App.css 開頭);真的要寫死,在那一行加「例外:原因」。
// 為什麼不靠 lint 規則:CSS 沒有 eslint,而且例外要寫原因,規則外掛表達不了。
// 用法:node scripts/check-tokens.mjs(npm run lint:tokens)。有命中就 exit 1。
//   --staged:只查這次要 commit 的檔(git 暫存區裡的內容),給 commit 前檢查(.githooks/pre-commit)用。
//   同一個資料夾常有別的會話在改檔,掃整個工作目錄會被別人還沒 commit 的改動擋下來
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const SRC = join(ROOT, 'src')

// 這些檔的色碼是資料或畫在 canvas 上(canvas 讀不到 CSS 變數),整檔略過
const SKIP_FILES = [
  'card/cardColors.ts',
  'section/sectionColors.ts',
  'card/markdown/highlightColors.ts',
  'persistence/export.ts', // 匯出 PNG 的白紙底
]
const SKIP_DIRS = ['canvas/', 'design/'] // canvas 2D 只吃色碼字串;design/ 是 domy-design 產生的代號本身

const HEX = /#[0-9a-fA-F]{3,8}\b/
const CSS_PX = /font-size:\s*[0-9.]+px/
// 圓角與陰影(2026-11-14 第三步):圓角用 --r-*,陰影用 --ap-shadow-* / --ap-ring。
// 細框(0 0 0 0.5px var(--ap-sep))是框線的意思,放行
const CSS_RADIUS = /\bborder(-(top|bottom)-(left|right))?-radius:\s*[^;]*\b[1-9][0-9.]*px/
function badShadow(code) {
  const m = code.match(/\bbox-shadow:\s*([^;]*)/)
  if (!m) return false
  const rest = m[1].replace(/var\([^()]*(\([^()]*\))?[^()]*\)/g, '').replace(/\b0 0 0 [0-9.]+px\b/g, '').replace(/\binset\b/g, '')
  return /[1-9][0-9.]*px|rgba?\(|#[0-9a-fA-F]/.test(rest)
}
// 色碼可以不在字串開頭:`outline: '2px solid #8b5a71'` 這種寫法以前漏抓(2026-11-01 手動找到兩處)
const TSX_HEX = /\b(color|background\w*|border\w*|outline\w*|boxShadow|textShadow|fill|stroke)\s*:\s*['"`][^'"`]*#[0-9a-fA-F]{3,8}\b/
const TSX_FS = /fontSize:\s*[0-9]/

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

// 要查的檔:[相對 src/ 的路徑, 讀內容的函式]
function targets() {
  if (!process.argv.includes('--staged')) {
    return walk(SRC).map((file) => [relative(SRC, file).split(sep).join('/'), () => readFileSync(file, 'utf8')])
  }
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z', '--', 'src')
    .split('\0')
    .filter(Boolean)
    .map((path) => [path.slice('src/'.length), () => git('show', `:${path}`)])
}

const hits = []
for (const [rel, read] of targets()) {
  if (rel.includes('.test.') || SKIP_FILES.includes(rel) || SKIP_DIRS.some((d) => rel.startsWith(d))) continue
  const isCss = rel.endsWith('.css')
  if (!isCss && !/\.tsx?$/.test(rel)) continue
  let inRoot = false
  read()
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
      const bad = isCss
        ? HEX.test(code) || CSS_PX.test(code) || CSS_RADIUS.test(code) || badShadow(code)
        : TSX_HEX.test(code) || TSX_FS.test(code)
      if (bad) hits.push(`src/${rel}:${i + 1}  ${s}`)
    })
}

if (hits.length) {
  console.error(`[check-tokens] 寫死的色碼、字級、圓角或陰影 ${hits.length} 處(改用 --ap-* / --cb-* / --fs-* / --r-* / --ap-shadow-* 代號,或在那一行寫「例外:原因」):`)
  for (const h of hits) console.error('  ' + h)
  process.exit(1)
}
console.log('[check-tokens] 沒有寫死的色碼、字級、圓角與陰影')
