import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'
import type { EmbeddingRow } from './db'

// 共存資料層的抽象介面。
// 設計理由:web 版繼續用 IndexedDB(Dexie),Tauri 版改寫純 markdown 檔到
// $APPDATA/cardbox/。adapter 負責「批次 diff」儲存,呼叫端(autosave.ts)
// 不知道底下是 Dexie 還是 fs。
//
// 為什麼是 batch + deletedIds 而不是逐筆 put/delete:
// autosave 已用 1s debounce 累積 dirty set,一次寫整批比 5000 次 IO 高效。
// 也保留事務性語意(全成功或全失敗,fs adapter 自己決定怎麼模擬)。

export type LoadAllResult = {
  cards: Card[]
  placements: CardPlacement[]
  links: Link[]
  sections: Section[]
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
}
