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

  // LOD snapshot 持久化(2026-05-11):high-tier DOM 拍下來的 PNG 跨重啟保留,
  // 免去每次冷啟動都得重生 1000+ 張快照。
  // Tauri 走 fs(寫進 $APPDATA/cardbox/snapshots/<cardId>/<rest>.png);
  // web fallback 存記憶體 Map(不跨重整)。
  getSnapshot(key: string): Promise<Blob | null>
  putSnapshot(key: string, cardId: string, blob: Blob): Promise<void>
  // 同卡新版本進來時,刪掉這張卡其他 key 的 record(只動單一 cardId 範圍)
  deleteSnapshotsByCardExcept(cardId: string, keepKey: string): Promise<void>
  // 整張卡的 snapshot 全刪(開機孤兒 GC 用:卡片已不存在,連資料夾一起清掉)
  deleteSnapshotsByCard(cardId: string): Promise<void>
  // 列出所有有 snapshot record 的 cardId(啟動時 HUD seed 用,告訴使用者
  // 「這些卡 disk 上已經有,F5 不必重生」)
  listSnapshotCardIds(): Promise<string[]>

  // 磁碟容量上限(2026-06-27):snapshot PNG 是「可重生的快取」,卡多時(目標 10000 張
  // ≈ 3GB)需要上限避免無限長大。超過 maxBytes 時刪掉最久沒更新的整張卡快照,
  // LRU 以資料夾 mtime 為準。回傳實際刪掉幾張卡、釋出多少 bytes。
  // 開機背景跑一次即可,不阻塞 ready。
  enforceSnapshotBudget(maxBytes: number): Promise<{ deletedCards: number; freedBytes: number }>
}
