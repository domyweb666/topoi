import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'
import type { EmbeddingRow } from './db'

// 共存資料層的抽象介面。
// 設計理由:Tauri 桌面版寫純 markdown 檔到 $APPDATA/cardbox/(fsAdapter);
// 純瀏覽器只有記憶體 fallback(browserAdapter,2026-05-11 砍掉網頁版 Dexie 後
// 資料真相只在桌面 fs)。adapter 負責「批次 diff」儲存,呼叫端(autosave.ts)
// 不知道底下是 fs 還是記憶體。
//
// 為什麼是 batch + deletedIds 而不是逐筆 put/delete:
// autosave 已用 1s debounce 累積 dirty set,一次寫整批比 5000 次 IO 高效。
// 也保留事務性語意(全成功或全失敗,fs adapter 自己決定怎麼模擬)。

export type LoadAllResult = {
  cards: Card[]
  placements: CardPlacement[]
  links: Link[]
  sections: Section[]
  // 桌面版載入診斷(2026-07-17,瀏覽器 fallback 不提供):
  // readFailures = 讀壞/讀不到的卡數(OneDrive placeholder 離線等);
  // hadIndexFile = 磁碟上真有 index.json。App 靠這兩個區分「全新使用者」與
  // 「有資料但這次讀不出來」——後者絕不能 seed 歡迎卡蓋掉現場。
  readFailures?: number
  hadIndexFile?: boolean
}

export interface StorageAdapter {
  loadAll(): Promise<LoadAllResult>
  saveCards(rows: Card[], deletedIds: string[]): Promise<void>
  savePlacements(rows: CardPlacement[], deletedIds: string[]): Promise<void>
  saveLinks(rows: Link[], deletedIds: string[]): Promise<void>
  saveSections(rows: Section[], deletedIds: string[]): Promise<void>
  // embeddings 比較特殊:vec 是 Float32Array,二進位序列化由 adapter 自己決定
  saveEmbeddings(rows: EmbeddingRow[], deletedIds: string[]): Promise<void>
  loadEmbeddings(): Promise<EmbeddingRow[]>
  clearAll(): Promise<void>
  // 2026-11-01 拿掉 LOD 快照的 6 個方法(getSnapshot / putSnapshot / … / enforceSnapshotBudget):
  // 找路層第 3 期刪掉整套快照管線,遠景改用 canvas 即時畫。桌面版舊的 cardbox/snapshots/ 由
  // fsAdapter.removeLegacySnapshots 在開機時清掉
}
