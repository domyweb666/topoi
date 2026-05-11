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
// collapsed:卡片摺疊,只顯示第一行標題、卡高鎖 36px(階段 6 chunk A1)
export type CardPlacement = {
  cardId: string
  x: number
  y: number
  width: number
  height: number
  collapsed?: boolean
}

type CardState = {
  cards: Map<string, Card>
  placements: Map<string, CardPlacement>

  // 整批載入(用於 Dexie hydrate / dev seed)
  hydrate: (cards: Card[], placements: CardPlacement[]) => void

  // 新增一張卡片(需同時提供位置)
  addCard: (card: Card, placement: CardPlacement) => void

  // 只進卡片庫,不放白板(匯入用)
  addCardOnly: (card: Card) => void

  // 批次匯入(一次 set 觸發一次 spatialIndex 重建 / autosave)
  addManyCards: (cards: Card[]) => void

  // 已存在的卡片補上 placement(從卡片庫拖到白板)
  addPlacement: (cardId: string, x: number, y: number, width?: number, height?: number) => void

  // 從白板移除 placement,卡片本體留在庫裡
  removePlacement: (cardId: string) => void

  // 對所有卡片 md 套同一個轉換(tag rename / delete 用)
  applyToAllMd: (fn: (md: string) => string) => void

  // 編輯卡片內容(更新 md + updatedAt)
  updateMd: (id: string, md: string) => void

  // 移動卡片(只改 placement,不動卡片本體)
  movePlacement: (cardId: string, x: number, y: number) => void

  // 改卡片大小(只改 placement.width/height,不動 x/y)
  resizePlacement: (cardId: string, width: number, height: number) => void

  // 同時改位置與大小(8 向 resize 用:從左/上邊緣拉時 x/y 也要跟著動)
  // 用一個 set 完成兩件事,避免兩次 spatialIndex 重建
  setPlacementBox: (cardId: string, x: number, y: number, width: number, height: number) => void

  // 批量平移多張卡片(用於多選整批拖曳)
  // 一次 set 觸發一次 spatialIndex 重建 + 一次 autosave 排程,效率比逐張高
  batchMove: (ids: Iterable<string>, dx: number, dy: number) => void

  // 切換 collapsed(卡片摺疊只顯示標題)
  setCollapsed: (cardId: string, v: boolean) => void

  // 寫卡片 metadata 的某幾個欄位(color / tag manage / journal 用)
  setMetadata: (cardId: string, partial: Record<string, unknown>) => void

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

  addCardOnly: (card) =>
    set((s) => {
      const cards = new Map(s.cards)
      cards.set(card.id, card)
      return { cards }
    }),

  addManyCards: (incoming) =>
    set((s) => {
      if (incoming.length === 0) return s
      const cards = new Map(s.cards)
      for (const c of incoming) cards.set(c.id, c)
      return { cards }
    }),

  addPlacement: (cardId, x, y, width = 480, height = 320) =>
    set((s) => {
      if (!s.cards.has(cardId)) return s
      if (s.placements.has(cardId)) return s
      const placements = new Map(s.placements)
      placements.set(cardId, { cardId, x, y, width, height })
      return { placements }
    }),

  removePlacement: (cardId) =>
    set((s) => {
      if (!s.placements.has(cardId)) return s
      const placements = new Map(s.placements)
      placements.delete(cardId)
      return { placements }
    }),

  applyToAllMd: (fn) =>
    set((s) => {
      const cards = new Map(s.cards)
      const now = Date.now()
      let changed = false
      s.cards.forEach((c, id) => {
        const next = fn(c.md)
        if (next !== c.md) {
          cards.set(id, { ...c, md: next, updatedAt: now })
          changed = true
        }
      })
      return changed ? { cards } : s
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

  setPlacementBox: (cardId, x, y, width, height) =>
    set((s) => {
      const existing = s.placements.get(cardId)
      if (!existing) return s
      const placements = new Map(s.placements)
      placements.set(cardId, { ...existing, x, y, width, height })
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

  setCollapsed: (cardId, v) =>
    set((s) => {
      const existing = s.placements.get(cardId)
      if (!existing) return s
      // 不寫進去未變化的值,避免 autosave 誤判 dirty
      if ((existing.collapsed ?? false) === v) return s
      const placements = new Map(s.placements)
      placements.set(cardId, { ...existing, collapsed: v })
      return { placements }
    }),

  setMetadata: (cardId, partial) =>
    set((s) => {
      const existing = s.cards.get(cardId)
      if (!existing) return s
      const cards = new Map(s.cards)
      cards.set(cardId, {
        ...existing,
        metadata: { ...existing.metadata, ...partial },
        updatedAt: Date.now(),
      })
      return { cards }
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
