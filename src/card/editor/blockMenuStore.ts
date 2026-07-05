import { create } from 'zustand'
import type { Path } from 'slate'

// 點擊(非拖曳)block 把手時叫出的小選單狀態。
// path = null 代表關閉;x/y 為選單左上角螢幕座標。
// editor 不放進來 — 由 BlockActionMenu 從 CardEditor 拿 prop(全域只有一張卡在編輯)。
type BlockMenuState = {
  path: Path | null
  x: number
  y: number
  open: (path: Path, x: number, y: number) => void
  close: () => void
}

export const useBlockMenu = create<BlockMenuState>((set) => ({
  path: null,
  x: 0,
  y: 0,
  open: (path, x, y) => set({ path, x, y }),
  close: () => set({ path: null }),
}))
