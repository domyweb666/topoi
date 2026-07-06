import { create } from 'zustand'
import { useCardStore } from '../store/cardStore'
import type { Card, CardPlacement } from '../store/cardStore'
import { useSectionStore } from '../section/sectionStore'
import type { Section } from '../section/sectionStore'
import { useLinkStore } from '../link/linkStore'
import type { Link } from '../link/linkStore'

// 全域 undo/redo。命令模式 — 每次「使用者層級的動作」推一筆 Action 進 stack,
// Ctrl+Z 反向 apply,Ctrl+Shift+Z 重做。
//
// 設計取捨:
// - md 編輯交給 Slate withHistory,不進這個 stack
// - 拖曳 / resize 只在 pointerup 推一筆,中間 pointermove 不記
// - stack 上限 50 筆,夠用就刪舊
// - 每筆只存「需要的 diff」(不是整個 store snapshot),5000 卡也吃得消

export type HistoryAction =
  | { kind: 'movePlacements'; cards: { id: string; fromX: number; fromY: number; toX: number; toY: number }[] }
  | { kind: 'resizeCard'; id: string; before: { x: number; y: number; width: number; height: number }; after: { x: number; y: number; width: number; height: number } }
  | { kind: 'addCard'; card: Card; placement: CardPlacement }
  | { kind: 'removeCard'; card: Card; placement: CardPlacement; affectedLinks: Link[] }
  | { kind: 'shiftSection'; id: string; dx: number; dy: number; cardIds: string[] }
  | { kind: 'resizeSection'; id: string; before: { x: number; y: number; width: number; height: number }; after: { x: number; y: number; width: number; height: number } }
  | { kind: 'addSection'; section: Section }
  | { kind: 'removeSection'; section: Section }
  | { kind: 'addLink'; link: Link }
  | { kind: 'removeLink'; link: Link }
  | { kind: 'setCollapsed'; id: string; from: boolean; to: boolean }
  // 框選拖出生卡(剪下版):一次動作同時改來源 md + 建新卡 + 連線,
  // 一個 Ctrl+Z 就整組復原(來源文字回來、新卡消失、連線消失)
  | {
      kind: 'dragOutCut'
      sourceId: string
      beforeMd: string
      afterMd: string
      card: Card
      placement: CardPlacement
      link: Link
    }

const STACK_LIMIT = 50

type HistoryState = {
  past: HistoryAction[]
  future: HistoryAction[]
  push: (a: HistoryAction) => void
  undo: () => void
  redo: () => void
  clear: () => void
  canUndo: () => boolean
  canRedo: () => boolean
}

export const useHistoryStore = create<HistoryState>((set, get) => ({
  past: [],
  future: [],

  push: (a) =>
    set((s) => {
      const past = [...s.past, a]
      if (past.length > STACK_LIMIT) past.shift()
      // 任何新動作都清掉 future(無法再 redo)
      return { past, future: [] }
    }),

  undo: () => {
    const { past } = get()
    if (past.length === 0) return
    const a = past[past.length - 1]
    applyInverse(a)
    set((s) => ({ past: s.past.slice(0, -1), future: [...s.future, a] }))
  },

  redo: () => {
    const { future } = get()
    if (future.length === 0) return
    const a = future[future.length - 1]
    applyForward(a)
    set((s) => ({ past: [...s.past, a], future: s.future.slice(0, -1) }))
  },

  clear: () => set({ past: [], future: [] }),
  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
}))

// 反向 apply(undo)
function applyInverse(a: HistoryAction): void {
  switch (a.kind) {
    case 'movePlacements': {
      const cs = useCardStore.getState()
      // 把每張卡個別 set 回原位(用 movePlacement 的絕對座標)
      for (const c of a.cards) cs.movePlacement(c.id, c.fromX, c.fromY)
      return
    }
    case 'resizeCard':
      useCardStore.getState().setPlacementBox(a.id, a.before.x, a.before.y, a.before.width, a.before.height)
      return
    case 'addCard':
      useCardStore.getState().removeCard(a.card.id)
      useLinkStore.getState().removeLinksForCard(a.card.id)
      return
    case 'removeCard': {
      useCardStore.getState().addCard(a.card, a.placement)
      // 還原 link
      const ls = useLinkStore.getState()
      for (const l of a.affectedLinks) ls.addLink(l)
      return
    }
    case 'shiftSection':
      useSectionStore.getState().shiftSection(a.id, -a.dx, -a.dy)
      if (a.cardIds.length > 0) useCardStore.getState().batchMove(a.cardIds, -a.dx, -a.dy)
      return
    case 'resizeSection':
      useSectionStore.getState().resizeSection(a.id, a.before.x, a.before.y, a.before.width, a.before.height)
      return
    case 'addSection':
      useSectionStore.getState().removeSection(a.section.id)
      return
    case 'removeSection':
      useSectionStore.getState().addSection(a.section)
      return
    case 'addLink':
      useLinkStore.getState().removeLink(a.link.id)
      return
    case 'removeLink':
      useLinkStore.getState().addLink(a.link)
      return
    case 'setCollapsed':
      useCardStore.getState().setCollapsed(a.id, a.from)
      return
    case 'dragOutCut':
      // 還原:來源 md 回到剪下前、移除新卡與其連線
      useCardStore.getState().updateMd(a.sourceId, a.beforeMd)
      useLinkStore.getState().removeLinksForCard(a.card.id)
      useCardStore.getState().removeCard(a.card.id)
      return
  }
}

// 正向 apply(redo)
function applyForward(a: HistoryAction): void {
  switch (a.kind) {
    case 'movePlacements': {
      const cs = useCardStore.getState()
      for (const c of a.cards) cs.movePlacement(c.id, c.toX, c.toY)
      return
    }
    case 'resizeCard':
      useCardStore.getState().setPlacementBox(a.id, a.after.x, a.after.y, a.after.width, a.after.height)
      return
    case 'addCard':
      useCardStore.getState().addCard(a.card, a.placement)
      return
    case 'removeCard': {
      useCardStore.getState().removeCard(a.card.id)
      useLinkStore.getState().removeLinksForCard(a.card.id)
      return
    }
    case 'shiftSection':
      useSectionStore.getState().shiftSection(a.id, a.dx, a.dy)
      if (a.cardIds.length > 0) useCardStore.getState().batchMove(a.cardIds, a.dx, a.dy)
      return
    case 'resizeSection':
      useSectionStore.getState().resizeSection(a.id, a.after.x, a.after.y, a.after.width, a.after.height)
      return
    case 'addSection':
      useSectionStore.getState().addSection(a.section)
      return
    case 'removeSection':
      useSectionStore.getState().removeSection(a.section.id)
      useCardStore.getState() // no-op,sections 移除不連帶刪卡
      return
    case 'addLink':
      useLinkStore.getState().addLink(a.link)
      return
    case 'removeLink':
      useLinkStore.getState().removeLink(a.link.id)
      return
    case 'setCollapsed':
      useCardStore.getState().setCollapsed(a.id, a.to)
      return
    case 'dragOutCut':
      // 重做:來源 md 設回剪下後、重建新卡與連線
      useCardStore.getState().updateMd(a.sourceId, a.afterMd)
      useCardStore.getState().addCard(a.card, a.placement)
      useLinkStore.getState().addLink(a.link)
      return
  }
}

// 對外 helpers,呼叫端少打字
export function pushHistory(a: HistoryAction): void {
  useHistoryStore.getState().push(a)
}
