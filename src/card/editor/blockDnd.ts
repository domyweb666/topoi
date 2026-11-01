// Block 拖曳重排(階段 6 chunk A2 重做版)— pointer-based,不用 HTML5 dnd
//
// 手勢:hover block 時左側浮出 ⠿ 把手,只有按住把手才能拖。
// 為什麼不做「按住 block 任意處拖曳」(4e2be4c 的第一版):
// 那版位移 ≥ 4px 就清掉原生 selection,跟 BubbleMenu 的「拖曳反白 → 浮出格式選單」直接打架。
// 把手做在每個 block wrapper 內部 absolute 定位,對齊由 DOM 結構保證,
// 不會重蹈階段 5 gutter 圖層「對齊不準」的問題(那版是獨立圖層自己算 block 位置)。
//
// IME:組字期間整段拒絕進入 dnd(對齊 CLAUDE.md §5.4 守衛精神,但不動 ime.ts)
import { create } from 'zustand'

export const DRAG_THRESHOLD = 4

// 拖放目標:目標 block 的 wrap DOM + 插在它前 / 後。
// 用 DOM 元素(不用 slate path)當識別 —— path 會因為 memo 沒重繪而過期,
// 導致「拖 X 放開卻搬到 Y」。DOM 元素 + 即時 DOM 順序永遠是最新的。
export type DropTarget = { el: HTMLElement; position: 'before' | 'after' } | null

// 進行中的拖曳狀態(供 DraggableBlock 們訂閱以畫 ghost / drop indicator)
type DndState = {
  // 拖曳中的群組全部 wrap DOM(第一個 = 起點;清單父項會連同縮排子項)。空 = 沒在拖。
  groupEls: HTMLElement[]
  // 目標 wrap + before/after(畫 drop indicator 用)
  dropTarget: DropTarget
  // 跟著游標的浮動預覽:被拖 block 的 HTML 快照 + 原寬度 + 當前游標座標
  // (DragGhostPortal 訂閱這幾個;cursorX/Y 每次 pointermove 都更新)
  ghostHtml: string | null
  ghostWidth: number
  cursorX: number
  cursorY: number

  start: (groupEls: HTMLElement[], ghostHtml: string, ghostWidth: number) => void
  setDropTarget: (t: DropTarget) => void
  setCursor: (x: number, y: number) => void
  end: () => void
}

export const useBlockDnd = create<DndState>((set) => ({
  groupEls: [],
  dropTarget: null,
  ghostHtml: null,
  ghostWidth: 0,
  cursorX: 0,
  cursorY: 0,
  start: (groupEls, ghostHtml, ghostWidth) =>
    set({ groupEls, dropTarget: null, ghostHtml, ghostWidth }),
  // 目標沒變就不更新(避免每次 pointermove 都害所有 block 重繪)
  setDropTarget: (t) =>
    set((s) =>
      s.dropTarget?.el === t?.el && s.dropTarget?.position === t?.position
        ? s
        : { dropTarget: t },
    ),
  setCursor: (x, y) => set({ cursorX: x, cursorY: y }),
  end: () => set({ groupEls: [], dropTarget: null, ghostHtml: null }),
}))

// 依 DOM 順序取得所有頂層 block 的 wrap(= editor.children 順序,1:1)。
// 非頂層 / inline 不會有 .cardbox-block-wrap,所以這裡拿到的都是頂層 block。
export function topLevelWraps(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.cardbox-block-wrap'))
}

// document 級的 IME 監聽(避免去動 ime.ts 內部 ref)
// 用 module 變數 + 一次性 attach,任何 DraggableBlock 都共享
let imeAttached = false
let imeComposing = false

function ensureImeListener() {
  if (imeAttached || typeof document === 'undefined') return
  imeAttached = true
  document.addEventListener('compositionstart', () => {
    imeComposing = true
  })
  document.addEventListener('compositionend', () => {
    imeComposing = false
  })
}

export function isImeComposing(): boolean {
  ensureImeListener()
  return imeComposing
}

// 從 pointer 的 Y 座標找出唯一的插入位置。
// 純 Y 軸判定,完全不靠 elementFromPoint / X —— 垂直重排跟 x 無關,而且抓把手時游標一直
// 待在左側溝槽,用 elementFromPoint 常常命中不到 block(尤其 toggle / 有特殊內部結構的)。
//
// 正規化成「每個間隙唯一一條線」(對齊 Heptabase):由上到下找第一個「中線在游標下方」的
// block → 插在它前面;都在游標上方 → 插在最後一個之後。這樣同一個間隙不會同時有
// 「A 的 after」與「B 的 before」兩個目標互相跳。
// 只有一張卡在編輯,頁面上所有 .cardbox-block-wrap 都是同一個編輯器、且照 DOM 順序 = block 順序。
export function dropTargetAtPoint(clientY: number): DropTarget {
  const wraps = topLevelWraps().filter((w) => w.getBoundingClientRect().height > 0)
  if (wraps.length === 0) return null
  // 固定標題上面那個間隙不算目標:拖到標題上方一律落在標題正下方,標題永遠是第一行
  // (2026-11-02 多米)。標題的 wrap 沒有把手、也不畫指示線,所以從下一塊算起
  const from = wraps[0].hasAttribute('data-fixed-title') ? 1 : 0
  if (from === wraps.length) return { el: wraps[0], position: 'after' }
  // 由上到下,插在第一個「中線在游標下方」的 block 前面 → 每個間隙唯一一條線(對齊 Heptabase)
  for (const w of wraps.slice(from)) {
    const r = w.getBoundingClientRect()
    if (clientY < r.top + r.height / 2) return { el: w, position: 'before' }
  }
  // 游標在所有 block 中線之下 → 插在最後一個之後
  return { el: wraps[wraps.length - 1], position: 'after' }
}
