import { beforeEach, describe, expect, it } from 'vitest'
import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import { useEditingStore } from '../store/editingStore'
import { useHistoryStore, applyMetadataBatch } from '../history/historyStore'
import { deleteCards } from './deleteCards'

// H4/M18:批次刪卡收成單一 helper + 複合 removeCards history。
// 鎖住三件事:一筆 history(不再逐張推爆 STACK_LIMIT)、
// undo 一次整批復原(卡 + placement + link 不重複)、editing 守衛。
// 另鎖 M6 的 setMetadataBatch:批次 metadata 變更可整批 undo/redo。

function seed(): void {
  const now = Date.now()
  useCardStore.getState().hydrate(
    ['a', 'b', 'c'].map((id) => ({ id, md: `卡 ${id}`, metadata: {}, createdAt: now, updatedAt: now })),
    ['a', 'b', 'c'].map((id, i) => ({ cardId: id, x: i * 500, y: 0, width: 480, height: 320 })),
  )
  useLinkStore.getState().hydrate([
    { id: 'l-ab', fromId: 'a', toId: 'b', type: 'manual', createdAt: now },
    { id: 'l-bc', fromId: 'b', toId: 'c', type: 'manual', createdAt: now },
    { id: 'l-ac', fromId: 'a', toId: 'c', type: 'manual', createdAt: now },
  ])
}

describe('deleteCards', () => {
  beforeEach(() => {
    seed()
    useEditingStore.getState().setEditing(null)
    useHistoryStore.getState().clear()
  })

  it('批次刪卡:一筆複合 history、連結級聯刪除、editing 守衛', () => {
    useEditingStore.getState().setEditing('a')

    deleteCards(['a', 'b'])

    const cards = useCardStore.getState()
    expect(cards.cards.has('a')).toBe(false)
    expect(cards.cards.has('b')).toBe(false)
    expect(cards.cards.has('c')).toBe(true)
    expect(cards.placements.has('a')).toBe(false)
    // 三條 link 都碰到 a 或 b,全數級聯刪除
    expect(useLinkStore.getState().links.size).toBe(0)
    // 正在編輯的卡被刪 → editing 清空,不留 stale id
    expect(useEditingStore.getState().editingCardId).toBe(null)
    // 刪 N 張只推一筆(逐張推會撞 STACK_LIMIT=50)
    expect(useHistoryStore.getState().past).toHaveLength(1)
  })

  it('undo 一次整批復原(卡 + placement + link 不重複),redo 再整批刪除', () => {
    deleteCards(['a', 'b'])

    useHistoryStore.getState().undo()
    const cs = useCardStore.getState()
    expect(cs.cards.has('a')).toBe(true)
    expect(cs.cards.has('b')).toBe(true)
    expect(cs.placements.get('b')).toMatchObject({ x: 500, y: 0, width: 480, height: 320 })
    // l-ab 兩端都被刪過,只能加回一次;三條全回來
    expect(useLinkStore.getState().links.size).toBe(3)

    useHistoryStore.getState().redo()
    expect(useCardStore.getState().cards.has('a')).toBe(false)
    expect(useCardStore.getState().cards.has('b')).toBe(false)
    expect(useCardStore.getState().cards.has('c')).toBe(true)
    expect(useLinkStore.getState().links.size).toBe(0)
  })

  it('不存在的 id 安靜跳過,全部不存在時不推 history', () => {
    deleteCards(['nope-1', 'nope-2'])
    expect(useCardStore.getState().cards.size).toBe(3)
    expect(useHistoryStore.getState().past).toHaveLength(0)
  })
})

describe('applyMetadataBatch(setMetadataBatch undo/redo)', () => {
  beforeEach(() => {
    seed()
    useHistoryStore.getState().clear()
  })

  it('批次染色一筆 history,undo 還原 before(原本沒有的 key 回到 undefined)', () => {
    applyMetadataBatch([
      { id: 'a', before: { color: undefined }, after: { color: '#fde' } },
      { id: 'b', before: { color: undefined }, after: { color: '#fde' } },
    ])
    expect(useCardStore.getState().cards.get('a')?.metadata.color).toBe('#fde')
    expect(useHistoryStore.getState().past).toHaveLength(1)

    useHistoryStore.getState().undo()
    expect(useCardStore.getState().cards.get('a')?.metadata.color).toBeUndefined()
    expect(useCardStore.getState().cards.get('b')?.metadata.color).toBeUndefined()

    useHistoryStore.getState().redo()
    expect(useCardStore.getState().cards.get('b')?.metadata.color).toBe('#fde')
  })

  it('空 entries 不推 history(全選卡都已有同 tag 之類的 no-op)', () => {
    applyMetadataBatch([])
    expect(useHistoryStore.getState().past).toHaveLength(0)
  })
})

// 2026-10-31 刪除一致化:確認框拿掉,靠 toast 的「復原」回得去。
// 鎖兩件事:沒 placement 的卡(卡片庫)也進 history;undoSpecific 只撤「那一筆」。
describe('deleteCards(刪除一致化)', () => {
  beforeEach(() => {
    seed()
    useEditingStore.getState().setEditing(null)
    useHistoryStore.getState().clear()
  })

  it('沒放上白板的卡刪了也能復原(回到庫裡,沒有 placement)', () => {
    const now = Date.now()
    useCardStore.getState().addCardOnly({ id: 'lib', md: '庫卡', metadata: {}, createdAt: now, updatedAt: now })

    deleteCards(['lib'])
    expect(useCardStore.getState().cards.has('lib')).toBe(false)
    expect(useHistoryStore.getState().past).toHaveLength(1)

    useHistoryStore.getState().undo()
    expect(useCardStore.getState().cards.get('lib')?.md).toBe('庫卡')
    expect(useCardStore.getState().placements.has('lib')).toBe(false)
  })

  it('undoSpecific 只撤指定那筆:中間做了別的事也不會撤錯', () => {
    deleteCards(['a'])
    const removeA = useHistoryStore.getState().past[0]
    deleteCards(['b'])
    expect(useHistoryStore.getState().past).toHaveLength(2)

    expect(useHistoryStore.getState().undoSpecific(removeA)).toBe(true)
    expect(useCardStore.getState().cards.has('a')).toBe(true)
    expect(useCardStore.getState().cards.has('b')).toBe(false)
    expect(useHistoryStore.getState().past).toHaveLength(1)
    // 同一筆再按一次「復原」是 no-op
    expect(useHistoryStore.getState().undoSpecific(removeA)).toBe(false)
  })
})
