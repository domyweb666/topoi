import { create } from 'zustand'

// 卡片標籤選單暫態(2026-07-06)。
// 從 CardInfoPanel 的「管理標籤」按鈕打開;打開時會順手關掉卡片資訊面板,
// 所以 picker 不能掛在 CardInfoPanel 底下(會一起被卸載),改由 App 根層獨立渲染。
type CardTagPickerState = {
  cardId: string | null
  open: (cardId: string) => void
  close: () => void
}

export const useCardTagPickerStore = create<CardTagPickerState>((set) => ({
  cardId: null,
  open: (cardId) => set({ cardId }),
  close: () => set((s) => (s.cardId === null ? s : { cardId: null })),
}))
