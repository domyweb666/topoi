import { create } from 'zustand'

// UI 狀態(階段 6 chunk A3 / A4 / C2)
// sidebarOpen:右側資訊面板開關
// sidebarTab:四個分頁。'tags' 是 A4 點 chip 自動跳的目標,搭配 selectedTag 滾到該 tag
// selectedTag:點 tag chip 時暫存,RightSidebar 會 setSidebarTab('tags') 並滾過去
export type SidebarTab = 'backlinks' | 'outgoing' | 'tags' | 'journal'

type UiState = {
  sidebarOpen: boolean
  sidebarTab: SidebarTab
  selectedTag: string | null
  // 批次 D:askAi modal 開啟狀態。值 = 源卡 id;null = 關閉
  askAiCardId: string | null
  // 全螢幕卡片(Open in new tab):值 = 卡 id;null = 關閉
  fullscreenCardId: string | null
  toggleSidebar: () => void
  setSidebarOpen: (v: boolean) => void
  setSidebarTab: (t: SidebarTab) => void
  setSelectedTag: (t: string | null) => void
  setAskAiCardId: (id: string | null) => void
  setFullscreenCardId: (id: string | null) => void
}

export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  sidebarTab: 'backlinks',
  selectedTag: null,
  askAiCardId: null,
  fullscreenCardId: null,
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarOpen: (v) => set({ sidebarOpen: v }),
  setSidebarTab: (t) => set({ sidebarTab: t }),
  setAskAiCardId: (id) => set({ askAiCardId: id }),
  setFullscreenCardId: (id) => set({ fullscreenCardId: id }),
  // 點 tag chip 時:同時設定 tag、強制切到 Tags 分頁、開 sidebar
  setSelectedTag: (t) =>
    set((s) => {
      if (t === null) return { selectedTag: null }
      return {
        selectedTag: t,
        sidebarTab: 'tags',
        sidebarOpen: s.sidebarOpen ? s.sidebarOpen : true,
      }
    }),
}))
