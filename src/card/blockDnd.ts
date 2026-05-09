// Block 拖曳重排(階段 6 chunk A2)— pointer-based,不用 HTML5 dnd
//
// 核心原則:不擋 Slate 自己的反白與點擊
// 1. pointerdown 不 preventDefault,只記下起點
// 2. 位移 < 4px → 不接管,Slate 照常處理
// 3. 位移 ≥ 4px → 進入 dnd 模式,setPointerCapture + 清空原生 selection
// 4. IME 組字期間整段拒絕進入 dnd(對齊 CLAUDE.md §5.4 守衛精神,但不動 ime.ts)
//
// API:純函式 + tiny imperative store(讓 SVG drop indicator 能訂閱)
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

  start: (path: Path) => void
  setDropTarget: (t: { path: Path; position: 'before' | 'after' } | null) => void
  end: () => void
}

export const useBlockDnd = create<DndState>((set) => ({
  draggingPath: null,
  dropTarget: null,
  start: (path) => set({ draggingPath: path, dropTarget: null }),
  setDropTarget: (t) => set({ dropTarget: t }),
  end: () => set({ draggingPath: null, dropTarget: null }),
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
