import { create } from 'zustand'
import type { LinkEndKind } from './linkStore'

// 「正在拖線中」的暫態。沒有持久化,只給 UX 用
// fromId 為 null = 沒在拖線
// fromKind:起點是卡片還是 section(建 link 時寫回 Link.fromKind)
// hoverTargetId:游標目前落在(或貼近)哪個節點 — 給 CardView / SectionFrame 畫
//   「放開就連到我」高亮,也是 pointerup 建線的依據(比 elementFromPoint 寬鬆,
//    貼近邊也算命中)
// hoverTargetKind:命中的是卡片還是 section(建 link 時寫回 Link.toKind)
type LinkDraftState = {
  fromId: string | null
  fromKind: LinkEndKind
  toX: number
  toY: number
  hoverTargetId: string | null
  hoverTargetKind: LinkEndKind
  // 有設的話,放開在卡片上時不建一般連線,改交給它處理(問題集的「拉線作答」)
  onDrop: ((targetId: string) => void) | null
  start: (fromId: string, fromKind: LinkEndKind, x: number, y: number) => void
  setOnDrop: (fn: ((targetId: string) => void) | null) => void
  move: (x: number, y: number) => void
  setHoverTarget: (id: string | null, kind: LinkEndKind) => void
  // 結束拖線。回傳當下的 fromId + fromKind(供 InfiniteCanvas 決定要不要建 link)
  end: () => { id: string; kind: LinkEndKind; onDrop: ((targetId: string) => void) | null } | null
}

export const useLinkDraft = create<LinkDraftState>((set, get) => ({
  fromId: null,
  fromKind: 'card',
  toX: 0,
  toY: 0,
  hoverTargetId: null,
  hoverTargetKind: 'card',
  onDrop: null,
  start: (fromId, fromKind, x, y) => set({ fromId, fromKind, toX: x, toY: y, onDrop: null }),
  setOnDrop: (fn) => set({ onDrop: fn }),
  move: (x, y) => set({ toX: x, toY: y }),
  setHoverTarget: (id, kind) => {
    const s = get()
    if (s.hoverTargetId !== id || s.hoverTargetKind !== kind) {
      set({ hoverTargetId: id, hoverTargetKind: kind })
    }
  },
  end: () => {
    const { fromId, fromKind, onDrop } = get()
    if (fromId !== null) set({ fromId: null, hoverTargetId: null, onDrop: null })
    return fromId !== null ? { id: fromId, kind: fromKind, onDrop } : null
  },
}))
