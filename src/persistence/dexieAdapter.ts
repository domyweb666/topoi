import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'
import type { Section } from '../section/sectionStore'
import { db, type EmbeddingRow } from './db'
import type { LoadAllResult, StorageAdapter } from './storageAdapter'

// 把既有 Dexie 行為包成 StorageAdapter 介面。
// 維持原本事務性:每組 saveXxx 各自開一個 rw tx。

export const dexieAdapter: StorageAdapter = {
  async loadAll(): Promise<LoadAllResult> {
    const [cards, placements, links, sections] = await Promise.all([
      db.cards.toArray(),
      db.placements.toArray(),
      db.links.toArray(),
      db.sections.toArray(),
    ])
    return { cards, placements, links, sections }
  },

  async saveCards(rows: Card[], deletedIds: string[]): Promise<void> {
    if (rows.length === 0 && deletedIds.length === 0) return
    await db.transaction('rw', db.cards, async () => {
      if (rows.length) await db.cards.bulkPut(rows)
      if (deletedIds.length) await db.cards.bulkDelete(deletedIds)
    })
  },

  async savePlacements(rows: CardPlacement[], deletedIds: string[]): Promise<void> {
    if (rows.length === 0 && deletedIds.length === 0) return
    await db.transaction('rw', db.placements, async () => {
      if (rows.length) await db.placements.bulkPut(rows)
      if (deletedIds.length) await db.placements.bulkDelete(deletedIds)
    })
  },

  async saveLinks(rows: Link[], deletedIds: string[]): Promise<void> {
    if (rows.length === 0 && deletedIds.length === 0) return
    await db.transaction('rw', db.links, async () => {
      if (rows.length) await db.links.bulkPut(rows)
      if (deletedIds.length) await db.links.bulkDelete(deletedIds)
    })
  },

  async saveSections(rows: Section[], deletedIds: string[]): Promise<void> {
    if (rows.length === 0 && deletedIds.length === 0) return
    await db.transaction('rw', db.sections, async () => {
      if (rows.length) await db.sections.bulkPut(rows)
      if (deletedIds.length) await db.sections.bulkDelete(deletedIds)
    })
  },

  async saveEmbeddings(rows: EmbeddingRow[], deletedIds: string[]): Promise<void> {
    if (rows.length === 0 && deletedIds.length === 0) return
    await db.transaction('rw', db.embeddings, async () => {
      if (rows.length) await db.embeddings.bulkPut(rows)
      if (deletedIds.length) await db.embeddings.bulkDelete(deletedIds)
    })
  },

  async loadEmbeddings(): Promise<EmbeddingRow[]> {
    return db.embeddings.toArray()
  },

  async clearAll(): Promise<void> {
    await db.transaction(
      'rw',
      [db.cards, db.placements, db.links, db.embeddings, db.sections],
      async () => {
        await db.cards.clear()
        await db.placements.clear()
        await db.links.clear()
        await db.embeddings.clear()
        await db.sections.clear()
      },
    )
  },
}
