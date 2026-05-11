import { create } from 'zustand'

// 白板空白處右鍵選單暫態。
// screenX/Y 用來定位 menu DOM,worldX/Y 用來決定新建項目落點
type CanvasContextMenuState = {
  open: boolean
  screenX: number
  screenY: number
  worldX: number
  worldY: number
  show: (screenX: number, screenY: number, worldX: number, worldY: number) => void
  close: () => void
}

export const useCanvasContextMenu = create<CanvasContextMenuState>((set) => ({
  open: false,
  screenX: 0,
  screenY: 0,
  worldX: 0,
  worldY: 0,
  show: (screenX, screenY, worldX, worldY) =>
    set({ open: true, screenX, screenY, worldX, worldY }),
  close: () => set((s) => (s.open ? { open: false, screenX: 0, screenY: 0, worldX: 0, worldY: 0 } : s)),
}))
