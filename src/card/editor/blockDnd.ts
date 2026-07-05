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
import type { Path } from 'slate'

export const DRAG_THRESHOLD = 4

// 進行中的拖曳狀態(供 DraggableBlock 們訂閱以畫 ghost / drop indicator)
type DndState = {
  // 正在拖的 block 路徑(編輯器內路徑,如 [3])
  draggingPath: Path | null
  // 滑鼠下方目前指到的 block 路徑(畫 drop indicator 用)
  // before: 插在該 block 之前 / after: 插在之後
  dropTarget: { path: Path; position: 'before' | 'after' } | null
  // 跟著游標的浮動預覽:被拖 block 的 HTML 快照 + 原寬度 + 當前游標座標
  // (DragGhostPortal 訂閱這幾個;cursorX/Y 每次 pointermove 都更新)
  ghostHtml: string | null
  ghostWidth: number
  cursorX: number
  cursorY: number

  start: (path: Path, ghostHtml: string, ghostWidth: number) => void
  setDropTarget: (t: { path: Path; position: 'before' | 'after' } | null) => void
  setCursor: (x: number, y: number) => void
  end: () => void
}

export const useBlockDnd = create<DndState>((set) => ({
  draggingPath: null,
  dropTarget: null,
  ghostHtml: null,
  ghostWidth: 0,
  cursorX: 0,
  cursorY: 0,
  start: (path, ghostHtml, ghostWidth) =>
    set({ draggingPath: path, dropTarget: null, ghostHtml, ghostWidth }),
  setDropTarget: (t) => set({ dropTarget: t }),
  setCursor: (x, y) => set({ cursorX: x, cursorY: y }),
  end: () => set({ draggingPath: null, dropTarget: null, ghostHtml: null }),
}))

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

// 從 pointer 螢幕座標找出對應的 block 路徑與插入位置
// 用 elementFromPoint 找 [data-block-path],用該 element 中線判斷 before/after
export function dropTargetAtPoint(
  clientX: number,
  clientY: number,
): { path: Path; position: 'before' | 'after' } | null {
  const el = document.elementFromPoint(clientX, clientY)
  if (!el) return null
  const blockEl = (el as HTMLElement).closest<HTMLElement>('[data-block-path]')
  if (!blockEl) return null
  const raw = blockEl.getAttribute('data-block-path')
  if (!raw) return null
  let path: Path
  try {
    path = JSON.parse(raw) as Path
  } catch {
    return null
  }
  const rect = blockEl.getBoundingClientRect()
  const mid = rect.top + rect.height / 2
  return { path, position: clientY < mid ? 'before' : 'after' }
}
