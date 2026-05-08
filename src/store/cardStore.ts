import { create } from 'zustand'

// 階段 1 最小資料模型 — 完整的 Card / CardPlacement 拆分留到階段 2
// 這裡先把座標跟內容塞一起,夠用就好
export type Card = {
  id: string
  x: number
  y: number
  width: number
  height: number
  md: string
}

type CardState = {
  cards: Map<string, Card>
  setAll: (cards: Card[]) => void
  upsert: (c: Card) => void
  remove: (id: string) => void
}

export const useCardStore = create<CardState>((set) => ({
  cards: new Map(),
  setAll: (cards) => set({ cards: new Map(cards.map((c) => [c.id, c])) }),
  upsert: (c) =>
    set((s) => {
      const next = new Map(s.cards)
      next.set(c.id, c)
      return { cards: next }
    }),
  remove: (id) =>
    set((s) => {
      const next = new Map(s.cards)
      next.delete(id)
      return { cards: next }
    }),
}))
