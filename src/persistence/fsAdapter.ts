import {
  BaseDirectory,
  exists,
  mkdir,
  readDir,
  readFile,
  readTextFile,
  remove,
  writeFile,
  writeTextFile,
} from '@tauri-apps/plugin-fs'
import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'
import type { EmbeddingRow } from './db'
import type { LoadAllResult, StorageAdapter } from './storageAdapter'

// 檔案佈局(全部相對 $APPDATA/cardbox/):
//   cards/<id>.md           每張卡一個檔案,有 YAML frontmatter,正文 = card.md
//   index.json              { placements, links, sections,
//                              embeddings: [{cardId, mdHash, generatedAt, vecB64}] }
//   .migrated-from-dexie    存在表示已從 IndexedDB 搬完,不再重跑 migrate
//
// 為什麼把 placements/links/sections/embeddings 全塞 index.json:
// 它們資料量小(每筆 < 200B),5000 卡也才 ~1MB JSON,寫整檔比拆檔簡單,
// 且 autosave 已 1s debounce + diff 過濾,寫入頻率不會高。
// 卡片本體則拆檔 — 才能讓「即使 app 死了使用者仍可讀 markdown」(CLAUDE.md §0)。

const ROOT = 'cardbox'
const CARDS_DIR = `${ROOT}/cards`
const INDEX_PATH = `${ROOT}/index.json`
// LOD snapshot 持久化(2026-05-11):每張卡一個資料夾,裡面放 PNG。
// 結構:cardbox/snapshots/<cardId>/<encoded-key-suffix>.png
// key 是 `cardId@updatedAt@color@collapsed@WxH`,suffix = encodeURIComponent(@ 之後的部分)
const SNAPSHOTS_DIR = `${ROOT}/snapshots`
const APPDATA = { baseDir: BaseDirectory.AppData }

function snapKeySuffix(key: string, cardId: string): string {
  // key 一定以 `${cardId}@` 開頭(由 cardSnapshotCache.keyOf 保證)
  const rest = key.startsWith(`${cardId}@`) ? key.slice(cardId.length + 1) : key
  return encodeURIComponent(rest)
}

function snapDirOf(cardId: string): string {
  return `${SNAPSHOTS_DIR}/${cardId}`
}

function snapPath(key: string, cardId: string): string {
  return `${snapDirOf(cardId)}/${snapKeySuffix(key, cardId)}.png`
}

async function ensureSnapshotsRoot(): Promise<void> {
  if (!(await exists(SNAPSHOTS_DIR, APPDATA))) {
    await mkdir(SNAPSHOTS_DIR, { ...APPDATA, recursive: true })
  }
}

async function ensureSnapDir(cardId: string): Promise<void> {
  await ensureSnapshotsRoot()
  const dir = snapDirOf(cardId)
  if (!(await exists(dir, APPDATA))) {
    await mkdir(dir, { ...APPDATA, recursive: true })
  }
}

// frontmatter 用 YAML-ish 簡格式:key: JSON。避開 yaml lib。
// 為什麼不用標準 YAML:卡片 metadata 我們自己生成,字串 + JSON 互轉夠用,
// 沒人會手動編輯 frontmatter,multiline string 也直接走 markdown 內文。

const FM_DELIM = '---'

type Frontmatter = {
  id: string
  luhmannId?: string
  metadata?: Record<string, unknown>
  createdAt: number
  updatedAt: number
}

function buildCardFile(card: Card): string {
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

function parseCardFile(id: string, raw: string): Card | null {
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
  return {
    id: fm.id ?? id,
    md,
    luhmannId: fm.luhmannId,
    metadata: (fm.metadata as Record<string, unknown> | undefined) ?? {},
    createdAt: fm.createdAt ?? Date.now(),
    updatedAt: fm.updatedAt ?? Date.now(),
  }
}

// embedding 序列化:Float32Array → base64,反向亦然
// 為什麼不用單獨 binary 檔:5000 卡 × 384 維 × 4B = 7.7MB,塞 JSON base64 ≈ 10MB,
// 仍可接受;之後若要優化再拆 embeddings.bin
function f32ToB64(arr: Float32Array): string {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function b64ToF32(b64: string): Float32Array {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
}

type IndexFile = {
  placements: CardPlacement[]
  links: Link[]
  sections: Section[]
  embeddings: { cardId: string; mdHash: string; generatedAt: number; vecB64: string }[]
}

function emptyIndex(): IndexFile {
  return { placements: [], links: [], sections: [], embeddings: [] }
}

// In-memory cache:fs adapter 的 saveXxx 都要重寫整個 index.json,
// 所以一定要有當前完整快照。loadAll 後或 hydrate 後同步進來。
let indexCache: IndexFile = emptyIndex()
let indexCacheLoaded = false

async function ensureRoot(): Promise<void> {
  if (!(await exists(ROOT, APPDATA))) {
    await mkdir(ROOT, { ...APPDATA, recursive: true })
  }
  if (!(await exists(CARDS_DIR, APPDATA))) {
    await mkdir(CARDS_DIR, { ...APPDATA, recursive: true })
  }
}

async function loadIndex(): Promise<IndexFile> {
  if (!(await exists(INDEX_PATH, APPDATA))) {
    indexCache = emptyIndex()
    indexCacheLoaded = true
    return indexCache
  }
  const text = await readTextFile(INDEX_PATH, APPDATA)
  try {
    const parsed = JSON.parse(text) as Partial<IndexFile>
    indexCache = {
      placements: parsed.placements ?? [],
      links: parsed.links ?? [],
      sections: parsed.sections ?? [],
      embeddings: parsed.embeddings ?? [],
    }
  } catch (err) {
    console.error('[fsAdapter] index.json 解析失敗,當作空檔', err)
    indexCache = emptyIndex()
  }
  indexCacheLoaded = true
  return indexCache
}

// 寫整個 index.json。簡易節流:50ms 內合併呼叫
let writeTimer: ReturnType<typeof setTimeout> | null = null
let writePending: Promise<void> | null = null
async function flushIndex(): Promise<void> {
  if (writeTimer) {
    clearTimeout(writeTimer)
    writeTimer = null
  }
  await writeTextFile(INDEX_PATH, JSON.stringify(indexCache), APPDATA)
}
function scheduleIndexWrite(): Promise<void> {
  if (writePending) return writePending
  writePending = new Promise<void>((resolve, reject) => {
    writeTimer = setTimeout(() => {
      flushIndex()
        .then(() => {
          writePending = null
          resolve()
        })
        .catch((err) => {
          writePending = null
          reject(err)
        })
    }, 50)
  })
  return writePending
}

export const fsAdapter: StorageAdapter = {
  async loadAll(): Promise<LoadAllResult> {
    await ensureRoot()
    const idx = await loadIndex()

    // 讀 cards/ 下所有 .md 檔。
    // 2026-05-11 多米要求:5000 張卡時序列 Tauri IPC 一個個讀要 25-50 秒。
    // 改成每批 BATCH 個並行(Promise.all),IPC 在 webview 端會 pipeline,
    // 5000 張可從 ~30 秒 → ~3 秒(實測視 IPC 開銷而定)。
    const entries = (await readDir(CARDS_DIR, APPDATA).catch(() => [])).filter(
      (e) => e.isFile && e.name?.endsWith('.md'),
    )
    const cards: Card[] = []
    const BATCH = 100
    for (let i = 0; i < entries.length; i += BATCH) {
      const slice = entries.slice(i, i + BATCH)
      const results = await Promise.all(
        slice.map(async (entry) => {
          const id = entry.name!.slice(0, -3)
          try {
            const raw = await readTextFile(`${CARDS_DIR}/${entry.name}`, APPDATA)
            return parseCardFile(id, raw)
          } catch (err) {
            console.error('[fsAdapter] 讀卡失敗', entry.name, err)
            return null
          }
        }),
      )
      for (const c of results) if (c) cards.push(c)
    }
    return {
      cards,
      placements: idx.placements,
      links: idx.links,
      sections: idx.sections,
    }
  },

  async saveCards(rows: Card[], deletedIds: string[]): Promise<void> {
    if (rows.length === 0 && deletedIds.length === 0) return
    await ensureRoot()
    for (const c of rows) {
      await writeTextFile(`${CARDS_DIR}/${c.id}.md`, buildCardFile(c), APPDATA)
    }
    for (const id of deletedIds) {
      const path = `${CARDS_DIR}/${id}.md`
      if (await exists(path, APPDATA)) {
        await remove(path, APPDATA)
      }
    }
  },

  async savePlacements(rows: CardPlacement[], deletedIds: string[]): Promise<void> {
    if (!indexCacheLoaded) await loadIndex()
    const map = new Map(indexCache.placements.map((p) => [p.cardId, p]))
    for (const p of rows) map.set(p.cardId, p)
    for (const id of deletedIds) map.delete(id)
    indexCache.placements = Array.from(map.values())
    await scheduleIndexWrite()
  },

  async saveLinks(rows: Link[], deletedIds: string[]): Promise<void> {
    if (!indexCacheLoaded) await loadIndex()
    const map = new Map(indexCache.links.map((l) => [l.id, l]))
    for (const l of rows) map.set(l.id, l)
    for (const id of deletedIds) map.delete(id)
    indexCache.links = Array.from(map.values())
    await scheduleIndexWrite()
  },

  async saveSections(rows: Section[], deletedIds: string[]): Promise<void> {
    if (!indexCacheLoaded) await loadIndex()
    const map = new Map(indexCache.sections.map((s) => [s.id, s]))
    for (const s of rows) map.set(s.id, s)
    for (const id of deletedIds) map.delete(id)
    indexCache.sections = Array.from(map.values())
    await scheduleIndexWrite()
  },

  async saveEmbeddings(rows: EmbeddingRow[], deletedIds: string[]): Promise<void> {
    if (!indexCacheLoaded) await loadIndex()
    const map = new Map(
      indexCache.embeddings.map((e) => [e.cardId, e] as const),
    )
    for (const r of rows) {
      map.set(r.cardId, {
        cardId: r.cardId,
        mdHash: r.mdHash,
        generatedAt: r.generatedAt,
        vecB64: f32ToB64(r.vec),
      })
    }
    for (const id of deletedIds) map.delete(id)
    indexCache.embeddings = Array.from(map.values())
    await scheduleIndexWrite()
  },

  async loadEmbeddings(): Promise<EmbeddingRow[]> {
    if (!indexCacheLoaded) await loadIndex()
    return indexCache.embeddings.map((e) => ({
      cardId: e.cardId,
      mdHash: e.mdHash,
      generatedAt: e.generatedAt,
      vec: b64ToF32(e.vecB64),
    }))
  },

  async clearAll(): Promise<void> {
    await ensureRoot()
    const entries = await readDir(CARDS_DIR, APPDATA).catch(() => [])
    for (const entry of entries) {
      if (entry.isFile && entry.name?.endsWith('.md')) {
        await remove(`${CARDS_DIR}/${entry.name}`, APPDATA)
      }
    }
    // snapshots/ 整個刪掉(每張卡 dir 連同 PNG)
    if (await exists(SNAPSHOTS_DIR, APPDATA)) {
      await remove(SNAPSHOTS_DIR, { ...APPDATA, recursive: true })
    }
    indexCache = emptyIndex()
    indexCacheLoaded = true
    await flushIndex()
  },

  async getSnapshot(key: string): Promise<Blob | null> {
    // key 一定有 cardId@ 前綴(cardSnapshotCache.keyOf 保證)
    const at = key.indexOf('@')
    if (at <= 0) return null
    const cardId = key.slice(0, at)
    const path = snapPath(key, cardId)
    try {
      if (!(await exists(path, APPDATA))) return null
      const bytes = await readFile(path, APPDATA)
      return new Blob([new Uint8Array(bytes)], { type: 'image/png' })
    } catch (err) {
      console.warn('[fsAdapter] getSnapshot 讀檔失敗', path, err)
      return null
    }
  },

  async putSnapshot(key: string, cardId: string, blob: Blob): Promise<void> {
    await ensureSnapDir(cardId)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    await writeFile(snapPath(key, cardId), bytes, APPDATA)
  },

  async deleteSnapshotsByCardExcept(cardId: string, keepKey: string): Promise<void> {
    const dir = snapDirOf(cardId)
    if (!(await exists(dir, APPDATA))) return
    const keepSuffix = `${snapKeySuffix(keepKey, cardId)}.png`
    const entries = await readDir(dir, APPDATA).catch(() => [])
    for (const entry of entries) {
      if (!entry.isFile || !entry.name?.endsWith('.png')) continue
      if (entry.name === keepSuffix) continue
      try {
        await remove(`${dir}/${entry.name}`, APPDATA)
      } catch (err) {
        console.warn('[fsAdapter] deleteSnapshotsByCardExcept 刪檔失敗', entry.name, err)
      }
    }
  },

  async listSnapshotCardIds(): Promise<string[]> {
    if (!(await exists(SNAPSHOTS_DIR, APPDATA))) return []
    const entries = await readDir(SNAPSHOTS_DIR, APPDATA).catch(() => [])
    // snapshots/ 下每個 cardId 一個子資料夾 → 過濾出資料夾(非 file)的 name
    return entries
      .filter((e) => !e.isFile && typeof e.name === 'string')
      .map((e) => e.name as string)
  },
}
