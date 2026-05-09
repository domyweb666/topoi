import { create } from 'zustand'
import type { SnapGuide } from '../canvas/snap'

// 拖曳對齊的紅色參考線。單一拖曳期間放這裡,結束清空。
type SnapState = {
  guides: SnapGuide[]
  setGuides: (g: SnapGuide[]) => void
  clear: () => void
}

export const useSnapStore = create<SnapState>((set) => ({
  guides: [],
  setGuides: (guides) => set({ guides }),
  clear: () => set({ guides: [] }),
}))
