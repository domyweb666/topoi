import { create } from 'zustand'

// 「正在拖線中」的暫態。沒有持久化,只給 UX 用
// fromId 為 null = 沒在拖線
type LinkDraftState = {
  fromId: string | null
  toX: number
  toY: number
  start: (fromId: string, x: number, y: number) => void
  move: (x: number, y: number) => void
  // 結束拖線。回傳當下的 fromId(供 InfiniteCanvas 決定要不要建 link)
  end: () => string | null
}

export const useLinkDraft = create<LinkDraftState>((set, get) => ({
  fromId: null,
  toX: 0,
  toY: 0,
  start: (fromId, x, y) => set({ fromId, toX: x, toY: y }),
  move: (x, y) => set({ toX: x, toY: y }),
  end: () => {
    const fromId = get().fromId
    if (fromId !== null) set({ fromId: null })
    return fromId
  },
}))
