import { useCardStore } from '../../store/cardStore'
import { SOURCE_PANE_MAX_H, SOURCE_PANE_MIN_H } from '../../store/uiStore'
import { NOTES_MAX_H, NOTES_MIN_H, sourcePaneHeightOf } from './useEditorAutoFit'

// 三格卡的格子高度 ↔ 卡片高度(2026-11-01 多米:區塊二、區塊三是分開的,
// 一格變大不擠另一格,卡片跟著長高 / 變矮)。卡高永遠 = 標題 + 第二格 + 第三格。

const MIN_CARD_H = 80

// 原文格開合:卡片往下長 / 往上縮,第二格的高度不變。
// 編輯中 useEditorAutoFit 會在開合後用同一條公式重算,這裡先算好讓預覽與編輯一致;
// 放大編輯沒有 data-card,不用補
export function resizeCardForSourceToggle(head: HTMLElement, collapsing: boolean): void {
  const cardId = head.closest<HTMLElement>('[data-card]')?.dataset.card
  if (!cardId) return
  const s = useCardStore.getState()
  const cur = s.placements.get(cardId)
  const pane = head.closest<HTMLElement>('.cardbox-source')
  if (!cur || !pane) return
  // offsetHeight 是卡片自己的 CSS px(白板縮放是外層 transform),跟 placement 同一個單位
  const bar = head.offsetHeight
  const delta = collapsing ? -(pane.offsetHeight - bar) : sourcePaneHeightOf(cardId) - bar
  if (delta === 0) return
  s.resizePlacement(cardId, cur.width, Math.max(MIN_CARD_H, Math.round(cur.height + delta)))
}

// 拉卡片上下緣時,多出來 / 少掉的高度算給哪一格:
//  - 拉下緣、第三格展開著 → 第三格(原文 / 問題模組)
//  - 拉上緣,或第三格收合著 → 第二格(筆記)
//  - 只拉左右、或不是有第三格的卡 → null(只改寬)
export type PaneResize = { field: 'sourcePaneH' | 'notesPaneH'; h0: number } | null

export function startPaneResize(cardId: string, dir: string): PaneResize {
  if (!dir.includes('n') && !dir.includes('s')) return null
  const card = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(cardId)}"]`)
  const body = card?.querySelector<HTMLElement>('.cardbox-card-editor.is-split, .is-split-preview')
  if (!body || body.classList.contains('is-split-plain')) return null
  const pane = body.querySelector<HTMLElement>('.cardbox-source, .cardbox-qa')
  if (!pane) return null
  const collapsed =
    body.classList.contains('is-source-collapsed') ||
    (pane.tagName === 'DETAILS' && !(pane as HTMLDetailsElement).open)
  // 起點量畫面上的高,不讀 metadata:預覽的卡高沒重算過時,第三格可能被壓得比記的值矮,
  // 從記的值起算會先有一段「拉了沒反應」(2026-11-01 多米:第三區塊拉不上去)
  if (dir.includes('s') && !collapsed) {
    return { field: 'sourcePaneH', h0: pane.offsetHeight || sourcePaneHeightOf(cardId) }
  }
  const notes = body.querySelector<HTMLElement>(':scope > [contenteditable], :scope > .cardbox-split-notes')
  return { field: 'notesPaneH', h0: notes?.offsetHeight ?? NOTES_MIN_H }
}

// 拖的過程就寫進 metadata:CardView 依它更新 --cb-source-h,編輯中的 auto-fit 也拿同一個值算卡高。
// 回傳格子實際變了多少:碰到上下限時卡高要跟著停,不然卡高跟格子各走各的,
// 多出來的高被第二格吃掉(2026-11-01 多米:拉下緣反而是區塊二在長)
export function applyPaneResize(cardId: string, r: NonNullable<PaneResize>, dHeight: number): number {
  const h =
    r.field === 'sourcePaneH'
      ? Math.round(Math.min(SOURCE_PANE_MAX_H, Math.max(SOURCE_PANE_MIN_H, r.h0 + dHeight)))
      : Math.round(Math.min(NOTES_MAX_H, Math.max(NOTES_MIN_H, r.h0 + dHeight)))
  useCardStore.getState().setMetadata(cardId, { [r.field]: h })
  return h - r.h0
}
