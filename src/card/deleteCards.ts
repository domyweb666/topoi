import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkStore, type Link } from '../link/linkStore'
import { pushHistory, useHistoryStore, type HistoryAction } from '../history/historyStore'
import { appToast } from '../app/dialogStore'

// 刪卡的唯一入口(H4 + M18)。之前 Del 鍵 / 多選工具列 / 右鍵選單各複製一份
// 「收集 affectedLinks → 逐張 removeLinksForCard → 逐張 removeCard → 逐張 push history」,
// 三份行為不一致(只有一份清 editing 狀態)且逐張推 history 會撞 STACK_LIMIT=50 —
// 框選 200 張刪除,undo stack 只剩最後 50 張。這裡收成:
// - affectedLinks 走 linkIdsByNodeId 索引:O(命中 link 數),不 O(N×L) 全掃
// - 卡片與 link 各一次批次 set(一次 Map 拷貝、一次索引重建、一次通知)
// - history 只推一筆複合 removeCards,Ctrl+Z 一次整批復原
// 2026-10-31 刪除一致化(Windows UIUX 審查第 5 條):五個入口原本各自決定要不要跳
// 確認框、庫裡的卡刪了還回不來。現在一律「直接刪 + toast 裡一顆復原」,toast 也在
// 這裡發,呼叫端只剩 selection 清理。沒 placement 的卡一樣進 history。
export function deleteCards(ids: readonly string[]): void {
  if (ids.length === 0) return
  const cardStore = useCardStore.getState()
  const linkStore = useLinkStore.getState()

  const entries: { card: Card; placement?: CardPlacement }[] = []
  const affectedLinks: Link[] = []
  const seenLinkIds = new Set<string>() // 一條 link 兩端都被刪時只收一次
  const doomed: string[] = []

  for (const id of ids) {
    const card = cardStore.cards.get(id)
    if (!card) continue
    doomed.push(id)
    // 正在編輯的卡被刪 → 先退出編輯,不讓 editingStore 留著已刪卡的 stale id
    if (useEditingStore.getState().editingCardId === id) {
      useEditingStore.getState().setEditing(null)
    }
    entries.push({ card, placement: cardStore.placements.get(id) })
    const linkIds = linkStore.linkIdsByNodeId.get(id)
    if (linkIds) {
      for (const linkId of linkIds) {
        if (seenLinkIds.has(linkId)) continue
        seenLinkIds.add(linkId)
        const link = linkStore.links.get(linkId)
        if (link) affectedLinks.push(link)
      }
    }
  }
  if (doomed.length === 0) return

  linkStore.removeLinksForCards(doomed)
  cardStore.removeCards(doomed)
  const action: HistoryAction = { kind: 'removeCards', entries, affectedLinks }
  pushHistory(action)
  appToast(`已刪除 ${doomed.length} 張卡片`, 'info', {
    action: { label: '復原', onClick: () => void useHistoryStore.getState().undoSpecific(action) },
  })
}
