import type { Card } from '../store/cardStore'
import { decodeFile, fixMojibake, normalizeEol } from './textDecode'

// 解析後的卡片本體 — 不含 placement(進庫不上板)
export type ParsedCard = Card

// 匯入過程的逐項記錄(給結果報告用):去重 / 空白 / 編碼警告等
export type ImportRecord = { name: string; reason: string }

// parser 統一輸出:解析出來的卡 + 過程中的警告(如編碼疑慮,已匯入但要提醒)
export type ParseOutput = { cards: ParsedCard[]; warnings: ImportRecord[] }

function newCardId(): string {
  return crypto.randomUUID()
}

function makeCard(md: string): ParsedCard {
  const now = Date.now()
  return {
    id: newCardId(),
    md: md.trim(),
    metadata: {},
    createdAt: now,
    updatedAt: now,
  }
}

// === 1. 貼上 markdown ===
//
// 拆卡規則:優先用 `---` 分隔線(yaml-style 也可),
// 沒有的話退而用「### 或更高層的 heading」當卡片邊界。
// 都沒有就整段當一張卡。貼進來的文字也順手過一次 mojibake 修復。
export function parsePastedMarkdown(text: string): ParseOutput {
  // 剪貼簿在 Windows 上常帶 CRLF,跟檔案匯入一樣先正規化
  const trimmed = normalizeEol(fixMojibake(text)).trim()
  if (!trimmed) return { cards: [], warnings: [] }

  // 1) 有 --- 就用這個切
  if (/\n---\s*\n/.test(trimmed)) {
    const cards = trimmed
      .split(/\n---\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map(makeCard)
    return { cards, warnings: [] }
  }

  // 2) 有 # / ## / ### 標題就以標題當切點
  const lines = trimmed.split('\n')
  const isHeading = (l: string) => /^#{1,3}\s+\S/.test(l)
  const hasHeading = lines.some(isHeading)
  if (hasHeading) {
    const out: string[] = []
    let buf: string[] = []
    for (const line of lines) {
      if (isHeading(line) && buf.length > 0) {
        out.push(buf.join('\n').trim())
        buf = []
      }
      buf.push(line)
    }
    if (buf.length > 0) out.push(buf.join('\n').trim())
    return { cards: out.filter(Boolean).map(makeCard), warnings: [] }
  }

  // 3) 整段當一張
  return { cards: [makeCard(trimmed)], warnings: [] }
}

// 讀單一檔:偵測編碼(Big5 / GB / UTF-8),lossy 就記一筆警告
async function readCardFromFile(
  f: File,
  stripExt: RegExp,
  warnings: ImportRecord[],
): Promise<ParsedCard> {
  const { text, lossy } = await decodeFile(f)
  if (lossy) warnings.push({ name: f.name, reason: '編碼可能有誤,匯入了但請檢查內容' })
  const card = makeCard(text)
  // 沒有 # 標題就用檔名當 H1
  const hasH1 = /^#\s+/.test(text.trim())
  if (!hasH1) {
    const title = f.name.replace(stripExt, '')
    card.md = `# ${title}\n\n${card.md}`
  }
  return card
}

// === 2. 多選 .md 檔 ===
export async function parseFiles(files: File[]): Promise<ParseOutput> {
  const warnings: ImportRecord[] = []
  const cards: ParsedCard[] = []
  for (const f of files) {
    if (!/\.(md|markdown|txt)$/i.test(f.name)) continue
    cards.push(await readCardFromFile(f, /\.(md|markdown|txt)$/i, warnings))
  }
  return { cards, warnings }
}

// === 3. 整個資料夾(webkitdirectory)===
//
// File.webkitRelativePath = "myvault/notes/sub/foo.md"
// 用路徑(去檔名)當 tag,自動加在 md 末尾
export type FolderImportOptions = {
  pathAsTag: boolean
}

export async function parseFolder(
  files: FileList,
  opts: FolderImportOptions,
): Promise<ParseOutput> {
  const arr = Array.from(files).filter((f) => /\.(md|markdown)$/i.test(f.name))
  const warnings: ImportRecord[] = []
  const cards: ParsedCard[] = []
  for (const f of arr) {
    const card = await readCardFromFile(f, /\.(md|markdown)$/i, warnings)
    const relPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath ?? f.name
    if (opts.pathAsTag) {
      const dirs = relPath.split('/').slice(0, -1).filter(Boolean)
      // 過濾不合法 tag 字元(空白、標點)— 用底線替代
      const tagPath = dirs
        .map((d) => d.replace(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9_-]/gu, '_'))
        .filter(Boolean)
        .join('/')
      if (tagPath) card.md = `${card.md}\n\n#${tagPath}`
    }
    cards.push(card)
  }
  return { cards, warnings }
}

// === 4. Heptabase / Obsidian 匯出 ===
//
// 兩家共通的最小公約數 = markdown 檔。
// Obsidian 匯出 = vault 資料夾,跟 parseFolder 完全等價。
// Heptabase 匯出 = zip 包含 All-Data.json + cards/*.md,當前先當「資料夾模式」處理(.md 在裡頭)。
// 真正的 metadata(白板位置、連線)留給後續 chunk。
//
// 入口參數同 parseFolder,只是 modal UI 層面區分提示
export const parseHeptabaseOrObsidian = parseFolder
