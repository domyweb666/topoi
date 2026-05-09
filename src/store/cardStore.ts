import { create } from 'zustand'

// 卡片本體 — 跟空間位置完全分離(CLAUDE.md §2.3)
export type Card = {
  id: string
  md: string
  luhmannId?: string
  metadata: Record<string, unknown>
  createdAt: number
  updatedAt: number
}

// 卡片在白板上的位置 — 獨立 entity 是為了未來支援 mirror cards
// 階段 2 用 cardId 當 key(一張卡一個位置);未來 mirror 會改成 placement 自己有 id
export type CardPlacement = {
  cardId: string
  x: number
  y: number
  width: number
  height: number
}

type CardState = {
  cards: Map<string, Card>
  placements: Map<string, CardPlacement>

  // 整批載入(用於 Dexie hydrate / dev seed)
  hydrate: (cards: Card[], placements: CardPlacement[]) => void

  // 新增一張卡片(需同時提供位置)
  addCard: (card: Card, placement: CardPlacement) => void

  // 編輯卡片內容(更新 md + updatedAt)
  updateMd: (id: string, md: string) => void

  // 移動卡片(只改 placement,不動卡片本體)
  movePlacement: (cardId: string, x: number, y: number) => void

  // 改卡片大小(只改 placement.width/height,不動 x/y)
  resizePlacement: (cardId: string, width: number, height: number) => void

  // 批量平移多張卡片(用於多選整批拖曳)
  // 一次 set 觸發一次 spatialIndex 重建 + 一次 autosave 排程,效率比逐張高
  batchMove: (ids: Iterable<string>, dx: number, dy: number) => void

  // 刪除卡片(連同 placement)
  removeCard: (id: string) => void
}

export const useCardStore = create<CardState>((set) => ({
  cards: new Map(),
  placements: new Map(),

  hydrate: (cards, placements) =>
    set({
      cards: new Map(cards.map((c) => [c.id, c])),
      placements: new Map(placements.map((p) => [p.cardId, p])),
    }),

  addCard: (card, placement) =>
    set((s) => {
      const cards = new Map(s.cards)
      const placements = new Map(s.placements)
      cards.set(card.id, card)
      placements.set(placement.cardId, placement)
      return { cards, placements }
    }),

  updateMd: (id, md) =>
    set((s) => {
      const existing = s.cards.get(id)
      if (!existing) return s
      const cards = new Map(s.cards)
      cards.set(id, { ...existing, md, updatedAt: Date.now() })
      return { cards }
    }),

  movePlacement: (cardId, x, y) =>
    set((s) => {
      const existing = s.placements.get(cardId)
      if (!existing) return s
      const placements = new Map(s.placements)
      placements.set(cardId, { ...existing, x, y })
      return { placements }
    }),

  resizePlacement: (cardId, width, height) =>
    set((s) => {
      const existing = s.placements.get(cardId)
      if (!existing) return s
      const placements = new Map(s.placements)
      placements.set(cardId, { ...existing, width, height })
      return { placements }
    }),

  batchMove: (ids, dx, dy) =>
    set((s) => {
      const placements = new Map(s.placements)
      let changed = false
      for (const id of ids) {
        const p = s.placements.get(id)
        if (!p) continue
        placements.set(id, { ...p, x: p.x + dx, y: p.y + dy })
        changed = true
      }
      return changed ? { placements } : s
    }),

  removeCard: (id) =>
    set((s) => {
      const cards = new Map(s.cards)
      const placements = new Map(s.placements)
      cards.delete(id)
      placements.delete(id)
      return { cards, placements }
    }),
}))
