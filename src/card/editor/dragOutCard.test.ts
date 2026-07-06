import { beforeEach, describe, expect, it } from 'vitest'
import { useCardStore } from '../../store/cardStore'
import { useLinkStore } from '../../link/linkStore'
import { useEditingStore } from '../../store/editingStore'
import { useHistoryStore } from '../../history/historyStore'
import { spawnCardFromText } from './dragOutCard'

// Task 4/5:框選文字拖出 → 剪下成新卡 + 自動連線 的資料層契約。
// 拖曳互動(ghost / screenToWorld / 命中判定 / 從編輯器刪選取)是 DOM 行為,靠人工 / e2e 驗;
// 這裡鎖住「建卡 + 連回來源 + 回傳可推 history 的資料」,以及 dragOutCut 的 undo/redo。

function seedSource(): string {
  const now = Date.now()
  const id = 'src-card'
  useCardStore.getState().hydrate(
    [{ id, md: '# 標題\n第一段\n第二段', metadata: {}, createdAt: now, updatedAt: now }],
    [{ cardId: id, x: 0, y: 0, width: 480, height: 320 }],
  )
  useLinkStore.getState().hydrate([])
  useEditingStore.getState().setEditing(id)
  return id
}

describe('spawnCardFromText', () => {
  beforeEach(() => {
    useCardStore.getState().hydrate([], [])
    useLinkStore.getState().hydrate([])
    useEditingStore.getState().setEditing(null)
    useHistoryStore.getState().clear()
  })

  it('建立新卡、放入文字、連回來源卡,回傳 card/placement/link', () => {
    const srcId = seedSource()
    const md = '第二段'

    const { card, placement, link } = spawnCardFromText({
      md,
      sourceCardId: srcId,
      x: 900,
      y: 120,
      width: 480,
      height: 220,
    })

    // store 裡有新卡、內容 = 被拖出的文字
    expect(useCardStore.getState().cards.get(card.id)?.md).toBe(md)
    expect(useCardStore.getState().placements.get(card.id)).toMatchObject({
      x: 900,
      y: 120,
      width: 480,
      height: 220,
    })
    expect(placement.cardId).toBe(card.id)

    // 一條 from=來源 → to=新卡 的 manual 連線
    const links = Array.from(useLinkStore.getState().links.values())
    expect(links).toHaveLength(1)
    expect(link).toMatchObject({ fromId: srcId, toId: card.id, type: 'manual' })

    // 不再偷走編輯焦點(呼叫端負責 setEditing(null))
    expect(useEditingStore.getState().editingCardId).toBe(srcId)
  })

  it('dragOutCut:一次 Ctrl+Z 還原來源文字 + 移除新卡 + 移除連線', () => {
    const srcId = seedSource()
    const beforeMd = useCardStore.getState().cards.get(srcId)!.md
    const afterMd = '# 標題\n第一段' // 假設「第二段」被剪走

    const { card, placement, link } = spawnCardFromText({
      md: '第二段',
      sourceCardId: srcId,
      x: 900,
      y: 120,
      width: 480,
      height: 220,
    })
    useCardStore.getState().updateMd(srcId, afterMd)
    useHistoryStore.getState().push({
      kind: 'dragOutCut',
      sourceId: srcId,
      beforeMd,
      afterMd,
      card,
      placement,
      link,
    })

    // undo:來源回到原文、新卡與連線消失
    useHistoryStore.getState().undo()
    expect(useCardStore.getState().cards.get(srcId)?.md).toBe(beforeMd)
    expect(useCardStore.getState().cards.has(card.id)).toBe(false)
    expect(useLinkStore.getState().links.size).toBe(0)

    // redo:剪下後狀態回來
    useHistoryStore.getState().redo()
    expect(useCardStore.getState().cards.get(srcId)?.md).toBe(afterMd)
    expect(useCardStore.getState().cards.has(card.id)).toBe(true)
    expect(useLinkStore.getState().links.size).toBe(1)
  })
})
