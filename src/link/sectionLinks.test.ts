import { beforeEach, describe, expect, it } from 'vitest'
import {
  useLinkStore,
  linksForNode,
  fromKindOf,
  toKindOf,
  type Link,
} from './linkStore'
import { isLinkPairAllowed } from './linkRules'
import { useCardStore } from '../store/cardStore'
import { useSectionStore, type Section } from '../section/sectionStore'
import { useHistoryStore, pushHistory } from '../history/historyStore'

// Section 連線:連結端點可以是卡片或 section。
// 鎖住四件事:
// 1. 端點 kind 省略時視為 'card'(向後相容既有資料 / wikilink)
// 2. section 端點也進 linkIdsByNodeId 反向索引(LinkRenderer 靠它畫線)
// 3. removeLinksForSection 走索引精準清掉該 section 的線
// 4. 刪 section 的複合 history:undo 連線一起回來、redo 再一起清掉

const now = 1

function section(id: string): Section {
  return { id, label: id, x: 0, y: 0, width: 400, height: 300, color: '#7c5cff', createdAt: now }
}

describe('section 連線 — linkStore', () => {
  beforeEach(() => {
    useLinkStore.getState().hydrate([])
    useSectionStore.getState().hydrate([])
    useHistoryStore.getState().clear()
  })

  it('端點 kind 省略 = card(向後相容)', () => {
    const l: Link = { id: 'l1', fromId: 'a', toId: 'b', type: 'manual', createdAt: now }
    expect(fromKindOf(l)).toBe('card')
    expect(toKindOf(l)).toBe('card')
  })

  it('section 端點進反向索引,linksForNode 兩端都查得到', () => {
    // 卡片 a → section s1
    const link: Link = { id: 'l1', fromId: 'a', toId: 's1', toKind: 'section', type: 'manual', createdAt: now }
    useLinkStore.getState().addLink(link)

    const idx = useLinkStore.getState().linkIdsByNodeId
    expect(idx.get('a')?.has('l1')).toBe(true)
    expect(idx.get('s1')?.has('l1')).toBe(true)

    expect(linksForNode('s1').map((l) => l.id)).toEqual(['l1'])
    expect(linksForNode('a').map((l) => l.id)).toEqual(['l1'])
    // section 是 inbound 端 → 卡片 a 不會被算 backlink,section 才是被連入
    expect(useLinkStore.getState().inboundCountByCardId.get('s1')).toBe(1)
  })

  it('removeLinksForSection 只清該 section 的線', () => {
    useLinkStore.getState().hydrate([
      { id: 'l1', fromId: 'a', toId: 's1', toKind: 'section', type: 'manual', createdAt: now },
      { id: 'l2', fromId: 's1', toId: 'b', fromKind: 'section', type: 'manual', createdAt: now },
      { id: 'l3', fromId: 'a', toId: 'b', type: 'manual', createdAt: now },
    ])
    useLinkStore.getState().removeLinksForSection('s1')
    const ids = [...useLinkStore.getState().links.keys()].sort()
    expect(ids).toEqual(['l3']) // 只剩不碰 s1 的那條
  })

  it('刪 section 複合 history:undo 連線一起回來,redo 再一起清掉', () => {
    const s = section('s1')
    useSectionStore.getState().addSection(s)
    useLinkStore.getState().hydrate([
      { id: 'l1', fromId: 'a', toId: 's1', toKind: 'section', type: 'manual', createdAt: now },
      { id: 'l2', fromId: 's1', toId: 'b', fromKind: 'section', type: 'manual', createdAt: now },
    ])

    // 模擬 SectionEditor/SectionContextMenu 的刪除流程
    const affectedLinks = linksForNode('s1')
    expect(affectedLinks).toHaveLength(2)
    useLinkStore.getState().removeLinksForSection('s1')
    useSectionStore.getState().removeSection('s1')
    pushHistory({ kind: 'removeSection', section: s, affectedLinks })

    expect(useSectionStore.getState().sections.has('s1')).toBe(false)
    expect(useLinkStore.getState().links.size).toBe(0)

    useHistoryStore.getState().undo()
    expect(useSectionStore.getState().sections.has('s1')).toBe(true)
    expect(useLinkStore.getState().links.size).toBe(2)

    useHistoryStore.getState().redo()
    expect(useSectionStore.getState().sections.has('s1')).toBe(false)
    expect(useLinkStore.getState().links.size).toBe(0)
  })
})

describe('section 連線 — isLinkPairAllowed(卡片不可連自己所在的 section)', () => {
  beforeEach(() => {
    // s1 = (0,0)-(400,300);inside 卡中心 (100,100) 在框內、outside 卡中心 (1000,100) 在框外
    useSectionStore.getState().hydrate([
      section('s1'),
      { ...section('s2'), x: 1000, y: 0 }, // 不重疊的第二個框
      { ...section('s3'), x: 50, y: 50, width: 200, height: 150 }, // 巢狀在 s1 內
    ])
    useCardStore.getState().hydrate(
      [
        { id: 'inside', md: '', metadata: {}, createdAt: now, updatedAt: now },
        { id: 'outside', md: '', metadata: {}, createdAt: now, updatedAt: now },
      ],
      [
        { cardId: 'inside', x: 50, y: 50, width: 100, height: 100 },
        { cardId: 'outside', x: 950, y: 50, width: 100, height: 100 },
      ],
    )
  })

  it('框內卡 ↔ 該 section 兩個方向都禁止', () => {
    expect(isLinkPairAllowed({ id: 'inside', kind: 'card' }, { id: 's1', kind: 'section' })).toBe(false)
    expect(isLinkPairAllowed({ id: 's1', kind: 'section' }, { id: 'inside', kind: 'card' })).toBe(false)
  })

  it('框外卡 ↔ section 允許', () => {
    expect(isLinkPairAllowed({ id: 'outside', kind: 'card' }, { id: 's1', kind: 'section' })).toBe(true)
    expect(isLinkPairAllowed({ id: 's1', kind: 'section' }, { id: 'outside', kind: 'card' })).toBe(true)
  })

  it('巢狀 section 互含禁止;不重疊的 section 允許;卡↔卡永遠允許', () => {
    expect(isLinkPairAllowed({ id: 's1', kind: 'section' }, { id: 's3', kind: 'section' })).toBe(false)
    expect(isLinkPairAllowed({ id: 's3', kind: 'section' }, { id: 's1', kind: 'section' })).toBe(false)
    expect(isLinkPairAllowed({ id: 's1', kind: 'section' }, { id: 's2', kind: 'section' })).toBe(true)
    // 同 section 內的兩張卡照樣可以連(內部敘事順序正是要用線排的)
    expect(isLinkPairAllowed({ id: 'inside', kind: 'card' }, { id: 'outside', kind: 'card' })).toBe(true)
    // 自己連自己不行
    expect(isLinkPairAllowed({ id: 'inside', kind: 'card' }, { id: 'inside', kind: 'card' })).toBe(false)
  })
})
