import { create } from 'zustand'

// 點擊(非拖曳)block 把手時叫出的小選單狀態。
// el = null 代表關閉;x/y 為選單左上角螢幕座標。
// L6:存 wrap 的 DOM 元素而非數字索引 —— 選單開著時編輯器仍有 focus,使用者
// 繼續打字(上方 Enter 拆段)會讓索引全體位移,拿「開選單當下」的索引執行
// 刪除/轉換會砍到別的 block。BlockActionMenu 在執行動作當下才用
// topLevelWraps().indexOf(el) 換算即時索引(跟拖曳同一套元素識別,見 blockDnd.ts)。
// editor 不放進來 — 由 BlockActionMenu 從 CardEditor 拿 prop(全域只有一張卡在編輯)。
type BlockMenuState = {
  el: HTMLElement | null
  x: number
  y: number
  open: (el: HTMLElement, x: number, y: number) => void
  close: () => void
}

export const useBlockMenu = create<BlockMenuState>((set) => ({
  el: null,
  x: 0,
  y: 0,
  open: (el, x, y) => set({ el, x, y }),
  close: () => set({ el: null }),
}))
