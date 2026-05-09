import Dexie, { type Table } from 'dexie'
import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'

// 語意搜尋 embedding(階段 4 chunk N)
// vec 是已 normalize 的 Float32Array,cosine 相似度 = 內積
export type EmbeddingRow = {
  cardId: string
  vec: Float32Array
  mdHash: string
  generatedAt: number
}

class CardboxDB extends Dexie {
  cards!: Table<Card, string>
  placements!: Table<CardPlacement, string>
  links!: Table<Link, string>
  embeddings!: Table<EmbeddingRow, string>
  sections!: Table<Section, string>

  constructor() {
    super('cardbox')
    // schema 升版時加新的 .version().stores() — 不要動舊版
    this.version(1).stores({
      cards: 'id, updatedAt',
      placements: 'cardId',
    })
    this.version(2).stores({
      cards: 'id, updatedAt',
      placements: 'cardId',
      links: 'id, fromId, toId',
    })
    // v3:加 embeddings,Dexie 自動把舊資料保留 + 補上空的 embeddings table
    this.version(3).stores({
      cards: 'id, updatedAt',
      placements: 'cardId',
      links: 'id, fromId, toId',
      embeddings: 'cardId',
    })
    // v4:placements 新增 collapsed?:boolean 欄位(無 index 變動,Dexie 自動沿用 v3 資料)
    this.version(4).stores({
      cards: 'id, updatedAt',
      placements: 'cardId',
      links: 'id, fromId, toId',
      embeddings: 'cardId',
    })
    // v5:加 sections table(階段 6 chunk C1)
    this.version(5).stores({
      cards: 'id, updatedAt',
      placements: 'cardId',
      links: 'id, fromId, toId',
      embeddings: 'cardId',
      sections: 'id, createdAt',
    })
  }
}

export const db = new CardboxDB()

// 共存資料層工廠(批次 D)。
// 偵測 __TAURI_INTERNALS__ → fsAdapter(寫純檔到 $APPDATA/cardbox/)
// 否則 → dexieAdapter(IndexedDB,web 版)
//
// 為什麼把切換邏輯放在 db.ts:
// 既有大量檔案 import 'persistence/db' 抓 loadAll/clearAll/db,
// 改 import path 太 invasive,改成 db.ts 對外仍同名 export,內部分流。

import type { StorageAdapter } from './storageAdapter'
import { dexieAdapter } from './dexieAdapter'

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean((window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
}

let adapterPromise: Promise<StorageAdapter> | null = null
export function getStorageAdapter(): Promise<StorageAdapter> {
  if (adapterPromise) return adapterPromise
  adapterPromise = (async () => {
    if (isTauriRuntime()) {
      // dynamic import 確保 web build 不需要 plugin-fs runtime(它會嘗試呼叫 IPC)
      const [{ fsAdapter }, { maybeMigrateDexieToFs }] = await Promise.all([
        import('./fsAdapter'),
        import('./migrate'),
      ])
      try {
        await maybeMigrateDexieToFs()
      } catch (err) {
        console.error('[db] migrate 失敗,改用 fsAdapter 空白起步', err)
      }
      return fsAdapter
    }
    return dexieAdapter
  })()
  return adapterPromise
}

export async function loadAll(): Promise<{
  cards: Card[]
  placements: CardPlacement[]
  links: Link[]
  sections: Section[]
}> {
  const a = await getStorageAdapter()
  return a.loadAll()
}

export async function clearAll(): Promise<void> {
  const a = await getStorageAdapter()
  await a.clearAll()
}
