import { beforeEach, describe, expect, it } from 'vitest'
import {
  useLinkStore,
  linksForNode,
  fromKindOf,
  toKindOf,
  type Link,
} from './linkStore'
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
