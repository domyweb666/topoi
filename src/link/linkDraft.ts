import { create } from 'zustand'

// 「正在拖線中」的暫態。沒有持久化,只給 UX 用
// fromId 為 null = 沒在拖線
// hoverTargetId:游標目前落在(或貼近)哪張卡 — 給 CardView 畫「放開就連到我」高亮,
// 也是 pointerup 建線的依據(比 elementFromPoint 寬鬆,貼近卡邊也算命中)
type LinkDraftState = {
  fromId: string | null
  toX: number
  toY: number
  hoverTargetId: string | null
  start: (fromId: string, x: number, y: number) => void
  move: (x: number, y: number) => void
  setHoverTarget: (id: string | null) => void
  // 結束拖線。回傳當下的 fromId(供 InfiniteCanvas 決定要不要建 link)
  end: () => string | null
}

export const useLinkDraft = create<LinkDraftState>((set, get) => ({
  fromId: null,
  toX: 0,
  toY: 0,
  hoverTargetId: null,
  start: (fromId, x, y) => set({ fromId, toX: x, toY: y }),
  move: (x, y) => set({ toX: x, toY: y }),
  setHoverTarget: (id) => {
    if (get().hoverTargetId !== id) set({ hoverTargetId: id })
  },
  end: () => {
    const fromId = get().fromId
    if (fromId !== null) set({ fromId: null, hoverTargetId: null })
    return fromId
  },
}))
