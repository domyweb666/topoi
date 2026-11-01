import { beforeEach, describe, expect, it } from 'vitest'
import type { CardPlacement } from '../store/cardStore'
import type { Section } from '../section/sectionStore'
import type { Link } from '../link/linkStore'
import { linkCurve, resolveNodeBox } from '../link/linkGeometry'
import { linkCurveFrame, resetLinkCurveCache } from './linkCurveCache'

const place = (cardId: string, x: number, y: number, extra: Partial<CardPlacement> = {}): CardPlacement => ({
  cardId,
  x,
  y,
  width: 280,
  height: 200,
  ...extra,
})
const link = (id: string, fromId: string, toId: string, extra: Partial<Link> = {}): Link => ({
  id,
  fromId,
  toId,
  type: 'manual',
  createdAt: 0,
  ...extra,
})
const section: Section = { id: 's1', label: '群組', x: 1000, y: -400, width: 600, height: 400, color: '#ccc', createdAt: 0 }
const noSections = new Map<string, Section>()

function mapOf<T>(entries: [string, T][]): Map<string, T> {
  return new Map(entries)
}
// 一幀查一條線,回它的曲線(畫一幀 = linkCurveFrame 一次)
function curveIn(links: Map<string, Link>, placements: Map<string, CardPlacement>, sections: Map<string, Section>, id: string) {
  return linkCurveFrame(links, placements, sections)(id)?.curve ?? null
}

describe('linkCurveFrame', () => {
  beforeEach(() => resetLinkCurveCache())

  it('曲線跟 linkCurve(resolveNodeBox) 一模一樣,外框包住四個點、角度是終點切線', () => {
    const placements = mapOf([['a', place('a', 0, 0)], ['b', place('b', 600, 120)]])
    const c = curveIn(mapOf([['l1', link('l1', 'a', 'b')]]), placements, noSections, 'l1')!
    const want = linkCurve(resolveNodeBox('a', 'card', placements, noSections)!, resolveNodeBox('b', 'card', placements, noSections)!)
    expect(c.b).toEqual(want)
    expect(c.minX).toBe(Math.min(want.x1, want.c1x, want.c2x, want.x2))
    expect(c.maxY).toBe(Math.max(want.y1, want.c1y, want.c2y, want.y2))
    expect(c.angle).toBeCloseTo(Math.atan2(want.y2 - want.c2y, want.x2 - want.c2x))
  })

  it('同一幀第二次查同一條線回 null(兩端都在視口內時只畫一次),下一幀又查得到', () => {
    const placements = mapOf([['a', place('a', 0, 0)], ['b', place('b', 600, 0)]])
    const links = mapOf([['l1', link('l1', 'a', 'b')]])
    const frame1 = linkCurveFrame(links, placements, noSections)
    expect(frame1('l1')).not.toBeNull()
    expect(frame1('l1')).toBeNull()
    expect(linkCurveFrame(links, placements, noSections)('l1')).not.toBeNull()
  })

  it('三個 Map 都沒換:下一幀回同一份曲線(平移、縮放不重算)', () => {
    const placements = mapOf([['a', place('a', 0, 0)], ['b', place('b', 600, 0)]])
    const links = mapOf([['l1', link('l1', 'a', 'b')]])
    const first = curveIn(links, placements, noSections, 'l1')
    expect(curveIn(links, placements, noSections, 'l1')).toBe(first)
  })

  it('拖一張卡:連到它的線重算,其他線沿用', () => {
    const [a, b, c, d] = [place('a', 0, 0), place('b', 600, 0), place('c', 0, 600), place('d', 600, 600)]
    const links = mapOf([['ab', link('ab', 'a', 'b')], ['cd', link('cd', 'c', 'd')]])
    const before = linkCurveFrame(links, mapOf([['a', a], ['b', b], ['c', c], ['d', d]]), noSections)
    const ab0 = before('ab')!.curve
    const cd0 = before('cd')!.curve

    // movePlacement 的形狀:新的 Map,只有被拖的那張換新物件
    const after = linkCurveFrame(links, mapOf([['a', place('a', 0, 300)], ['b', b], ['c', c], ['d', d]]), noSections)
    const ab1 = after('ab')!.curve
    expect(ab1).not.toBe(ab0)
    expect(ab1.b.y1).toBe(400) // a 的中心 y = 300 + 100,水平走向從 a 的右緣出發
    expect(after('cd')!.curve).toBe(cd0)
  })

  it('Map 換掉那幾幀沒被查到的線,之後再看也拿到新位置', () => {
    const links = mapOf([['ab', link('ab', 'a', 'b')]])
    const p0 = mapOf([['a', place('a', 0, 0)], ['b', place('b', 600, 0)]])
    const stale = curveIn(links, p0, noSections, 'ab')
    // a 移動的那幾幀,這條線在視口外沒被查
    const p1 = mapOf([['a', place('a', 0, 900)], ['b', p0.get('b')!]])
    linkCurveFrame(links, p1, noSections)
    // 平移回來,Map 跟上一幀同一份:不能把舊的幾何當成還有效
    const c = curveIn(links, p1, noSections, 'ab')!
    expect(c).not.toBe(stale)
    expect(c.b).toEqual(linkCurve(resolveNodeBox('a', 'card', p1, noSections)!, resolveNodeBox('b', 'card', p1, noSections)!))
  })

  it('摺疊改的是 placement 物件:端點高度跟著變', () => {
    const links = mapOf([['ab', link('ab', 'a', 'b')]])
    const b = place('b', 0, 600)
    const open = curveIn(links, mapOf([['a', place('a', 0, 0)], ['b', b]]), noSections, 'ab')!
    const folded = curveIn(links, mapOf([['a', place('a', 0, 0, { collapsed: true })], ['b', b]]), noSections, 'ab')!
    // 上下走向:起點在 a 的下緣,展開 200、摺疊 42
    expect(open.b.y1).toBe(200)
    expect(folded.b.y1).toBe(42)
  })

  it('反轉方向(同 id 新物件、links 換新)與刪掉端點', () => {
    const placements = mapOf([['a', place('a', 0, 0)], ['b', place('b', 600, 0)]])
    const c0 = curveIn(mapOf([['l1', link('l1', 'a', 'b')]]), placements, noSections, 'l1')!
    const reversed = mapOf([['l1', link('l1', 'b', 'a')]])
    const c1 = curveIn(reversed, placements, noSections, 'l1')!
    expect(c1.b.x1).toBe(c0.b.x2)
    expect(c1.b.x2).toBe(c0.b.x1)

    expect(curveIn(reversed, mapOf([['a', placements.get('a')!]]), noSections, 'l1')).toBeNull()
    expect(curveIn(reversed, placements, noSections, 'no-such-link')).toBeNull()
  })

  it('群組端點跟著 section 物件走', () => {
    const placements = mapOf([['a', place('a', 0, 0)]])
    const links = mapOf([['as', link('as', 'a', 's1', { toKind: 'section' })]])
    const c0 = curveIn(links, placements, mapOf([['s1', section]]), 'as')!
    expect(c0.b.x2).toBe(section.x) // 從左邊進群組
    const c1 = curveIn(links, placements, mapOf([['s1', { ...section, x: 1400 }]]), 'as')!
    expect(c1.b.x2).toBe(1400)
  })
})
