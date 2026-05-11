import { create } from 'zustand'

// Section 右鍵選單暫態。screenX/Y 用來定位 menu;worldX/Y 拿來決定「在此新增卡片」的落點
type SectionContextMenuState = {
  open: boolean
  sectionId: string | null
  screenX: number
  screenY: number
  worldX: number
  worldY: number
  show: (sectionId: string, screenX: number, screenY: number, worldX: number, worldY: number) => void
  close: () => void
}

export const useSectionContextMenu = create<SectionContextMenuState>((set) => ({
  open: false,
  sectionId: null,
  screenX: 0,
  screenY: 0,
  worldX: 0,
  worldY: 0,
  show: (sectionId, screenX, screenY, worldX, worldY) =>
    set({ open: true, sectionId, screenX, screenY, worldX, worldY }),
  close: () =>
    set((s) => (s.open ? { open: false, sectionId: null, screenX: 0, screenY: 0, worldX: 0, worldY: 0 } : s)),
}))
