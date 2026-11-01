import {
  exists,
  mkdir,
  readDir,
  readTextFile,
  remove,
  writeTextFile,
} from '@tauri-apps/plugin-fs'
import { resolveDataBase } from './defaultDataDir'
import { writeTextFileAtomic } from './atomicWrite'
import {
  buildCardFile,
  f32ToB64,
  b64ToF32,
} from './cardFileCodec'
import { createDataSafety } from './dataSafety'
import { readCardFiles } from './cardLoader'
import { createCardVersions } from './cardVersions'
import { createIndexFiles } from './indexFile'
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
// 舊版 LOD 快照(2026-05-11 起,每張卡一個資料夾放 PNG)。2026-11-01 快照管線刪掉後只剩開機清理會碰它
const LEGACY_SNAPSHOTS_DIR = `${ROOT}/snapshots`
// 卡片舊版(2026-11-01):.versions/<id>/<毫秒>.md,放 cards/ 外面,載入卡片不會讀到
const VERSIONS_DIR = `${ROOT}/.versions`

// Win 上 BaseDirectory.AppData + 相對路徑會接出混合分隔符。改用絕對路徑,
// 並把 rel 的 / 換成原生分隔符,組出乾淨的 `C:\Users\<你>\Topoi\cardbox\index.json`。
// 注意:Tauri fs scope 的 $APPDATA 變數在 Windows 比不到 canonicalize 後的路徑,
// 真正放行靠 capabilities 的 `**/cardbox`(細節見 memory/project_tauri_win_fsscope.md)。
//
// 「資料夾在哪」的整套解析(自訂夾 → 指標檔 → 預設 $HOME/Topoi + 舊資料搬遷)
// 2026-09-04 從這裡搬到 defaultDataDir.ts —— 原因見那支檔頭的事故說明,
// 順便讓本檔回到 §2.1 的 400 行內。DATA_DIR_KEY re-export 讓既有 importer 不用改。
export { DATA_DIR_KEY } from './defaultDataDir'
let appDataBase: string | null = null
let pathSep = '/'
async function abs(rel: string): Promise<string> {
  if (appDataBase === null) {
    const base = await resolveDataBase()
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
export const cardVersions = createCardVersions(
  { readDir, mkdir, remove, readTextFile, writeTextFile },
  abs,
  VERSIONS_DIR,
)

export function cardboxPath(rel: string): Promise<string> {
  return abs(rel)
}

// 舊版留下的 cardbox/snapshots/:裡面只有可重生的縮圖 PNG(dataSafety 與資料夾搬移都不帶它),
// 新版完全不讀,目標 10000 張時可以佔到幾 GB。App 開機後背景呼叫一次;回傳有沒有真的刪
export async function removeLegacySnapshots(): Promise<boolean> {
  const dir = await abs(LEGACY_SNAPSHOTS_DIR)
  if (!(await exists(dir))) return false
  await remove(dir, { recursive: true })
  return true
}

// 資料安全網(2026-06-28):備份壞檔 / 升級前整包備份。詳見 dataSafety.ts。
const dataSafety = createDataSafety(abs)

// index.json / embeddings.json 的快照、讀檔、排程寫入與升級檢查在 indexFile.ts(2026-11-02 拆出)
const indexFiles = createIndexFiles(abs, dataSafety, { index: INDEX_PATH, embeddings: EMB_PATH })

async function ensureRoot(): Promise<void> {
  if (!(await exists(await abs(ROOT)))) {
    await mkdir(await abs(ROOT), { recursive: true })
  }
  if (!(await exists(await abs(CARDS_DIR)))) {
    await mkdir(await abs(CARDS_DIR), { recursive: true })
  }
}

// 等掉還在排程 / 進行中的 index 寫入(備份、還原前要確保磁碟已是最新且不再有人補寫)。
export const flushIndexNow = indexFiles.flushIndex
// embeddings.json 的對應版(關窗 / 備份 / 還原前呼叫)。
export const flushEmbeddingsNow = indexFiles.flushEmbeddings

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
    const idx = await indexFiles.loadIndex()
    // 防線 C:更新 app 後第一次載入時自動備份舊資料(不阻塞太久,只 copy 純文字檔)。
    await indexFiles.runUpgradeCheck()

    // 讀 cards/*.md(批次並行 + OneDrive placeholder / 衝突副本防護,見 cardLoader.ts)
    const entries = (await readDir(await abs(CARDS_DIR)).catch(() => [])).filter(
      (e) => e.isFile && e.name?.endsWith('.md'),
    )
    // 讀失敗 / 衝突副本的使用者警告由 cardLoader 自己發
    const { cards, readFailures } = await readCardFiles(entries, abs, CARDS_DIR)
    cardVersions.noteLoaded(cards)
    // 有卡讀失敗(OneDrive 離線)或一張都沒讀到時不清:讀不到的卡會被當成已刪除
    if (readFailures === 0 && cards.length > 0) {
      void cardVersions.pruneOrphans(new Set(cards.map((c) => c.id)))
    }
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
      await cardVersions.beforeWrite(c)
      await writeTextFileAtomic(await abs(`${CARDS_DIR}/${c.id}.md`), buildCardFile(c))
      cardVersions.noteWritten(c)
    }
    for (const id of deletedIds) {
      const path = await abs(`${CARDS_DIR}/${id}.md`)
      if (await exists(path)) {
        await cardVersions.beforeDelete(id)
        await remove(path)
      }
    }
  },

  async savePlacements(rows: CardPlacement[], deletedIds: string[]): Promise<void> {
    const idx = await indexFiles.index()
    const map = new Map(idx.placements.map((p) => [p.cardId, p]))
    for (const p of rows) map.set(p.cardId, p)
    for (const id of deletedIds) map.delete(id)
    idx.placements = Array.from(map.values())
    await indexFiles.scheduleIndexWrite()
  },

  async saveLinks(rows: Link[], deletedIds: string[]): Promise<void> {
    const idx = await indexFiles.index()
    const map = new Map(idx.links.map((l) => [l.id, l]))
    for (const l of rows) map.set(l.id, l)
    for (const id of deletedIds) map.delete(id)
    idx.links = Array.from(map.values())
    await indexFiles.scheduleIndexWrite()
  },

  async saveSections(rows: Section[], deletedIds: string[]): Promise<void> {
    const idx = await indexFiles.index()
    const map = new Map(idx.sections.map((s) => [s.id, s]))
    for (const s of rows) map.set(s.id, s)
    for (const id of deletedIds) map.delete(id)
    idx.sections = Array.from(map.values())
    await indexFiles.scheduleIndexWrite()
  },

  async saveEmbeddings(rows: EmbeddingRow[], deletedIds: string[]): Promise<void> {
    const embCache = await indexFiles.embeddings()
    for (const r of rows) {
      embCache.set(r.cardId, {
        cardId: r.cardId,
        mdHash: r.mdHash,
        generatedAt: r.generatedAt,
        vecB64: f32ToB64(r.vec),
      })
    }
    for (const id of deletedIds) embCache.delete(id)
    await indexFiles.scheduleEmbWrite()
  },

  async loadEmbeddings(): Promise<EmbeddingRow[]> {
    const embCache = await indexFiles.embeddings()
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
    indexFiles.reset()
    // 走 schedule 而非直接寫檔:writer 的 flush 只從 timer 單一入口進,
    // 才不會跟進行中的排程寫入並發搶同一個 .tmp
    await indexFiles.scheduleIndexWrite()
    await indexFiles.scheduleEmbWrite()
  },
}
