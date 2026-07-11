import type { Card, CardMetadata } from '../store/cardStore'

// 卡片檔 ↔ Card 物件的純轉換,以及 embedding Float32 ↔ base64。
// 全是無副作用的編碼函式,跟檔案 IO 解耦(fsAdapter 負責讀寫)。

// frontmatter 用 YAML-ish 簡格式:key: JSON。避開 yaml lib。
// 為什麼不用標準 YAML:卡片 metadata 我們自己生成,字串 + JSON 互轉夠用,
// 沒人會手動編輯 frontmatter,multiline string 也直接走 markdown 內文。

const FM_DELIM = '---'

type Frontmatter = {
  id: string
  luhmannId?: string
  // 磁碟來的資料實際上未驗證(JSON.parse 任意值),已知 key 的 runtime
  // 防禦在讀取端(如 extractCardTags 的 Array.isArray)
  metadata?: CardMetadata
  createdAt: number
  updatedAt: number
}

export function buildCardFile(card: Card): string {
  const fm: Frontmatter = {
    id: card.id,
    luhmannId: card.luhmannId,
    metadata: card.metadata,
    createdAt: card.createdAt,
    updatedAt: card.updatedAt,
  }
  const lines: string[] = [FM_DELIM]
  for (const [k, v] of Object.entries(fm)) {
    if (v === undefined) continue
    lines.push(`${k}: ${JSON.stringify(v)}`)
  }
  lines.push(FM_DELIM)
  lines.push('')
  return lines.join('\n') + card.md
}

export function parseCardFile(id: string, raw: string): Card | null {
  const lines = raw.split('\n')
  if (lines[0]?.trim() !== FM_DELIM) {
    // 沒有 frontmatter,把整個檔案當 md,其他欄位填預設
    const now = Date.now()
    return { id, md: raw, metadata: {}, createdAt: now, updatedAt: now }
  }
  let i = 1
  const fm: Partial<Frontmatter> = {}
  while (i < lines.length && lines[i].trim() !== FM_DELIM) {
    const line = lines[i]
    const colonAt = line.indexOf(':')
    if (colonAt > 0) {
      const key = line.slice(0, colonAt).trim()
      const valStr = line.slice(colonAt + 1).trim()
      try {
        ;(fm as Record<string, unknown>)[key] = JSON.parse(valStr)
      } catch {
        ;(fm as Record<string, unknown>)[key] = valStr
      }
    }
    i++
  }
  // 跳過尾巴的 --- 和空白行
  i++
  if (lines[i] === '') i++
  const md = lines.slice(i).join('\n')
  // L5:檔名才是 id 的權威來源。使用者手動複製 cards/<id>.md 時 frontmatter id 不會跟著改,
  // 若以 frontmatter 為準,兩張卡同 id 互蓋,而刪卡只 remove <id>.md,副本每次啟動都復活
  // (殭屍卡)。以檔名為準,下次 autosave 重寫檔案時 frontmatter 會自動修正。
  if (typeof fm.id === 'string' && fm.id !== id) {
    console.warn(`[cardFileCodec] ${id}.md 的 frontmatter id(${fm.id})與檔名不符,以檔名為準`)
  }
  return {
    id,
    md,
    luhmannId: fm.luhmannId,
    metadata: fm.metadata ?? {},
    createdAt: fm.createdAt ?? Date.now(),
    updatedAt: fm.updatedAt ?? Date.now(),
  }
}

// embedding 序列化:Float32Array → base64,反向亦然
// 為什麼不用單獨 binary 檔:5000 卡 × 384 維 × 4B = 7.7MB,塞 JSON base64 ≈ 10MB,
// 仍可接受;之後若要優化再拆 embeddings.bin
export function f32ToB64(arr: Float32Array): string {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

export function b64ToF32(b64: string): Float32Array {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
}
