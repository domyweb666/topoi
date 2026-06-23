import {
  exists,
  mkdir,
  readDir,
  readFile,
  readTextFile,
  remove,
  writeFile,
  writeTextFile,
} from '@tauri-apps/plugin-fs'
import { appDataDir } from '@tauri-apps/api/path'
import {
  buildCardFile,
  parseCardFile,
  f32ToB64,
  b64ToF32,
} from './cardFileCodec'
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

export const ROOT = 'cardbox'
const CARDS_DIR = `${ROOT}/cards`
const INDEX_PATH = `${ROOT}/index.json`
// LOD snapshot 持久化(2026-05-11):每張卡一個資料夾,裡面放 PNG。
// 結構:cardbox/snapshots/<cardId>/<encoded-key-suffix>.png
// key 是 `cardId@updatedAt@color@collapsed@WxH`,suffix = encodeURIComponent(@ 之後的部分)
const SNAPSHOTS_DIR = `${ROOT}/snapshots`

// Win 上 BaseDirectory.AppData + 相對路徑會接出混合分隔符。改用 appDataDir() 取絕對路徑,
// 並把 rel 的 / 換成原生分隔符,組出乾淨的 `C:\...\tw.domi.cardbox\cardbox\index.json`。
// 注意:Tauri fs scope 的 $APPDATA 變數在 Windows 比不到 canonicalize 後的路徑,
// 真正放行靠 capabilities 的 `**`(細節見 memory/project_tauri_win_fsscope.md)。
//
// 資料夾位置覆寫(2026-06-24 需求 1):若 localStorage 有 DATA_DIR_KEY,base 改用該路徑,
// 讓使用者把資料指到 Google Drive 等同步資料夾(換電腦資料不變)。沒設就用 $APPDATA。
// 用 localStorage 而非檔案存這個設定,是為了避開「設定要存哪」的雞生蛋問題。
export const DATA_DIR_KEY = 'cardbox.dataDir'
let appDataBase: string | null = null
let pathSep = '/'
async function resolveBase(): Promise<string> {
  let override: string | null
  try {
    override = localStorage.getItem(DATA_DIR_KEY)
  } catch {
    override = null
  }
  const raw = override && override.trim().length > 0 ? override : await appDataDir()
  return raw.replace(/[\\/]+$/, '')
}
async function abs(rel: string): Promise<string> {
  if (appDataBase === null) {
    const base = await resolveBase()
    pathSep = base.includes('\\') ? '\\' : '/'
    appDataBase = base
  }
  return appDataBase + pathSep + rel.split('/').join(pathSep)
}

// 對外露出絕對路徑(備份 / 資料夾搬移要直接讀寫 cardbox/ 底下的檔)。
// rel 用 / 分隔(如 'cards' / 'index.json'),回傳原生分隔符的絕對路徑。
export function cardboxPath(rel: string): Promise<string> {
  return abs(rel)
}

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
  if (!(await exists(await abs(SNAPSHOTS_DIR)))) {
    await mkdir(await abs(SNAPSHOTS_DIR), { recursive: true })
  }
}

async function ensureSnapDir(cardId: string): Promise<void> {
  await ensureSnapshotsRoot()
  const dir = snapDirOf(cardId)
  if (!(await exists(await abs(dir)))) {
    await mkdir(await abs(dir), { recursive: true })
  }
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
  if (!(await exists(await abs(ROOT)))) {
    await mkdir(await abs(ROOT), { recursive: true })
  }
  if (!(await exists(await abs(CARDS_DIR)))) {
    await mkdir(await abs(CARDS_DIR), { recursive: true })
  }
}

async function loadIndex(): Promise<IndexFile> {
  if (!(await exists(await abs(INDEX_PATH)))) {
    indexCache = emptyIndex()
    indexCacheLoaded = true
    return indexCache
  }
  const text = await readTextFile(await abs(INDEX_PATH))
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
  await writeTextFile(await abs(INDEX_PATH), JSON.stringify(indexCache))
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
    const entries = (await readDir(await abs(CARDS_DIR)).catch(() => [])).filter(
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
            const raw = await readTextFile(await abs(`${CARDS_DIR}/${entry.name}`))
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
      await writeTextFile(await abs(`${CARDS_DIR}/${c.id}.md`), buildCardFile(c))
    }
    for (const id of deletedIds) {
      const path = await abs(`${CARDS_DIR}/${id}.md`)
      if (await exists(path)) {
        await remove(path)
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
    const entries = await readDir(await abs(CARDS_DIR)).catch(() => [])
    for (const entry of entries) {
      if (entry.isFile && entry.name?.endsWith('.md')) {
        await remove(await abs(`${CARDS_DIR}/${entry.name}`))
      }
    }
    // snapshots/ 整個刪掉(每張卡 dir 連同 PNG)
    if (await exists(await abs(SNAPSHOTS_DIR))) {
      await remove(await abs(SNAPSHOTS_DIR), { recursive: true })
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
    const path = await abs(snapPath(key, cardId))
    try {
      if (!(await exists(path))) return null
      const bytes = await readFile(path)
      return new Blob([new Uint8Array(bytes)], { type: 'image/png' })
    } catch (err) {
      console.warn('[fsAdapter] getSnapshot 讀檔失敗', path, err)
      return null
    }
  },

  async putSnapshot(key: string, cardId: string, blob: Blob): Promise<void> {
    await ensureSnapDir(cardId)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    await writeFile(await abs(snapPath(key, cardId)), bytes)
  },

  async deleteSnapshotsByCardExcept(cardId: string, keepKey: string): Promise<void> {
    const dir = snapDirOf(cardId)
    if (!(await exists(await abs(dir)))) return
    const keepSuffix = `${snapKeySuffix(keepKey, cardId)}.png`
    const entries = await readDir(await abs(dir)).catch(() => [])
    for (const entry of entries) {
      if (!entry.isFile || !entry.name?.endsWith('.png')) continue
      if (entry.name === keepSuffix) continue
      try {
        await remove(await abs(`${dir}/${entry.name}`))
      } catch (err) {
        console.warn('[fsAdapter] deleteSnapshotsByCardExcept 刪檔失敗', entry.name, err)
      }
    }
  },

  async deleteSnapshotsByCard(cardId: string): Promise<void> {
    const dir = snapDirOf(cardId)
    const absDir = await abs(dir)
    if (!(await exists(absDir))) return
    // 整個 cardId 資料夾連同裡面所有 PNG 一起刪
    await remove(absDir, { recursive: true })
  },

  async listSnapshotCardIds(): Promise<string[]> {
    if (!(await exists(await abs(SNAPSHOTS_DIR)))) return []
    const entries = await readDir(await abs(SNAPSHOTS_DIR)).catch(() => [])
    // snapshots/ 下每個 cardId 一個子資料夾 → 過濾出資料夾(非 file)的 name
    return entries
      .filter((e) => !e.isFile && typeof e.name === 'string')
      .map((e) => e.name as string)
  },
}
