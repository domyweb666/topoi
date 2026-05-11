import type { Card } from '../store/cardStore'

// 解析後的卡片本體 — 不含 placement(進庫不上板)
export type ParsedCard = Card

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
// 都沒有就整段當一張卡。
export function parsePastedMarkdown(text: string): ParsedCard[] {
  const trimmed = text.trim()
  if (!trimmed) return []

  // 1) 有 --- 就用這個切
  if (/\n---\s*\n/.test(trimmed)) {
    return trimmed
      .split(/\n---\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map(makeCard)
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
    return out.filter(Boolean).map(makeCard)
  }

  // 3) 整段當一張
  return [makeCard(trimmed)]
}

// === 2. 多選 .md 檔 ===
export async function parseFiles(files: File[]): Promise<ParsedCard[]> {
  const out: ParsedCard[] = []
  for (const f of files) {
    if (!/\.(md|markdown|txt)$/i.test(f.name)) continue
    const text = await f.text()
    const card = makeCard(text)
    // 把檔名(去副檔名)當第一行 H1 — 如果原文沒以 # 開頭
    const hasH1 = /^#\s+/.test(text.trim())
    if (!hasH1) {
      const title = f.name.replace(/\.(md|markdown|txt)$/i, '')
      card.md = `# ${title}\n\n${card.md}`
    }
    out.push(card)
  }
  return out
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
): Promise<ParsedCard[]> {
  const arr = Array.from(files).filter((f) => /\.(md|markdown)$/i.test(f.name))
  const out: ParsedCard[] = []
  for (const f of arr) {
    const text = await f.text()
    const card = makeCard(text)
    const relPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath ?? f.name
    // 確保開頭有標題(用檔名)
    const hasH1 = /^#\s+/.test(text.trim())
    if (!hasH1) {
      const title = f.name.replace(/\.(md|markdown)$/i, '')
      card.md = `# ${title}\n\n${card.md}`
    }
    if (opts.pathAsTag) {
      const dirs = relPath.split('/').slice(0, -1).filter(Boolean)
      // 過濾不合法 tag 字元(空白、標點)— 用底線替代
      const tagPath = dirs
        .map((d) => d.replace(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9_-]/gu, '_'))
        .filter(Boolean)
        .join('/')
      if (tagPath) card.md = `${card.md}\n\n#${tagPath}`
    }
    out.push(card)
  }
  return out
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
