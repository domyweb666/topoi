import Dexie, { type Table } from 'dexie'
import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'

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
  }
}

export const db = new CardboxDB()

export async function loadAll(): Promise<{
  cards: Card[]
  placements: CardPlacement[]
  links: Link[]
}> {
  const [cards, placements, links] = await Promise.all([
    db.cards.toArray(),
    db.placements.toArray(),
    db.links.toArray(),
  ])
  return { cards, placements, links }
}

export async function clearAll(): Promise<void> {
  await db.transaction('rw', db.cards, db.placements, db.links, db.embeddings, async () => {
    await db.cards.clear()
    await db.placements.clear()
    await db.links.clear()
    await db.embeddings.clear()
  })
}
