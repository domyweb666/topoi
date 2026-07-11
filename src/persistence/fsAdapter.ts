import {
  exists,
  mkdir,
  readDir,
  readTextFile,
  remove,
} from '@tauri-apps/plugin-fs'
import { appDataDir } from '@tauri-apps/api/path'
import { writeTextFileAtomic } from './atomicWrite'
import {
  buildCardFile,
  parseCardFile,
  f32ToB64,
  b64ToF32,
} from './cardFileCodec'
import { createFsSnapshots } from './fsSnapshots'
import { createDataSafety, CURRENT_SCHEMA_VERSION } from './dataSafety'
import { appToast } from '../app/dialogStore'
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

// snapshot 的 fs 讀寫拆到 fsSnapshots.ts(§2.1),這裡只把 abs + snapshots 根目錄餵進去。
const fsSnapshots = createFsSnapshots(abs, SNAPSHOTS_DIR)
// 資料安全網(2026-06-28):備份壞檔 / 升級前整包備份。詳見 dataSafety.ts。
const dataSafety = createDataSafety(abs)

type IndexFile = {
  // schemaVersion / appVersion:更新 app 不毀資料的依據(見 dataSafety.ts)。
  // 舊檔沒有這兩個欄位 → 視為 schemaVersion 1、appVersion 未知,不會誤觸發備份。
  schemaVersion: number
  appVersion?: string
  placements: CardPlacement[]
  links: Link[]
  sections: Section[]
  embeddings: { cardId: string; mdHash: string; generatedAt: number; vecB64: string }[]
}

function emptyIndex(): IndexFile {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    placements: [],
    links: [],
    sections: [],
    embeddings: [],
  }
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
      // 舊檔沒有 schemaVersion → 當作 1(現行版本),不會誤判成需要升級。
      schemaVersion:
        typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1,
      appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : undefined,
      placements: parsed.placements ?? [],
      links: parsed.links ?? [],
      sections: parsed.sections ?? [],
      embeddings: parsed.embeddings ?? [],
    }
  } catch (err) {
    // 防線 B:解析失敗「不」靜默清空(那會讓接下來的 autosave 用空資料覆蓋掉真資料,
    // 位置 / 連結就此消失)。先把壞檔改名備份,再以空 index 繼續 —— 卡片內文仍安全。
    console.error('[fsAdapter] index.json 解析失敗,備份壞檔後以空 index 繼續', err)
    await dataSafety.backupCorruptIndex()
    indexCache = emptyIndex()
  }
  indexCacheLoaded = true
  return indexCache
}

// 防線 C:啟動時比對「上次寫入的 app 版本」與當前版本。版本前進(更新過 app)或
// schema 落後時,先整包備份 cards/ + index.json,再戳上當前版本。
// 第一次採用本機制時 appVersion 還是 undefined → 只戳版本不備份(沒有舊版可比、
// 也避免每個人升級當下都被迫備份)。之後每次版本變動都受保護。
async function runUpgradeCheck(): Promise<void> {
  const current = await dataSafety.currentAppVersion()
  const stored = indexCache.appVersion
  const schemaOld = indexCache.schemaVersion < CURRENT_SCHEMA_VERSION
  const versionChanged = !!stored && !!current && stored !== current

  if (schemaOld || versionChanged) {
    const dir = await dataSafety.backupData(`v${stored ?? 'unknown'}`)
    if (dir) {
      appToast(`偵測到版本更新,已自動備份舊資料到 backups/${dir}`, 'info')
    }
    // 未來 schema 升級的 migration 寫在這裡(依 indexCache.schemaVersion 逐步轉換),
    // 轉完才把版號推到最新。目前只有 v1,沒有可轉的舊格式。
    indexCache.schemaVersion = CURRENT_SCHEMA_VERSION
  }

  // 戳上當前版本(首次採用 / 版本前進都更新)。只有真的有變動才寫,免得每次開機都動檔。
  if (current && indexCache.appVersion !== current) {
    indexCache.appVersion = current
    void scheduleIndexWrite()
  } else if (schemaOld) {
    void scheduleIndexWrite()
  }
}

// 寫整個 index.json。簡易節流:50ms 內合併呼叫。
// mutationGen / flushedGen(M9):writeTextFile 的 IPC await 期間 indexCache 可能又被改
// (背景 embedding 的 saveEmbeddings 跟 autosave 的 savePlacements 會並行),沒補寫的話
// caller 拿到 resolve 卻沒落盤,autosave 基準一推進該筆變更就永久遺失。
// 寫完發現世代落後就立刻再寫,promise 也要等追平才 resolve。
let writeTimer: ReturnType<typeof setTimeout> | null = null
let writePending: Promise<void> | null = null
let mutationGen = 0
let flushedGen = 0
async function flushIndex(): Promise<void> {
  if (writeTimer) {
    clearTimeout(writeTimer)
    writeTimer = null
  }
  do {
    const gen = mutationGen
    await writeTextFileAtomic(await abs(INDEX_PATH), JSON.stringify(indexCache))
    flushedGen = gen
  } while (flushedGen !== mutationGen)
}
function scheduleIndexWrite(): Promise<void> {
  mutationGen++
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

// 等掉還在排程 / 進行中的 index 寫入(備份、還原前要確保磁碟已是最新且不再有人補寫)。
export async function flushIndexNow(): Promise<void> {
  if (writePending) await writePending
}

// 讓 fsAdapter 外(backup.ts 還原前)也能觸發整包備份;dataSafety 綁著這裡的 abs,不外露實例。
export function backupDataNow(label: string): Promise<string | null> {
  return dataSafety.backupData(label)
}

export const fsAdapter: StorageAdapter = {
  async loadAll(): Promise<LoadAllResult> {
    await ensureRoot()
    const idx = await loadIndex()
    // 防線 C:更新 app 後第一次載入時自動備份舊資料(不阻塞太久,只 copy 純文字檔)。
    await runUpgradeCheck()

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
      await writeTextFileAtomic(await abs(`${CARDS_DIR}/${c.id}.md`), buildCardFile(c))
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
    const rows: EmbeddingRow[] = []
    for (const e of indexCache.embeddings) {
      // H7:vecB64 壞掉(非法 base64 / 長度不是 4 的倍數)只丟這一筆 —
      // embedding 是可重生快取(cache 缺了背景 embedding 會自己補),
      // 不能讓一顆壞 row reject 整條 initApp 鏈害 app 永遠開不起來
      try {
        rows.push({
          cardId: e.cardId,
          mdHash: e.mdHash,
          generatedAt: e.generatedAt,
          vec: b64ToF32(e.vecB64),
        })
      } catch (err) {
        console.warn('[fsAdapter] 略過壞掉的 embedding row', e.cardId, err)
      }
    }
    return rows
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
    // 走 scheduleIndexWrite 而非直呼 flushIndex:flushIndex 只從 timer 單一入口進,
    // 才不會跟進行中的排程寫入並發搶同一個 index.json.tmp
    await scheduleIndexWrite()
  },

  // snapshot 的 6 個方法在 fsSnapshots.ts,直接展開進來
  ...fsSnapshots,
}
