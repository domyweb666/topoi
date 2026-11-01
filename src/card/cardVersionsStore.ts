import { create } from 'zustand'

// 版本紀錄對話框暫態(2026-11-01)。從卡片資訊面板的「版本紀錄」那一列打開
type CardVersionsState = {
  cardId: string | null
  open: (cardId: string) => void
  close: () => void
}

export const useCardVersionsStore = create<CardVersionsState>((set) => ({
  cardId: null,
  open: (cardId) => set({ cardId }),
  close: () => set((s) => (s.cardId === null ? s : { cardId: null })),
}))
