import { create } from 'zustand'

// 卡片資訊面板暫態(2026-05-10)
// 從 CardContextMenu 的「卡片資訊」項點開,取代原右鍵選單位置
type CardInfoState = {
  cardId: string | null
  x: number
  y: number
  open: (cardId: string, x: number, y: number) => void
  close: () => void
}

export const useCardInfoStore = create<CardInfoState>((set) => ({
  cardId: null,
  x: 0,
  y: 0,
  open: (cardId, x, y) => set({ cardId, x, y }),
  close: () => set((s) => (s.cardId === null ? s : { cardId: null })),
}))
