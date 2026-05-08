import Dexie, { type Table } from 'dexie'
import type { Card, CardPlacement } from '../store/cardStore'

class CardboxDB extends Dexie {
  cards!: Table<Card, string>
  placements!: Table<CardPlacement, string>

  constructor() {
    super('cardbox')
    // schema 升版時加新的 .version().stores().upgrade() — 不要動 v1
    this.version(1).stores({
      cards: 'id, updatedAt',
      placements: 'cardId',
    })
  }
}

export const db = new CardboxDB()

export async function loadAll(): Promise<{ cards: Card[]; placements: CardPlacement[] }> {
  const [cards, placements] = await Promise.all([db.cards.toArray(), db.placements.toArray()])
  return { cards, placements }
}

export async function clearAll(): Promise<void> {
  await db.transaction('rw', db.cards, db.placements, async () => {
    await db.cards.clear()
    await db.placements.clear()
  })
}
