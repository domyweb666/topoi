import { describe, it, expect, beforeEach } from 'vitest'
import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { useLinkStore, type Link } from '../link/linkStore'
import { orderCardIdsByLinks, buildCombined } from './combinedExport'

function card(id: string, md: string): Card {
  return { id, md, metadata: {}, createdAt: 0, updatedAt: 0 }
}
function place(id: string, x: number, y: number): CardPlacement {
  return { cardId: id, x, y, width: 200, height: 120 }
}
function link(fromId: string, toId: string): Link {
  return { id: `${fromId}-${toId}`, fromId, toId, type: 'manual', createdAt: 0 }
}

function setup(cards: Card[], placements: CardPlacement[], links: Link[]): void {
  useCardStore.getState().hydrate(cards, placements)
  useLinkStore.getState().hydrate(links)
}

describe('orderCardIdsByLinks', () => {
  beforeEach(() => {
    setup([], [], [])
  })

  it('鏈狀 A→B→C→D 照連結順序展開,不受選取順序影響', () => {
    setup(
      [card('A', 'A'), card('B', 'B'), card('C', 'C'), card('D', 'D')],
      [place('A', 0, 0), place('B', 0, 200), place('C', 0, 400), place('D', 0, 600)],
      [link('A', 'B'), link('B', 'C'), link('C', 'D')],
    )
    // 故意打亂選取順序
    expect(orderCardIdsByLinks(['C', 'A', 'D', 'B'])).toEqual(['A', 'B', 'C', 'D'])
  })

  it('分支:A→B, A→C(B 在上),先 A 再依畫布位置 B、C', () => {
    setup(
      [card('A', 'A'), card('B', 'B'), card('C', 'C')],
      [place('A', 0, 0), place('B', 0, 100), place('C', 0, 300)],
      [link('A', 'B'), link('A', 'C')],
    )
    expect(orderCardIdsByLinks(['C', 'B', 'A'])).toEqual(['A', 'B', 'C'])
  })

  it('孤立卡(無連結)按畫布位置 y→x 排在連結鏈後面', () => {
    setup(
      [card('A', 'A'), card('B', 'B'), card('X', 'X'), card('Y', 'Y')],
      [place('A', 0, 0), place('B', 0, 200), place('X', 0, 50), place('Y', 0, 30)],
      [link('A', 'B')],
    )
    // A→B 是鏈;X、Y 孤立 → 鏈在前,孤立卡按 y(Y=30 < X=50)補後面
    expect(orderCardIdsByLinks(['X', 'A', 'Y', 'B'])).toEqual(['A', 'B', 'Y', 'X'])
  })

  it('選取集合外的連結不影響排序(只看兩端都在選取內的邊)', () => {
    setup(
      [card('A', 'A'), card('B', 'B'), card('Z', 'Z')],
      [place('A', 0, 100), place('B', 0, 0), place('Z', 0, 0)],
      [link('Z', 'A'), link('A', 'B')], // Z→A 的 Z 沒被選 → A 仍算起點
    )
    // 只選 A、B:A→B 有效,A 是起點
    expect(orderCardIdsByLinks(['B', 'A'])).toEqual(['A', 'B'])
  })

  it('有環時不會無限迴圈,且每張卡只出現一次', () => {
    setup(
      [card('A', 'A'), card('B', 'B'), card('C', 'C')],
      [place('A', 0, 0), place('B', 0, 100), place('C', 0, 200)],
      [link('A', 'B'), link('B', 'C'), link('C', 'A')], // 環
    )
    const order = orderCardIdsByLinks(['A', 'B', 'C'])
    expect([...order].sort()).toEqual(['A', 'B', 'C'])
    expect(order.length).toBe(3)
  })

  it('純環(出入線同分):畫布位置最上面的當起點,之後順著連線走', () => {
    setup(
      [card('A', 'A'), card('B', 'B'), card('C', 'C')],
      [place('B', 0, 0), place('A', 0, 100), place('C', 0, 200)], // 位置順序 B,A,C
      [link('A', 'B'), link('B', 'C'), link('C', 'A')],
    )
    // 三張都是 出線1−入線1=0 → 同分照畫布位置挑最上面的 B 當起點,
    // 之後順著連線 B→C→A。若是按位置攤平會得到 B,A,C —— 兩者不同,驗證走的是連線
    expect(orderCardIdsByLinks(['A', 'B', 'C'])).toEqual(['B', 'C', 'A'])
  })

  it('全部都有被連入時,出線最多的卡(中心)當起點', () => {
    // H→A、H→B、A→H:三張卡都有入線(沒有 in-degree 0 起點)
    // H 出2入1 分數最高 → H 起點;A、B 是 H 的分支,照畫布位置 A 上 B 下
    setup(
      [card('H', 'H'), card('A', 'A'), card('B', 'B')],
      [place('H', 0, 300), place('A', 0, 0), place('B', 0, 100)], // H 故意放最下面
      [link('H', 'A'), link('H', 'B'), link('A', 'H')],
    )
    expect(orderCardIdsByLinks(['A', 'B', 'H'])).toEqual(['H', 'A', 'B'])
  })
})

describe('buildCombined', () => {
  beforeEach(() => setup([], [], []))

  it('md 格式:第一行當 # 標題(含流水號),正文不重複那行', () => {
    setup([card('A', '# 第一章\n\n內文一'), card('B', '純文字開頭\n第二段')], [place('A', 0, 0), place('B', 0, 200)], [])
    const out = buildCombined(['A', 'B'], 'md')
    expect(out).toBe('# 1. 第一章\n\n內文一\n\n# 2. 純文字開頭\n\n第二段')
  })

  it('txt 格式:標題用純文字行(含流水號),不加 #', () => {
    setup([card('A', '# 第一章\n\n內文一')], [place('A', 0, 0)], [])
    expect(buildCombined(['A'], 'txt')).toBe('1. 第一章\n\n內文一')
  })
})
