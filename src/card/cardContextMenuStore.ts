import { create } from 'zustand'

// 卡片右鍵選單暫態。CardView 觸發 open,App 內單一 <CardContextMenu/> 監聽繪製
type CardContextMenuState = {
  cardId: string | null
  x: number
  y: number
  open: (cardId: string, x: number, y: number) => void
  close: () => void
}

export const useCardContextMenu = create<CardContextMenuState>((set) => ({
  cardId: null,
  x: 0,
  y: 0,
  open: (cardId, x, y) => set({ cardId, x, y }),
  close: () => set((s) => (s.cardId === null ? s : { cardId: null })),
}))
