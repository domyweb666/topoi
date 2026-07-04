import { create } from 'zustand'

function readNumLs(key: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback
  const v = window.localStorage.getItem(key)
  if (!v) return fallback
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

// UI 狀態(階段 6 chunk A3 / A4 / C2)
// sidebarOpen:右側資訊面板開關
// sidebarTab:三個分頁。'tags' 是 A4 點 chip 自動跳的目標,搭配 selectedTag 滾到該 tag
// selectedTag:點 tag chip 時暫存,RightSidebar 會 setSidebarTab('tags') 並滾過去
export type SidebarTab = 'backlinks' | 'outgoing' | 'tags'

// 左側常駐抽屜的分頁(2026-05-10 新增)— 跟右側 sidebar 完全獨立
export type LeftPanelTab = 'tags' | 'library'

// 設定 modal 的分頁(2026-07-02:AI 供應商 + 收編原「資料/備份」)
export type SettingsTab = 'ai' | 'data'

type UiState = {
  sidebarOpen: boolean
  sidebarTab: SidebarTab
  selectedTag: string | null
  // 批次 D:askAi modal 開啟狀態。值 = 源卡 id;null = 關閉
  askAiCardId: string | null
  // 多選版本:值 = 源卡 ids 陣列(≥2);null = 關閉。跟 askAiCardId 互斥,只用其一
  askAiMultiIds: string[] | null
  // 全螢幕卡片(Open in new tab):值 = 卡 id;null = 關閉
  fullscreenCardId: string | null
  // 左側面板:tag 庫 / 卡片庫
  leftPanelOpen: boolean
  leftPanelTab: LeftPanelTab
  // 用 tag 篩選白板:不為 null 時,白板上沒這個 tag 的卡片淡化
  tagFilter: string | null
  // 匯入 modal 開關
  importOpen: boolean
  // 設定 modal:null = 關;值 = 目前分頁(AI 供應商 / 資料與備份)
  // 前身是 dataMenuOpen(資料/備份 modal),2026-07-02 收編成設定的一個分頁
  settingsTab: SettingsTab | null
  // 右側 AI 助理面板(常駐 docked panel,跟 askAiCardId modal 不同)
  aiPanelOpen: boolean
  // 快捷鍵總表(? 或 LeftNav 開啟)
  shortcutsOpen: boolean
  // 兩側 panel 的寬度(可拖曳調整,LocalStorage 持久化)。給 InfiniteCanvas / LeftNav 跟著移
  leftSidebarWidth: number
  aiPanelWidth: number
  toggleSidebar: () => void
  setSidebarOpen: (v: boolean) => void
  setSidebarTab: (t: SidebarTab) => void
  setSelectedTag: (t: string | null) => void
  setAskAiCardId: (id: string | null) => void
  setAskAiMultiIds: (ids: string[] | null) => void
  setFullscreenCardId: (id: string | null) => void
  setLeftPanelOpen: (v: boolean) => void
  setLeftPanelTab: (t: LeftPanelTab) => void
  setTagFilter: (t: string | null) => void
  setImportOpen: (v: boolean) => void
  setSettingsTab: (t: SettingsTab | null) => void
  setAiPanelOpen: (v: boolean) => void
  toggleAiPanel: () => void
  setShortcutsOpen: (v: boolean) => void
  setLeftSidebarWidth: (n: number) => void
  setAiPanelWidth: (n: number) => void
}

export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  sidebarTab: 'backlinks',
  selectedTag: null,
  askAiCardId: null,
  askAiMultiIds: null,
  fullscreenCardId: null,
  leftPanelOpen: false,
  leftPanelTab: 'tags',
  tagFilter: null,
  importOpen: false,
  settingsTab: null,
  aiPanelOpen: false,
  shortcutsOpen: false,
  leftSidebarWidth: readNumLs('cardbox.leftSidebar.width', 360),
  aiPanelWidth: readNumLs('cardbox.aiPanel.width', 360),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarOpen: (v) => set({ sidebarOpen: v }),
  setSidebarTab: (t) => set({ sidebarTab: t }),
  // 設一邊就把另一邊關掉,確保兩個 modal 不會同時開
  setAskAiCardId: (id) => set(id ? { askAiCardId: id, askAiMultiIds: null } : { askAiCardId: null }),
  setAskAiMultiIds: (ids) => set(ids ? { askAiMultiIds: ids, askAiCardId: null } : { askAiMultiIds: null }),
  setFullscreenCardId: (id) => set({ fullscreenCardId: id }),
  setLeftPanelOpen: (v) => set({ leftPanelOpen: v }),
  setLeftPanelTab: (t) => set({ leftPanelTab: t }),
  setTagFilter: (t) => set({ tagFilter: t }),
  setImportOpen: (v) => set({ importOpen: v }),
  setSettingsTab: (t) => set({ settingsTab: t }),
  setAiPanelOpen: (v) => set({ aiPanelOpen: v }),
  toggleAiPanel: () => set((s) => ({ aiPanelOpen: !s.aiPanelOpen })),
  setShortcutsOpen: (v) => set({ shortcutsOpen: v }),
  setLeftSidebarWidth: (n) => {
    if (typeof window !== 'undefined') window.localStorage.setItem('cardbox.leftSidebar.width', String(n))
    set({ leftSidebarWidth: n })
  },
  setAiPanelWidth: (n) => {
    if (typeof window !== 'undefined') window.localStorage.setItem('cardbox.aiPanel.width', String(n))
    set({ aiPanelWidth: n })
  },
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
