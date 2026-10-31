import { create } from 'zustand'
import { useCardStore } from '../store/cardStore'
import type { Card, CardMetadata, CardPlacement } from '../store/cardStore'
import { useSectionStore } from '../section/sectionStore'
import type { Section } from '../section/sectionStore'
import { useLinkStore } from '../link/linkStore'
import type { Link } from '../link/linkStore'
import { useEditingStore } from '../store/editingStore'
import { extractWikilinkTargets } from '../card/markdown'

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
  // beforeManualHeight/afterManualHeight:resize 把手改了高度時連 metadata.manualHeight
  // 一起記,undo 才能真的回到「自動貼合」狀態(M5)。沒動到就不帶。
  | { kind: 'resizeCard'; id: string; before: { x: number; y: number; width: number; height: number }; after: { x: number; y: number; width: number; height: number }; beforeManualHeight?: boolean; afterManualHeight?: boolean }
  | { kind: 'addCard'; card: Card; placement: CardPlacement }
  // 批次刪卡的複合動作(H4):N 張卡 + 受影響 link 收成一筆,Ctrl+Z 一次整批復原,
  // 也不會 N 筆灌爆 STACK_LIMIT。單卡刪除同樣走這個(entries 一筆)。
  // placement 可缺:卡片庫裡沒放上白板的卡也要能復原(2026-10-31 刪除一致化)
  | { kind: 'removeCards'; entries: { card: Card; placement?: CardPlacement }[]; affectedLinks: Link[] }
  // 批次 metadata 變更(M6):批次染色 / 批次加 tag / tag 改名 / tag 刪除。
  // before 用 merge 語意還原:key 原本不存在就寫回 undefined,讀取端都容忍
  | { kind: 'setMetadataBatch'; entries: { id: string; before: Partial<CardMetadata>; after: Partial<CardMetadata> }[] }
  | { kind: 'shiftSection'; id: string; dx: number; dy: number; cardIds: string[] }
  | { kind: 'resizeSection'; id: string; before: { x: number; y: number; width: number; height: number }; after: { x: number; y: number; width: number; height: number } }
  | { kind: 'addSection'; section: Section }
  // 刪 section 連帶清掉它的連線;affectedLinks 一起收,undo 才能整組恢復
  | { kind: 'removeSection'; section: Section; affectedLinks: Link[] }
  | { kind: 'addLink'; link: Link }
  | { kind: 'removeLink'; link: Link }
  // 連線反轉方向(2026-11-01 D6):同一個 id,from / to 對調,一筆 Ctrl+Z 轉回來
  | { kind: 'reverseLink'; before: Link; after: Link }
  | { kind: 'setCollapsed'; id: string; from: boolean; to: boolean }
  // AI 生成卡(M4):建卡 + 對源卡的連線收成一筆,Ctrl+Z 一次撤掉整組
  // (摘要卡 / 對話存卡都走 spawnAiCard,以前完全不進 history)
  | { kind: 'spawnAiCard'; card: Card; placement: CardPlacement; links: Link[] }
  // 複製卡片(2026-11-01 Ctrl+D):N 張複本收成一筆;反向就是 removeCards 那套,連線一起清
  | { kind: 'addCards'; entries: { card: Card; placement: CardPlacement }[] }
  // 整張卡的 md 被程式改寫(AI 分析連結把 @ 引用寫進筆記):undo 回到改寫前
  | { kind: 'setMd'; id: string; beforeMd: string; afterMd: string }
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
  // 復原「這一筆」而不是最上面那筆:給 toast 的「復原」鈕用。使用者按下去之前可能
  // 又做了別的事,直接 undo() 會撤錯東西。還在 past 裡才復原;已經被 Ctrl+Z 撤掉就不重做
  undoSpecific: (a: HistoryAction) => boolean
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
  undoSpecific: (a) => {
    const { past } = get()
    const idx = past.lastIndexOf(a)
    if (idx === -1) return false
    if (idx === past.length - 1) {
      get().undo()
      return true
    }
    applyInverse(a)
    set((s) => ({ past: s.past.filter((x) => x !== a) }))
    return true
  },
  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
}))

// 反向 apply(undo)
function applyInverse(a: HistoryAction): void {
  switch (a.kind) {
    case 'movePlacements':
      // 整批一次 set 回原位(M3:不逐張 movePlacement 造成 N 次 Map 拷貝)
      useCardStore.getState().moveManyTo(a.cards.map((c) => ({ id: c.id, x: c.fromX, y: c.fromY })))
      return
    case 'resizeCard':
      useCardStore.getState().setPlacementBox(a.id, a.before.x, a.before.y, a.before.width, a.before.height)
      if (a.beforeManualHeight !== undefined) {
        useCardStore.getState().setMetadata(a.id, { manualHeight: a.beforeManualHeight })
      }
      return
    case 'addCard':
      useCardStore.getState().removeCard(a.card.id)
      useLinkStore.getState().removeLinksForCard(a.card.id)
      return
    case 'removeCards': {
      const withPlacement: { card: Card; placement: CardPlacement }[] = []
      for (const e of a.entries) {
        if (e.placement) withPlacement.push({ card: e.card, placement: e.placement })
        else useCardStore.getState().addCardOnly(e.card)
      }
      if (withPlacement.length > 0) useCardStore.getState().addCardsWithPlacements(withPlacement)
      useLinkStore.getState().addLinks(a.affectedLinks)
      return
    }
    case 'setMetadataBatch':
      useCardStore.getState().setMetadataMany(a.entries.map((e) => ({ id: e.id, partial: e.before })))
      return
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
      useLinkStore.getState().addLinks(a.affectedLinks)
      return
    case 'addLink':
      useLinkStore.getState().removeLink(a.link.id)
      return
    case 'removeLink':
      useLinkStore.getState().addLink(a.link)
      return
    case 'reverseLink':
      useLinkStore.getState().removeLink(a.after.id)
      useLinkStore.getState().addLink(a.before)
      return
    case 'setCollapsed':
      useCardStore.getState().setCollapsed(a.id, a.from)
      return
    case 'spawnAiCard':
      // 正在編輯這張 AI 卡就先退出,不讓 editingStore 留 stale id(對齊 deleteCards)
      if (useEditingStore.getState().editingCardId === a.card.id) {
        useEditingStore.getState().setEditing(null)
      }
      useLinkStore.getState().removeLinksForCard(a.card.id)
      useCardStore.getState().removeCard(a.card.id)
      return
    case 'addCards': {
      const ids = a.entries.map((e) => e.card.id)
      const editingId = useEditingStore.getState().editingCardId
      if (editingId !== null && ids.includes(editingId)) useEditingStore.getState().setEditing(null)
      useLinkStore.getState().removeLinksForCards(ids)
      useCardStore.getState().removeCards(ids)
      return
    }
    case 'setMd':
      setMdAndSyncLinks(a.id, a.beforeMd)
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
    case 'movePlacements':
      useCardStore.getState().moveManyTo(a.cards.map((c) => ({ id: c.id, x: c.toX, y: c.toY })))
      return
    case 'resizeCard':
      useCardStore.getState().setPlacementBox(a.id, a.after.x, a.after.y, a.after.width, a.after.height)
      if (a.afterManualHeight !== undefined) {
        useCardStore.getState().setMetadata(a.id, { manualHeight: a.afterManualHeight })
      }
      return
    case 'addCard':
      useCardStore.getState().addCard(a.card, a.placement)
      return
    case 'removeCards': {
      const ids = a.entries.map((e) => e.card.id)
      useLinkStore.getState().removeLinksForCards(ids)
      useCardStore.getState().removeCards(ids)
      return
    }
    case 'setMetadataBatch':
      useCardStore.getState().setMetadataMany(a.entries.map((e) => ({ id: e.id, partial: e.after })))
      return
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
      useLinkStore.getState().removeLinksForSection(a.section.id)
      useSectionStore.getState().removeSection(a.section.id)
      return
    case 'addLink':
      useLinkStore.getState().addLink(a.link)
      return
    case 'removeLink':
      useLinkStore.getState().removeLink(a.link.id)
      return
    case 'reverseLink':
      useLinkStore.getState().removeLink(a.before.id)
      useLinkStore.getState().addLink(a.after)
      return
    case 'setCollapsed':
      useCardStore.getState().setCollapsed(a.id, a.to)
      return
    case 'spawnAiCard':
      useCardStore.getState().addCard(a.card, a.placement)
      useLinkStore.getState().addLinks(a.links)
      return
    case 'addCards':
      useCardStore.getState().addCardsWithPlacements(a.entries)
      for (const e of a.entries) syncWikilinks(e.card.id, e.card.md)
      return
    case 'setMd':
      setMdAndSyncLinks(a.id, a.afterMd)
      return
    case 'dragOutCut':
      // 重做:來源 md 設回剪下後、重建新卡與連線
      useCardStore.getState().updateMd(a.sourceId, a.afterMd)
      useCardStore.getState().addCard(a.card, a.placement)
      useLinkStore.getState().addLink(a.link)
      return
  }
}

// 把一張卡內文裡的 [[id]] 同步進 linkStore(複製卡片、redo 建卡也用)
export function syncWikilinks(cardId: string, md: string): void {
  const cards = useCardStore.getState().cards
  const targets = extractWikilinkTargets(md).filter((t) => t !== cardId && cards.has(t))
  useLinkStore.getState().replaceWikilinks(cardId, targets)
}

// setMd 的兩個方向都要把 [[id]] 同步進 linkStore,不然 undo 完連線還掛在那
function setMdAndSyncLinks(cardId: string, md: string): void {
  useCardStore.getState().updateMd(cardId, md)
  syncWikilinks(cardId, md)
}

// 對外 helpers,呼叫端少打字
export function pushHistory(a: HistoryAction): void {
  useHistoryStore.getState().push(a)
}

export type MetadataBatchEntry = {
  id: string
  before: Partial<CardMetadata>
  after: Partial<CardMetadata>
}

// 「套用批次 metadata 變更 + 推一筆複合 history」的共用入口(M3+M6):
// 批次染色 / 批次加 tag / tag 改名 / tag 刪除都走這裡,
// 一次 Map 拷貝一次通知,Ctrl+Z 一次整批還原
export function applyMetadataBatch(entries: MetadataBatchEntry[]): void {
  if (entries.length === 0) return
  useCardStore.getState().setMetadataMany(entries.map((e) => ({ id: e.id, partial: e.after })))
  pushHistory({ kind: 'setMetadataBatch', entries })
}
