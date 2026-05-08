import Dexie, { type Table } from 'dexie'
import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'

class CardboxDB extends Dexie {
  cards!: Table<Card, string>
  placements!: Table<CardPlacement, string>
  links!: Table<Link, string>

  constructor() {
    super('cardbox')
    // schema 升版時加新的 .version().stores() — 不要動 v1
    this.version(1).stores({
      cards: 'id, updatedAt',
      placements: 'cardId',
    })
    // v2:加 links。Dexie 自動把現有 v1 資料保留並補上空的 links table
    this.version(2).stores({
      cards: 'id, updatedAt',
      placements: 'cardId',
      links: 'id, fromId, toId',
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
  await db.transaction('rw', db.cards, db.placements, db.links, async () => {
    await db.cards.clear()
    await db.placements.clear()
    await db.links.clear()
  })
}
