import { create } from 'zustand'

// UI 狀態(階段 6 chunk A3 / A4)
// sidebarOpen:右側資訊面板開關(backlinks / outgoing / 之後的 tags / journal)
// selectedTag:批次 A4 點 tag chip 時暫存,批次 C 才會接 sidebar Tags 分頁
type UiState = {
  sidebarOpen: boolean
  selectedTag: string | null
  toggleSidebar: () => void
  setSidebarOpen: (v: boolean) => void
  setSelectedTag: (t: string | null) => void
}

export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  selectedTag: null,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarOpen: (v) => set({ sidebarOpen: v }),
  setSelectedTag: (t) => set({ selectedTag: t }),
}))
