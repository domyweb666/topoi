import { create } from 'zustand'

// ── placement 變動提示(給 spatialIndex 的熱路徑優化)──
// 單卡拖曳每幀觸發 movePlacement,spatialIndex 靠全量 ref-diff 找變動是 O(n)/幀
// (10k 卡實測 ~0.44ms/幀)。這裡把「這次 set 動到哪些 placement」記下來,
// spatialIndex 讀完即清、改成只處理 O(變動數)。
// 沒提示的變動路徑(hydrate / 未來新增的 action 忘了記)spatialIndex 會退回全量
// diff,結果仍正確 — 提示只是加速,不是正確性依賴。
let placementDeltaIds: string[] | null = null

function notePlacementDelta(ids: string[]): void {
  if (placementDeltaIds === null) {
    placementDeltaIds = ids
    return
  }
  // 同一輪通知前疊了多次變動(理論上 zustand set 是同步通知,不會發生;防禦性保留)
  placementDeltaIds.push(...ids)
}

// 取出並清空。只給 spatialIndex 用;其他訂閱者拿走會害 spatialIndex 退回全量 diff
export function consumePlacementDelta(): string[] | null {
  const d = placementDeltaIds
  placementDeltaIds = null
  return d
}

// 卡片 metadata 的已知欄位(L2 型別收口)。
// index signature 保留 CLAUDE.md「預留擴充」的彈性 — 代價是打錯的「未知 key」
// 仍過得了編譯;收口的實際收益是已知 key 的型別錯誤(tags: 'x')會被抓、
// 讀取端不用再 as 轉型。磁碟資料仍可能是壞的,讀取端的 runtime 防禦要保留。
export interface CardMetadata {
  tags?: string[]
  color?: string | null
  manualHeight?: boolean
  // 筆記卡原文格的高度(px)。每張卡各自記:拖一張卡的握把不能連動旁邊的卡
  // (2026-10-31 多米回報的 bug,推翻同日「全域旋鈕」的決定)。沒有這欄就用 uiStore 的預設
  sourcePaneH?: number
  // AI 生成卡的溯源欄位(摘要來源卡 / 問答來源卡 / 對話 id / 訊息 id)
  aiSummaryOf?: string[]
  aiSourceCardId?: string
  aiSourceCardIds?: string[]
  aiConvId?: string
  aiMsgId?: string
  [key: string]: unknown
}

// 卡片本體 — 跟空間位置完全分離(CLAUDE.md §2.3)
export type Card = {
  id: string
  md: string
  luhmannId?: string
  metadata: CardMetadata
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

  // 批量絕對移動(對齊/均分、movePlacements undo/redo 用)。
  // 跟 batchMove 同款:一次 Map 拷貝 + 一次通知,不逐張 movePlacement(M3)
  moveManyTo: (moves: { id: string; x: number; y: number }[]) => void

  // 切換 collapsed(卡片摺疊只顯示標題)
  setCollapsed: (cardId: string, v: boolean) => void

  // 寫卡片 metadata 的某幾個欄位(color / tag manage / journal 用)
  setMetadata: (cardId: string, partial: Partial<CardMetadata>) => void

  // 批量寫 metadata(批次染色/加 tag、tag 改名/刪除、setMetadataBatch undo/redo 用)
  setMetadataMany: (entries: { id: string; partial: Partial<CardMetadata> }[]) => void

  // 刪除卡片(連同 placement)
  removeCard: (id: string) => void

  // 批次刪卡(H4):一次 set,不逐張拷貝 Map。呼叫端走 src/card/deleteCards.ts
  removeCards: (ids: readonly string[]) => void

  // 批次還原卡片 + placement(removeCards 的 undo 用)
  addCardsWithPlacements: (entries: { card: Card; placement: CardPlacement }[]) => void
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
      notePlacementDelta([placement.cardId])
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
      notePlacementDelta([cardId])
      return { placements }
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
      notePlacementDelta([cardId])
      return { placements }
    }),

  resizePlacement: (cardId, width, height) =>
    set((s) => {
      const existing = s.placements.get(cardId)
      if (!existing) return s
      const placements = new Map(s.placements)
      placements.set(cardId, { ...existing, width, height })
      notePlacementDelta([cardId])
      return { placements }
    }),

  setPlacementBox: (cardId, x, y, width, height) =>
    set((s) => {
      const existing = s.placements.get(cardId)
      if (!existing) return s
      const placements = new Map(s.placements)
      placements.set(cardId, { ...existing, x, y, width, height })
      notePlacementDelta([cardId])
      return { placements }
    }),

  batchMove: (ids, dx, dy) =>
    set((s) => {
      const placements = new Map(s.placements)
      const moved: string[] = []
      for (const id of ids) {
        const p = s.placements.get(id)
        if (!p) continue
        placements.set(id, { ...p, x: p.x + dx, y: p.y + dy })
        moved.push(id)
      }
      if (moved.length === 0) return s
      notePlacementDelta(moved)
      return { placements }
    }),

  moveManyTo: (moves) =>
    set((s) => {
      const placements = new Map(s.placements)
      const moved: string[] = []
      for (const m of moves) {
        const p = s.placements.get(m.id)
        if (!p) continue
        placements.set(m.id, { ...p, x: m.x, y: m.y })
        moved.push(m.id)
      }
      if (moved.length === 0) return s
      notePlacementDelta(moved)
      return { placements }
    }),

  setCollapsed: (cardId, v) =>
    set((s) => {
      const existing = s.placements.get(cardId)
      if (!existing) return s
      // 不寫進去未變化的值,避免 autosave 誤判 dirty
      if ((existing.collapsed ?? false) === v) return s
      const placements = new Map(s.placements)
      placements.set(cardId, { ...existing, collapsed: v })
      notePlacementDelta([cardId])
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

  setMetadataMany: (entries) =>
    set((s) => {
      const cards = new Map(s.cards)
      const now = Date.now()
      let changed = false
      for (const e of entries) {
        const existing = s.cards.get(e.id)
        if (!existing) continue
        cards.set(e.id, {
          ...existing,
          metadata: { ...existing.metadata, ...e.partial },
          updatedAt: now,
        })
        changed = true
      }
      return changed ? { cards } : s
    }),

  removeCard: (id) =>
    set((s) => {
      const cards = new Map(s.cards)
      const placements = new Map(s.placements)
      cards.delete(id)
      placements.delete(id)
      notePlacementDelta([id])
      return { cards, placements }
    }),

  removeCards: (ids) =>
    set((s) => {
      if (ids.length === 0) return s
      const cards = new Map(s.cards)
      const placements = new Map(s.placements)
      for (const id of ids) {
        cards.delete(id)
        placements.delete(id)
      }
      notePlacementDelta([...ids])
      return { cards, placements }
    }),

  addCardsWithPlacements: (entries) =>
    set((s) => {
      if (entries.length === 0) return s
      const cards = new Map(s.cards)
      const placements = new Map(s.placements)
      const ids: string[] = []
      for (const e of entries) {
        cards.set(e.card.id, e.card)
        placements.set(e.placement.cardId, e.placement)
        ids.push(e.placement.cardId)
      }
      notePlacementDelta(ids)
      return { cards, placements }
    }),
}))
