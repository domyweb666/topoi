import {
  exists,
  mkdir,
  readDir,
  readTextFile,
  remove,
} from '@tauri-apps/plugin-fs'
import { appDataDir } from '@tauri-apps/api/path'
import { writeTextFileAtomic } from './atomicWrite'
import { createScheduledWriter } from './scheduledWriter'
import {
  buildCardFile,
  f32ToB64,
  b64ToF32,
} from './cardFileCodec'
import { createFsSnapshots } from './fsSnapshots'
import { createDataSafety, CURRENT_SCHEMA_VERSION } from './dataSafety'
import { readCardFiles } from './cardLoader'
import { readDataDirPointer } from './dataDirPointer'
import { appToast } from '../app/dialogStore'
import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'
import type { EmbeddingRow } from './db'
import type { LoadAllResult, StorageAdapter } from './storageAdapter'

// 檔案佈局(全部相對 $APPDATA/cardbox/):
//   cards/<id>.md           每張卡一個檔案,有 YAML frontmatter,正文 = card.md
//   index.json              { schemaVersion, appVersion?, placements, links, sections }
//   embeddings.json         { embeddings: [{cardId, mdHash, generatedAt, vecB64}] }
//   .migrated-from-dexie    存在表示已從 IndexedDB 搬完,不再重跑 migrate
//
// 為什麼 placements/links/sections 塞 index.json:資料量小(每筆 < 200B,5000 卡
// 也才 ~1MB JSON),寫整檔比拆檔簡單,且 autosave 已 1s debounce + diff 過濾。
// embeddings 拆到獨立檔(audit H10,schema v2):每筆 vecB64 約 2KB,5000 卡 ~10MB,
// 塞 index.json 會讓「拖一張卡」的 autosave 都背著 10MB 重寫 + 主執行緒 stringify 掉幀;
// 拆出去後各用各的合併窗,index 高頻小寫、embedding 低頻大寫互不拖累。
// 卡片本體則拆檔 — 才能讓「即使 app 死了使用者仍可讀 markdown」(CLAUDE.md §0)。

export const ROOT = 'cardbox'
const CARDS_DIR = `${ROOT}/cards`
const INDEX_PATH = `${ROOT}/index.json`
const EMB_PATH = `${ROOT}/embeddings.json`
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
  if (override && override.trim().length > 0) return override.replace(/[\\/]+$/, '')
  // localStorage 空 → 讀預設資料夾裡的指標檔自救。磁碟清理 / 重灌 WebView2 會
  // 清掉 localStorage,少這步會靜默退回空的預設資料夾,使用者以為筆記全毀
  // (2026-07-17 Windows 掃描;細節見 dataDirPointer.ts)
  const pointed = await readDataDirPointer()
  if (pointed) {
    try {
      localStorage.setItem(DATA_DIR_KEY, pointed)
    } catch {
      // 寫不回去就下次啟動再走一次指標檔,不影響本次
    }
    return pointed.replace(/[\\/]+$/, '')
  }
  return (await appDataDir()).replace(/[\\/]+$/, '')
}
async function abs(rel: string): Promise<string> {
  if (appDataBase === null) {
    const base = await resolveBase()
    // 用「開頭是不是 /」判平台,不能用 includes('\\'):反斜線在 APFS 是合法
    // 檔名字元,mac 使用者選了名字帶 \ 的自訂資料夾會被誤判成 Windows,
    // 所有路徑被接成 \ 分隔、整個資料目錄讀不到(2026-07-17 mac 相容掃描)
    pathSep = base.startsWith('/') ? '/' : '\\'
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
  // 舊檔沒有這兩個欄位 → 視為 schemaVersion 1(當年的現行版),升級檢查會轉換。
  schemaVersion: number
  appVersion?: string
  placements: CardPlacement[]
  links: Link[]
  sections: Section[]
}

// embeddings.json 的單筆格式(schema v2 起獨立成檔;v1 時代同格式內嵌在 index.json)
type StoredEmbedding = { cardId: string; mdHash: string; generatedAt: number; vecB64: string }

function emptyIndex(): IndexFile {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    placements: [],
    links: [],
    sections: [],
  }
}

// In-memory cache:fs adapter 的 saveXxx 都要重寫整個 index.json,
// 所以一定要有當前完整快照。loadAll 後或 hydrate 後同步進來。
let indexCache: IndexFile = emptyIndex()
let indexCacheLoaded = false

// embeddings 的 in-memory 快照(對應 embeddings.json,同「整檔重寫」模式)。
// legacyEmbeddings:v1 index.json 內殘留的 embeddings — loadIndex 讀到先暫存,
// runUpgradeCheck 的 v1→v2 migration 把它搬進 embCache 落盤成 embeddings.json。
let embCache = new Map<string, StoredEmbedding>()
let embCacheLoaded = false
let legacyEmbeddings: StoredEmbedding[] | null = null

async function ensureRoot(): Promise<void> {
  if (!(await exists(await abs(ROOT)))) {
    await mkdir(await abs(ROOT), { recursive: true })
  }
  if (!(await exists(await abs(CARDS_DIR)))) {
    await mkdir(await abs(CARDS_DIR), { recursive: true })
  }
}

async function loadIndex(): Promise<IndexFile> {
  legacyEmbeddings = null
  if (!(await exists(await abs(INDEX_PATH)))) {
    indexCache = emptyIndex()
    indexCacheLoaded = true
    return indexCache
  }
  const text = await readTextFile(await abs(INDEX_PATH))
  try {
    const parsed = JSON.parse(text) as Partial<IndexFile> & {
      embeddings?: StoredEmbedding[]
    }
    indexCache = {
      // 舊檔沒有 schemaVersion → 當作 1(v1 時代的現行版本),升級檢查會轉換。
      schemaVersion:
        typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1,
      appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : undefined,
      placements: parsed.placements ?? [],
      links: parsed.links ?? [],
      sections: parsed.sections ?? [],
    }
    // v1 遺留的內嵌 embeddings:暫存給 migration 搬家用,不再進 indexCache
    if (Array.isArray(parsed.embeddings) && parsed.embeddings.length > 0) {
      legacyEmbeddings = parsed.embeddings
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

// embeddings.json 讀進 embCache。檔案不存在時退回 v1 index.json 內的 legacy
// embeddings(真正搬檔在 runUpgradeCheck 的 migration)。解析失敗「不」擋啟動 —
// embedding 是可重生快取,壞了就當沒有,背景 embedding 會自己補回來。
async function loadEmbFile(): Promise<void> {
  if (embCacheLoaded) return
  if (!indexCacheLoaded) await loadIndex()
  const path = await abs(EMB_PATH)
  let rows: StoredEmbedding[] = []
  if (await exists(path)) {
    try {
      const parsed = JSON.parse(await readTextFile(path)) as {
        embeddings?: StoredEmbedding[]
      }
      if (Array.isArray(parsed.embeddings)) rows = parsed.embeddings
    } catch (err) {
      console.warn('[fsAdapter] embeddings.json 解析失敗,以空快取繼續(會重新 embedding)', err)
    }
  } else if (legacyEmbeddings) {
    rows = legacyEmbeddings
  }
  embCache = new Map(rows.map((r) => [r.cardId, r]))
  embCacheLoaded = true
}

// 防線 C:啟動時比對「上次寫入的 app 版本」與當前版本。版本前進(更新過 app)或
// schema 落後時,先整包備份 cards/ + index.json,再跑 migration、戳上當前版本。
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
    // schema migration:依 indexCache.schemaVersion 逐步轉換,轉完才推版號。
    // v1 → v2(audit H10):embeddings 從 index.json 搬到獨立的 embeddings.json;
    // index.json 稍後重寫時 embeddings 鍵自然消失(IndexFile 型別已無此欄)。
    if (indexCache.schemaVersion < 2) {
      await loadEmbFile() // embeddings.json 還不存在時,會把 legacy embeddings 收進 embCache
      if (embCache.size > 0) await embWriter.schedule()
      legacyEmbeddings = null
    }
    indexCache.schemaVersion = CURRENT_SCHEMA_VERSION
  }

  // 戳上當前版本(首次採用 / 版本前進都更新)。只有真的有變動才寫,免得每次開機都動檔。
  // .catch:這裡是 fire-and-forget,不接的話寫失敗會變 unhandled rejection 無聲消失
  if (current && indexCache.appVersion !== current) {
    indexCache.appVersion = current
    scheduleIndexWrite().catch((err) =>
      console.error('[fsAdapter] 版本戳記寫入失敗(下次 autosave 會再寫)', err),
    )
  } else if (schemaOld) {
    scheduleIndexWrite().catch((err) =>
      console.error('[fsAdapter] 版本戳記寫入失敗(下次 autosave 會再寫)', err),
    )
  }
}

// 排程整檔重寫(50ms / 300ms 內合併呼叫 + M9 lost-update 防護,見 scheduledWriter.ts)
const indexWriter = createScheduledWriter(50, async () =>
  writeTextFileAtomic(await abs(INDEX_PATH), JSON.stringify(indexCache)),
)
// embedding 是可重生快取、5000 卡整檔 ~10MB:合併窗放寬到 300ms(index 是 50ms),
// 搭配 semantic.ts 的批次落盤(20 筆 / 5 秒)消掉 H10 的「每張卡整檔重寫」放大
const embWriter = createScheduledWriter(300, async () =>
  writeTextFileAtomic(
    await abs(EMB_PATH),
    JSON.stringify({ embeddings: Array.from(embCache.values()) }),
  ),
)

const scheduleIndexWrite = indexWriter.schedule

// 等掉還在排程 / 進行中的 index 寫入(備份、還原前要確保磁碟已是最新且不再有人補寫)。
export const flushIndexNow = indexWriter.flushPending
// embeddings.json 的對應版(關窗 / 備份 / 還原前呼叫)。
export const flushEmbeddingsNow = embWriter.flushPending

// 讓 fsAdapter 外(backup.ts 還原前)也能觸發整包備份;dataSafety 綁著這裡的 abs,不外露實例。
export function backupDataNow(label: string): Promise<string | null> {
  return dataSafety.backupData(label)
}

export const fsAdapter: StorageAdapter = {
  async loadAll(): Promise<LoadAllResult> {
    await ensureRoot()
    // 在 loadIndex 之前記下「磁碟上真的有 index.json」:App 靠這個區分
    // 「全新使用者」與「資料夾有資料但這次讀不出來」,後者不准 seed 歡迎卡
    const hadIndexFile = await exists(await abs(INDEX_PATH))
    const idx = await loadIndex()
    // 防線 C:更新 app 後第一次載入時自動備份舊資料(不阻塞太久,只 copy 純文字檔)。
    await runUpgradeCheck()

    // 讀 cards/*.md(批次並行 + OneDrive placeholder / 衝突副本防護,見 cardLoader.ts)
    const entries = (await readDir(await abs(CARDS_DIR)).catch(() => [])).filter(
      (e) => e.isFile && e.name?.endsWith('.md'),
    )
    // 讀失敗 / 衝突副本的使用者警告由 cardLoader 自己發
    const { cards, readFailures } = await readCardFiles(entries, abs, CARDS_DIR)
    return {
      cards,
      placements: idx.placements,
      links: idx.links,
      sections: idx.sections,
      readFailures,
      hadIndexFile,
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
    if (!embCacheLoaded) await loadEmbFile()
    for (const r of rows) {
      embCache.set(r.cardId, {
        cardId: r.cardId,
        mdHash: r.mdHash,
        generatedAt: r.generatedAt,
        vecB64: f32ToB64(r.vec),
      })
    }
    for (const id of deletedIds) embCache.delete(id)
    await embWriter.schedule()
  },

  async loadEmbeddings(): Promise<EmbeddingRow[]> {
    if (!embCacheLoaded) await loadEmbFile()
    const rows: EmbeddingRow[] = []
    for (const e of embCache.values()) {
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
    embCache = new Map()
    embCacheLoaded = true
    legacyEmbeddings = null
    // 走 schedule 而非直接寫檔:writer 的 flush 只從 timer 單一入口進,
    // 才不會跟進行中的排程寫入並發搶同一個 .tmp
    await scheduleIndexWrite()
    await embWriter.schedule()
  },

  // snapshot 的 6 個方法在 fsSnapshots.ts,直接展開進來
  ...fsSnapshots,
}
