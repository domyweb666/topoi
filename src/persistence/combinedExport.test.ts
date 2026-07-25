import { describe, it, expect, beforeEach } from 'vitest'
import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { useLinkStore, type Link } from '../link/linkStore'
import { useSectionStore, type Section } from '../section/sectionStore'
import {
  orderCardIdsByLinks,
  buildCombined,
  orderCardIdsAsChapters,
  buildCombinedUnits,
} from './combinedExport'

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

  it('孤立卡位置比鏈的起點高,仍排在連結鏈後面', () => {
    setup(
      [card('X', 'X'), card('A', 'A'), card('B', 'B')],
      [place('X', 0, 0), place('A', 0, 100), place('B', 0, 200)], // 孤立卡 X 在最上面
      [link('A', 'B')],
    )
    expect(orderCardIdsByLinks(['X', 'A', 'B'])).toEqual(['A', 'B', 'X'])
  })

  it('真實場景回歸:中心卡放射 + 兩層分支 + 孤立卡(多米 2026-07-03 的時間管理白板)', () => {
    // 結構:R(時間管理)→ 7 張;其中 c5(探索)→ c6、c7,c7(緊缺思維)→ c8、c9、c10,
    // c12(將緊急事項忘記)→ c13;s1(統籌方法)、s2(PDCA)完全沒連線。
    // 期望:照連線前序展開(分支照畫布位置),孤立卡最後 —— 即使 s1 位置比 R 高
    setup(
      [
        card('R', 'R'), card('c2', 'c2'), card('c3', 'c3'), card('c4', 'c4'),
        card('c5', 'c5'), card('c6', 'c6'), card('c7', 'c7'), card('c8', 'c8'),
        card('c9', 'c9'), card('c10', 'c10'), card('c11', 'c11'), card('c12', 'c12'),
        card('c13', 'c13'), card('c14', 'c14'), card('s1', 's1'), card('s2', 's2'),
      ],
      [
        place('R', 15, 235),
        place('c2', 440, 30), place('c3', 440, 120), place('c4', 440, 180),
        place('c5', 440, 250), place('c11', 440, 320), place('c12', 440, 390),
        place('c14', 440, 455),
        place('c6', 855, 180), place('c7', 855, 260), place('c13', 855, 365),
        place('c8', 1210, 185), place('c9', 1210, 260), place('c10', 1210, 325),
        place('s1', 825, 85), place('s2', 855, 450),
      ],
      [
        link('R', 'c2'), link('R', 'c3'), link('R', 'c4'), link('R', 'c5'),
        link('R', 'c11'), link('R', 'c12'), link('R', 'c14'),
        link('c5', 'c6'), link('c5', 'c7'),
        link('c7', 'c8'), link('c7', 'c9'), link('c7', 'c10'),
        link('c12', 'c13'),
      ],
    )
    const all = ['s1', 'c8', 'R', 'c13', 'c2', 'c5', 's2', 'c3', 'c7', 'c11', 'c4', 'c9', 'c14', 'c12', 'c6', 'c10']
    expect(orderCardIdsByLinks(all)).toEqual([
      'R', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10', 'c11', 'c12', 'c13', 'c14',
      's1', 's2',
    ])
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

describe('orderCardIdsAsChapters(section 當章節)', () => {
  function sec(id: string, label: string, x: number, y: number, w = 400, h = 300): Section {
    return { id, label, x, y, width: w, height: h, color: '#7c5cff', createdAt: 0 }
  }

  beforeEach(() => {
    setup([], [], [])
    useSectionStore.getState().hydrate([])
  })

  it('沒有 section 時退化成平面排序,md 輸出跟舊版一字不差', () => {
    setup(
      [card('A', 'A卡'), card('B', 'B卡')],
      [place('A', 0, 0), place('B', 0, 200)],
      [link('A', 'B')],
    )
    const units = orderCardIdsAsChapters(['B', 'A'])
    expect(units).toEqual([{ sectionId: null, label: null, cardIds: ['A', 'B'] }])
    expect(buildCombinedUnits(units, 'md')).toBe(buildCombined(['A', 'B'], 'md'))
  })

  it('卡→section 連線升格成章節間的邊;章節內照卡片連線排;散卡單位排最後', () => {
    // S1{A→B}、S2{C};A→S2(章節邊);C→L(S2 單位 → 散卡 L)
    useSectionStore.getState().hydrate([sec('S1', '第一章', 0, 0), sec('S2', '第二章', 1000, 0)])
    setup(
      [card('A', '甲'), card('B', '乙'), card('C', '丙'), card('L', '丁')],
      [place('A', 50, 50), place('B', 50, 180), place('C', 1050, 50), place('L', 2000, 50)],
      [
        link('A', 'B'),
        { id: 'A-S2', fromId: 'A', toId: 'S2', toKind: 'section', type: 'manual', createdAt: 0 },
        link('C', 'L'),
      ],
    )
    const units = orderCardIdsAsChapters(['L', 'C', 'B', 'A'])
    expect(units).toEqual([
      { sectionId: 'S1', label: '第一章', cardIds: ['A', 'B'] },
      { sectionId: 'S2', label: '第二章', cardIds: ['C'] },
      { sectionId: null, label: null, cardIds: ['L'] },
    ])
  })

  it('章節輸出:label 當 # 標題、卡片降級 ##、流水號跨章節連續;txt 用【label】', () => {
    useSectionStore.getState().hydrate([sec('S1', '避免錯誤', 0, 0)])
    setup(
      [card('A', '甲\n\n內文'), card('X', '外卡')],
      [place('A', 50, 50), place('X', 900, 50)],
      [{ id: 'S1-X', fromId: 'S1', toId: 'X', fromKind: 'section', type: 'manual', createdAt: 0 }],
    )
    const units = orderCardIdsAsChapters(['X', 'A'])
    expect(units.map((u) => u.label)).toEqual(['避免錯誤', null])
    expect(buildCombinedUnits(units, 'md')).toBe(
      '# 避免錯誤\n\n## 1. 甲\n\n內文\n\n## 2. 外卡',
    )
    expect(buildCombinedUnits(units, 'txt')).toBe('【避免錯誤】\n\n1. 甲\n\n內文\n\n2. 外卡')
  })
})
