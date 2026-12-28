import { create } from 'zustand'
import { flushActiveEditor } from './editingStore'

function readNumLs(key: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback
  const v = window.localStorage.getItem(key)
  if (!v) return fallback
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

// 側欄拖曳調寬時每個 pointermove 都會進 setter(每秒 60-120 次),
// localStorage 是同步 IO,逐次寫會在低階機器掉幀;持久化只需要最終值,
// 所以 debounce 200ms 再落盤(L18)。記憶體 state 仍即時更新,不影響畫布跟動。
const lsWriteTimers = new Map<string, number>()
function writeLsDebounced(key: string, value: string): void {
  if (typeof window === 'undefined') return
  const prev = lsWriteTimers.get(key)
  if (prev !== undefined) window.clearTimeout(prev)
  lsWriteTimers.set(
    key,
    window.setTimeout(() => {
      lsWriteTimers.delete(key)
      try {
        window.localStorage.setItem(key, value)
      } catch {
        // localStorage 滿 / 被禁用:寬度只活在本次 session,不阻斷拖曳
      }
    }, 200),
  )
}

// 原文區面板高度的上下限(2026-10-31 多米:要能拖著調上下兩格的比例)。
// 上限只是防呆:原本 900,原文格長到那裡就拉不下去(2026-11-01 多米回報),卡高本來就跟著格子長
export const SOURCE_PANE_MIN_H = 80
export const SOURCE_PANE_MAX_H = 4000
export const SOURCE_PANE_DEFAULT_H = 360

// 縮放到多少以上卡片才顯示完整內容(DOM 近景;以下是 canvas 畫的標題和灰線)。2026-11-02 多米:
// 設定頁可調,先定 30%、同日改預設 50%。11-01 定 75% 的理由是「75% 以下讀不到內文」;多米要的是 75% 以下也能直接
// 操作卡片,dom-density.mjs 量過自然排法 30% 一屏約 22 張、平移不掉幀(DECISIONS.md 同日)。選項跟設定頁下拉選單同一份
export const FULL_CARD_ZOOM_DEFAULT = 0.5
export const FULL_CARD_ZOOM_OPTIONS = [0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.75, 1] as const
function readFullCardZoom(): number {
  const z = readNumLs('cardbox.fullCardZoom', FULL_CARD_ZOOM_DEFAULT)
  return Math.min(1, Math.max(0.2, z))
}

function applySourcePaneVar(h: number): void {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty('--cb-source-h', `${h}px`)
}

// UI 狀態(階段 6 chunk A3 / A4 / C2)
// sidebarOpen:右側資訊面板開關
// sidebarTab:2026-12-09 第 2 期起側欄不再分頁,一欄往下捲;這個值變成「要捲到哪一區」。
//   名字沒改,呼叫端(CardView 的反向連結徽章等)不用跟著動
// sidebarScrollSeq:每次 setSidebarTab / setSelectedTag 加一。同一區連按兩次值沒變,
//   靠這個數字側欄才知道「又被叫了一次,再捲過去」;平常換卡不捲,免得標題被捲出畫面
// selectedTag:點標籤時暫存,側欄在標籤下面展開同標籤的其他卡
export type SidebarTab = 'backlinks' | 'outgoing' | 'tags'

// 卡片資訊側欄寬度。canvasNav 算可見白板區要扣掉它,所以放 store 這邊給兩邊共用
// (放 RightSidebar 會變成 canvasNav ↔ RightSidebar 互相 import)
export const INFO_SIDEBAR_W = 380

// 左側常駐抽屜的分頁(2026-05-10 新增)— 跟右側 sidebar 完全獨立
export type LeftPanelTab = 'tags' | 'library'

// 設定 modal 的分頁(2026-07-02:AI 供應商 + 收編原「資料/備份」;
// 2026-07-05:快捷鍵表也收編進設定;2026-07-06:新增「新手上路」;2026-12-28:支援對話)
export type SettingsTab = 'guide' | 'appearance' | 'ai' | 'data' | 'shortcuts' | 'support'

type UiState = {
  sidebarOpen: boolean
  sidebarTab: SidebarTab
  sidebarScrollSeq: number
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
  // 兩側 panel 的寬度(可拖曳調整,LocalStorage 持久化)。給 InfiniteCanvas 跟著移
  leftSidebarWidth: number
  aiPanelWidth: number
  // 原文區面板的預設高度(卡片下半部那一格)。每張卡自己拖出來的值存在
  // card.metadata.sourcePaneH(2026-10-31 多米:全域旋鈕會讓拖一張、旁邊那張跟著動);
  // 這個值只給沒調過的卡用,塞在 :root 的 --cb-source-h,卡片 inline 變數會蓋過它
  sourcePaneH: number
  // minimap 收合(2026-10-31):右下角同時有 minimap、縮放鈕,視窗貼齊到 640 寬時
  // 蓋掉三分之一白板。null = 沒手動設過,照視窗寬度自動決定(Minimap.tsx)
  minimapCollapsed: boolean | null
  // 滾輪動作(2026-11-01 A5):auto = 滑鼠滾輪縮放、觸控板雙指平移(useGestures 從事件判斷);
  // 平滑滾輪的滑鼠會被當成觸控板,所以留 zoom / pan 兩個強制選項
  wheelMode: WheelMode
  // 完整卡片從多大的縮放開始(foveaIds.highTierAt 每幀讀)
  fullCardZoom: number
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
  setLeftSidebarWidth: (n: number) => void
  setAiPanelWidth: (n: number) => void
  setSourcePaneH: (n: number) => void
  setMinimapCollapsed: (v: boolean) => void
  setWheelMode: (m: WheelMode) => void
  setFullCardZoom: (z: number) => void
}

export type WheelMode = 'auto' | 'zoom' | 'pan'
function readWheelMode(): WheelMode {
  if (typeof window === 'undefined') return 'auto'
  const v = window.localStorage.getItem('cardbox.wheel.mode')
  return v === 'zoom' || v === 'pan' ? v : 'auto'
}

function readMinimapCollapsed(): boolean | null {
  if (typeof window === 'undefined') return null
  const v = window.localStorage.getItem('cardbox.minimap.collapsed')
  return v === '1' ? true : v === '0' ? false : null
}

// 中、小寬度(1007 以下)兩側面板一次只開一邊:都開著白板會被蓋光。
// 分界跟線框一致(.uiux-win/02-流程-暫定.md:大 1008 以上)
export const NARROW_MAX = 1007
const isNarrow = () => typeof window !== 'undefined' && window.innerWidth <= NARROW_MAX
const leftClosedIfNarrow = () => (isNarrow() ? { leftPanelOpen: false } : {})
const rightClosedIfNarrow = () => (isNarrow() ? { sidebarOpen: false, ...AI_CLOSED } : {})

// 開卡片資訊時把 AI 助理整個收掉(含「問這張卡」的狀態,不然面板會因為它又開回來)
const AI_CLOSED = { aiPanelOpen: false, askAiCardId: null, askAiMultiIds: null }

export const useUiStore = create<UiState>((set) => ({
  sidebarOpen: false,
  sidebarTab: 'backlinks',
  sidebarScrollSeq: 0,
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
  leftSidebarWidth: readNumLs('cardbox.leftSidebar.width', 360),
  aiPanelWidth: readNumLs('cardbox.aiPanel.width', 360),
  sourcePaneH: readNumLs('cardbox.sourcePane.h', SOURCE_PANE_DEFAULT_H),
  minimapCollapsed: readMinimapCollapsed(),
  setMinimapCollapsed: (v) => {
    writeLsDebounced('cardbox.minimap.collapsed', v ? '1' : '0')
    set({ minimapCollapsed: v })
  },
  wheelMode: readWheelMode(),
  setWheelMode: (m) => {
    writeLsDebounced('cardbox.wheel.mode', m)
    set({ wheelMode: m })
  },
  fullCardZoom: readFullCardZoom(),
  setFullCardZoom: (z) => {
    writeLsDebounced('cardbox.fullCardZoom', String(z))
    set({ fullCardZoom: z })
  },
  // 卡片資訊與 AI 助理佔右邊同一塊位置(2026-11-15 版面重排),開一個就關另一個
  toggleSidebar: () => set((s) => (s.sidebarOpen ? { sidebarOpen: false } : { sidebarOpen: true, ...AI_CLOSED, ...leftClosedIfNarrow() })),
  setSidebarOpen: (v) => set(v ? { sidebarOpen: true, ...AI_CLOSED, ...leftClosedIfNarrow() } : { sidebarOpen: false }),
  setSidebarTab: (t) => set((s) => ({ sidebarTab: t, sidebarScrollSeq: s.sidebarScrollSeq + 1 })),
  // 設一邊就把另一邊關掉,確保兩個 modal 不會同時開
  setAskAiCardId: (id) =>
    set(id ? { askAiCardId: id, askAiMultiIds: null, sidebarOpen: false, ...leftClosedIfNarrow() } : { askAiCardId: null }),
  setAskAiMultiIds: (ids) =>
    set(ids ? { askAiMultiIds: ids, askAiCardId: null, sidebarOpen: false, ...leftClosedIfNarrow() } : { askAiMultiIds: null }),
  // 開 / 換 / 關放大編輯前,先把目前編輯器還沒過 checkpoint 的字逼進 store。
  // 放大編輯 mount 時是從 store 讀內容;以前打完字立刻按「開啟為全螢幕」,
  // 讀到的是舊內容,剛打的字就不見了(2026-10-29 修,原版就有這個問題)。
  // 放在 setter 裡,所有入口(卡片工具列、Ctrl+Enter、最近編輯、資訊欄、card-ref)一次修好。
  setFullscreenCardId: (id) => {
    flushActiveEditor()
    set({ fullscreenCardId: id })
  },
  setLeftPanelOpen: (v) => set(v ? { leftPanelOpen: true, ...rightClosedIfNarrow() } : { leftPanelOpen: false }),
  setLeftPanelTab: (t) => set({ leftPanelTab: t }),
  setTagFilter: (t) => set({ tagFilter: t }),
  setImportOpen: (v) => set({ importOpen: v }),
  setSettingsTab: (t) => set({ settingsTab: t }),
  setAiPanelOpen: (v) => set(v ? { aiPanelOpen: true, sidebarOpen: false, ...leftClosedIfNarrow() } : { aiPanelOpen: false }),
  toggleAiPanel: () => set((s) => (s.aiPanelOpen ? { aiPanelOpen: false } : { aiPanelOpen: true, sidebarOpen: false, ...leftClosedIfNarrow() })),
  setLeftSidebarWidth: (n) => {
    writeLsDebounced('cardbox.leftSidebar.width', String(n))
    set({ leftSidebarWidth: n })
  },
  setAiPanelWidth: (n) => {
    writeLsDebounced('cardbox.aiPanel.width', String(n))
    set({ aiPanelWidth: n })
  },
  // 高度同時寫進 CSS 變數:原文區面板在預覽、編輯、放大編輯三個地方各渲染一次,
  // 與其把數字傳三條路進去,不如讓 CSS 自己讀同一個變數
  setSourcePaneH: (n) => {
    const h = Math.round(Math.min(SOURCE_PANE_MAX_H, Math.max(SOURCE_PANE_MIN_H, n)))
    writeLsDebounced('cardbox.sourcePane.h', String(h))
    applySourcePaneVar(h)
    set({ sourcePaneH: h })
  },
  // 點標籤時:同時設定 tag、捲到標籤那區、開 sidebar
  setSelectedTag: (t) =>
    set((s) => {
      if (t === null) return { selectedTag: null }
      return {
        selectedTag: t,
        sidebarTab: 'tags',
        sidebarScrollSeq: s.sidebarScrollSeq + 1,
        sidebarOpen: true,
        ...AI_CLOSED,
        ...leftClosedIfNarrow(),
      }
    }),
}))

// 啟動時把持久化的高度推進 CSS 變數(setter 以外的唯一入口)
applySourcePaneVar(useUiStore.getState().sourcePaneH)
