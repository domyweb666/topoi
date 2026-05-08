import { create } from 'zustand'

// 全域唯一的編輯中卡片 ID(CLAUDE.md §3.2 鐵則)
// 同一時間只能有一張卡片掛 Slate,這個 store 是判斷依據
type EditingState = {
  editingCardId: string | null
  setEditing: (id: string | null) => void
}

export const useEditingStore = create<EditingState>((set) => ({
  editingCardId: null,
  setEditing: (id) => set({ editingCardId: id }),
}))
