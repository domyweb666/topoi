import { useCardStore } from '../../store/cardStore'
import { SOURCE_PANE_MAX_H, SOURCE_PANE_MIN_H } from '../../store/uiStore'
import { sourcePaneHeightOf } from './useEditorAutoFit'

// 原文格開合時,卡片往下長 / 往上縮,筆記格的高度不變(2026-11-01 多米):
// 展開是第三格從卡片底往下長出來,不是往上擠掉筆記;收合是卡片底往上縮,不留一塊空白。
//
// 只管「手動拉過高度」的卡(metadata.manualHeight):自動貼合高度的卡,useEditorAutoFit
// 會在開合後重算整張卡的高度,不用這裡補。放大編輯沒有 data-card,也不用補。

const MIN_CARD_H = 80

export function resizeCardForSourceToggle(head: HTMLElement, collapsing: boolean): void {
  const cardId = head.closest<HTMLElement>('[data-card]')?.dataset.card
  if (!cardId) return
  const s = useCardStore.getState()
  if (s.cards.get(cardId)?.metadata.manualHeight !== true) return
  const cur = s.placements.get(cardId)
  const pane = head.closest<HTMLElement>('.cardbox-source')
  if (!cur || !pane) return
  // offsetHeight 是卡片自己的 CSS px(白板縮放是外層 transform),跟 placement 同一個單位
  const bar = head.offsetHeight
  const delta = collapsing ? -(pane.offsetHeight - bar) : sourcePaneHeightOf(cardId) - bar
  if (delta === 0) return
  s.resizePlacement(cardId, cur.width, Math.max(MIN_CARD_H, Math.round(cur.height + delta)))
}

// 從卡片上下緣拉高度後,把第三格(原文或問題模組)實際長成的高度記回 metadata.sourcePaneH。
// 拉下緣 = 第三格往下長(筆記格照內容高,多出來的都給第三格);不記回去的話,
// 下次收合再展開會用舊的值,第三格又縮回去
export function syncSourcePaneHeight(cardId: string): void {
  const card = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(cardId)}"]`)
  const pane = card?.querySelector<HTMLElement>(
    '.cardbox-source:not(.is-collapsed):not(details:not([open])), .cardbox-qa',
  )
  if (!pane) return
  const h = Math.round(Math.min(SOURCE_PANE_MAX_H, Math.max(SOURCE_PANE_MIN_H, pane.offsetHeight)))
  if (h !== sourcePaneHeightOf(cardId)) useCardStore.getState().setMetadata(cardId, { sourcePaneH: h })
}
