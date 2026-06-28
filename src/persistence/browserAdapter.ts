import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'
import type { EmbeddingRow } from './db'
import type { LoadAllResult, StorageAdapter } from './storageAdapter'

// 輕量瀏覽器 fallback(2026-06-27 加回)。
//
// 背景:2026-05-11 砍掉網頁版 Dexie 持久化後,純 `npm run dev` 一進來就在第一次
// fs 呼叫炸開,導致無法在瀏覽器跑壓測 / 緊急預覽。這個 adapter 把資料全放記憶體,
// 不重新引入 Dexie(維持「Cardbox 是桌面版」的取捨)。
//
// 取捨:**資料不跨重整保留**。重新整理 = 清空 → 重 seed 歡迎卡。這是刻意的:
// - 壓測本來就用 `?seed=N` 每次重灌,不需要持久化
// - 真正的資料真相在 Tauri 桌面版的 $APPDATA/cardbox/ 純 markdown 檔
// 若哪天要讓瀏覽器版也能存資料,再把這層換成 IndexedDB 實作即可(介面不變)。

const cards = new Map<string, Card>()
let placements: CardPlacement[] = []
let links: Link[] = []
let sections: Section[] = []
const embeddings = new Map<string, EmbeddingRow>()
const snapshots = new Map<string, Blob>() // key → blob
const snapshotCardKeys = new Map<string, Set<string>>() // cardId → set of keys

export const browserAdapter: StorageAdapter = {
  async loadAll(): Promise<LoadAllResult> {
    return {
      cards: Array.from(cards.values()),
      placements: [...placements],
      links: [...links],
      sections: [...sections],
    }
  },

  async saveCards(rows: Card[], deletedIds: string[]): Promise<void> {
    for (const c of rows) cards.set(c.id, c)
    for (const id of deletedIds) cards.delete(id)
  },

  async savePlacements(rows: CardPlacement[], deletedIds: string[]): Promise<void> {
    const map = new Map(placements.map((p) => [p.cardId, p]))
    for (const p of rows) map.set(p.cardId, p)
    for (const id of deletedIds) map.delete(id)
    placements = Array.from(map.values())
  },

  async saveLinks(rows: Link[], deletedIds: string[]): Promise<void> {
    const map = new Map(links.map((l) => [l.id, l]))
    for (const l of rows) map.set(l.id, l)
    for (const id of deletedIds) map.delete(id)
    links = Array.from(map.values())
  },

  async saveSections(rows: Section[], deletedIds: string[]): Promise<void> {
    const map = new Map(sections.map((s) => [s.id, s]))
    for (const s of rows) map.set(s.id, s)
    for (const id of deletedIds) map.delete(id)
    sections = Array.from(map.values())
  },

  async saveEmbeddings(rows: EmbeddingRow[], deletedIds: string[]): Promise<void> {
    for (const r of rows) embeddings.set(r.cardId, r)
    for (const id of deletedIds) embeddings.delete(id)
  },

  async loadEmbeddings(): Promise<EmbeddingRow[]> {
    return Array.from(embeddings.values())
  },

  async clearAll(): Promise<void> {
    cards.clear()
    placements = []
    links = []
    sections = []
    embeddings.clear()
    snapshots.clear()
    snapshotCardKeys.clear()
  },

  async getSnapshot(key: string): Promise<Blob | null> {
    return snapshots.get(key) ?? null
  },

  async putSnapshot(key: string, cardId: string, blob: Blob): Promise<void> {
    snapshots.set(key, blob)
    let keys = snapshotCardKeys.get(cardId)
    if (!keys) {
      keys = new Set()
      snapshotCardKeys.set(cardId, keys)
    }
    keys.add(key)
  },

  async deleteSnapshotsByCardExcept(cardId: string, keepKey: string): Promise<void> {
    const keys = snapshotCardKeys.get(cardId)
    if (!keys) return
    for (const k of Array.from(keys)) {
      if (k === keepKey) continue
      snapshots.delete(k)
      keys.delete(k)
    }
  },

  async deleteSnapshotsByCard(cardId: string): Promise<void> {
    const keys = snapshotCardKeys.get(cardId)
    if (!keys) return
    for (const k of keys) snapshots.delete(k)
    snapshotCardKeys.delete(cardId)
  },

  async listSnapshotCardIds(): Promise<string[]> {
    return Array.from(snapshotCardKeys.keys())
  },

  // 記憶體版不設磁碟上限(重整就清空了),no-op
  async enforceSnapshotBudget(): Promise<{ deletedCards: number; freedBytes: number }> {
    return { deletedCards: 0, freedBytes: 0 }
  },
}
