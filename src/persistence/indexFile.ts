import { exists, readTextFile } from '@tauri-apps/plugin-fs'
import { writeTextFileAtomic } from './atomicWrite'
import { createScheduledWriter } from './scheduledWriter'
import { CURRENT_SCHEMA_VERSION } from './dataSafety'
import type { createDataSafety } from './dataSafety'
import { appToast } from '../app/dialogStore'
import type { CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'

// index.json 與 embeddings.json 的讀檔、記憶體快照、排程寫入、升級檢查(2026-11-02 從 fsAdapter.ts 拆出,
// 那支逼近 400 行)。兩個檔都是「整檔重寫」模式,所以要握著當前完整快照;fsAdapter 的 saveXxx
// 改快照後呼叫 scheduleIndexWrite / scheduleEmbWrite。

type Abs = (rel: string) => Promise<string>
type DataSafety = ReturnType<typeof createDataSafety>

export type IndexFile = {
  // schemaVersion / appVersion:更新 app 不毀資料的依據(見 dataSafety.ts)。
  // 舊檔沒有這兩個欄位 → 視為 schemaVersion 1(當年的現行版),升級檢查會轉換。
  schemaVersion: number
  appVersion?: string
  placements: CardPlacement[]
  links: Link[]
  sections: Section[]
}

// embeddings.json 的單筆格式(schema v2 起獨立成檔;v1 時代同格式內嵌在 index.json)
export type StoredEmbedding = { cardId: string; mdHash: string; generatedAt: number; vecB64: string }

function emptyIndex(): IndexFile {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    placements: [],
    links: [],
    sections: [],
  }
}

export function createIndexFiles(
  abs: Abs,
  dataSafety: DataSafety,
  paths: { index: string; embeddings: string },
) {
  // In-memory cache:loadAll 後或 hydrate 後同步進來
  let indexCache: IndexFile = emptyIndex()
  let indexCacheLoaded = false

  // embeddings 的 in-memory 快照(對應 embeddings.json,同「整檔重寫」模式)。
  // legacyEmbeddings:v1 index.json 內殘留的 embeddings — loadIndex 讀到先暫存,
  // runUpgradeCheck 的 v1→v2 migration 把它搬進 embCache 落盤成 embeddings.json。
  let embCache = new Map<string, StoredEmbedding>()
  let embCacheLoaded = false
  let legacyEmbeddings: StoredEmbedding[] | null = null

  async function loadIndex(): Promise<IndexFile> {
    legacyEmbeddings = null
    if (!(await exists(await abs(paths.index)))) {
      indexCache = emptyIndex()
      indexCacheLoaded = true
      return indexCache
    }
    const text = await readTextFile(await abs(paths.index))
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
    const path = await abs(paths.embeddings)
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

  // 排程整檔重寫(50ms / 300ms 內合併呼叫 + M9 lost-update 防護,見 scheduledWriter.ts)
  const indexWriter = createScheduledWriter(50, async () =>
    writeTextFileAtomic(await abs(paths.index), JSON.stringify(indexCache)),
  )
  // embedding 是可重生快取、5000 卡整檔 ~10MB:合併窗放寬到 300ms(index 是 50ms),
  // 搭配 semantic.ts 的批次落盤(20 筆 / 5 秒)消掉 H10 的「每張卡整檔重寫」放大
  const embWriter = createScheduledWriter(300, async () =>
    writeTextFileAtomic(
      await abs(paths.embeddings),
      JSON.stringify({ embeddings: Array.from(embCache.values()) }),
    ),
  )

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
      indexWriter.schedule().catch((err) =>
        console.error('[fsAdapter] 版本戳記寫入失敗(下次 autosave 會再寫)', err),
      )
    } else if (schemaOld) {
      indexWriter.schedule().catch((err) =>
        console.error('[fsAdapter] 版本戳記寫入失敗(下次 autosave 會再寫)', err),
      )
    }
  }

  return {
    loadIndex,
    runUpgradeCheck,
    // saveXxx 先確保快照讀過,再就地改 placements / links / sections
    async index(): Promise<IndexFile> {
      if (!indexCacheLoaded) await loadIndex()
      return indexCache
    },
    async embeddings(): Promise<Map<string, StoredEmbedding>> {
      if (!embCacheLoaded) await loadEmbFile()
      return embCache
    },
    // clearAll 用:兩份快照都歸零,視為已載入(接著排程寫入就會把空檔落盤)
    reset(): void {
      indexCache = emptyIndex()
      indexCacheLoaded = true
      embCache = new Map()
      embCacheLoaded = true
      legacyEmbeddings = null
    },
    scheduleIndexWrite: indexWriter.schedule,
    scheduleEmbWrite: embWriter.schedule,
    flushIndex: indexWriter.flushPending,
    flushEmbeddings: embWriter.flushPending,
  }
}
