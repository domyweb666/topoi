import { useMemo } from 'react'
import { useCardStore } from '../store/cardStore'
import { useSectionStore } from '../section/sectionStore'
import { queryBounds } from '../store/spatialIndex'
import { cardTitle } from './searchCardText'

// 小地圖的寬高比(CSS 的 aspect-ratio 要跟著改)。
// 用固定比例換算成百分比座標,容器寬度怎麼變,形狀都不會被拉歪
const ASPECT = 2.6
// 視窗至少看得到卡片周圍這麼大一塊(世界座標 px);卡片很大時再放大
const MIN_HALF_H = 700
// DOM 上最多畫幾張鄰居,密集區不讓小地圖變成上千個 div
const MAX_NEIGHBORS = 160

type Box = { x: number; y: number; w: number; h: number }

function toPct(b: Box, view: Box): { left: string; top: string; width: string; height: string } {
  return {
    left: `${((b.x - view.x) / view.w) * 100}%`,
    top: `${((b.y - view.y) / view.h) * 100}%`,
    width: `${(b.w / view.w) * 100}%`,
    height: `${(b.h / view.h) * 100}%`,
  }
}

// 這張卡在白板上的位置:以它為中心,畫附近的卡與群組框,這張卡用主色標出來。
// placements 不訂閱:面板開著時拖卡的機會很小,訂閱的話每幀都要重算
export function SearchMinimap({ cardId }: { cardId: string }) {
  const data = useMemo(() => {
    const { placements, cards } = useCardStore.getState()
    const p = placements.get(cardId)
    if (!p) return null
    const halfH = Math.max(MIN_HALF_H, p.height * 1.5, (p.width * 1.5) / ASPECT)
    const halfW = halfH * ASPECT
    const cx = p.x + p.width / 2
    const cy = p.y + p.height / 2
    const view: Box = { x: cx - halfW, y: cy - halfH, w: halfW * 2, h: halfH * 2 }
    const ids = queryBounds({ minX: view.x, minY: view.y, maxX: view.x + view.w, maxY: view.y + view.h })
    const dist = (id: string) => {
      const q = placements.get(id)
      return q ? Math.hypot(q.x + q.width / 2 - cx, q.y + q.height / 2 - cy) : Infinity
    }
    const others = ids.filter((id) => id !== cardId).sort((a, b) => dist(a) - dist(b))
    const neighbors = others.slice(0, MAX_NEIGHBORS).flatMap((id) => {
      const q = placements.get(id)
      return q ? [{ id, box: { x: q.x, y: q.y, w: q.width, h: q.height } }] : []
    })
    const sections: { id: string; label: string; box: Box }[] = []
    useSectionStore.getState().sections.forEach((s) => {
      const hit = s.x < view.x + view.w && s.x + s.width > view.x && s.y < view.y + view.h && s.y + s.height > view.y
      if (hit) sections.push({ id: s.id, label: s.label, box: { x: s.x, y: s.y, w: s.width, h: s.height } })
    })
    // 「旁邊是…」:最近的兩張有字的卡,給地圖一句話的註解
    const nearby = others
      .slice(0, 6)
      .map((id) => cards.get(id))
      .filter((c): c is NonNullable<typeof c> => !!c && c.md.trim().length > 0)
      .slice(0, 2)
      .map((c) => cardTitle(c.md))
    const self: Box = { x: p.x, y: p.y, w: p.width, h: p.height }
    return { view, self, neighbors, sections, nearby }
  }, [cardId])

  if (!data) return null
  const { view, self, neighbors, sections, nearby } = data
  return (
    <>
      <div className="cardbox-search-map" role="img" aria-label="小地圖:這張卡在白板上的位置">
        {sections.map((s) => (
          <div key={s.id} className="cardbox-search-map-section" style={toPct(s.box, view)}>
            {s.label && <span>{s.label}</span>}
          </div>
        ))}
        {neighbors.map((n) => (
          <div key={n.id} className="cardbox-search-map-card" style={toPct(n.box, view)} />
        ))}
        <div className="cardbox-search-map-card is-self" style={toPct(self, view)} />
      </div>
      {nearby.length > 0 && (
        <div className="cardbox-search-map-note">旁邊是{nearby.map((t) => `「${t}」`).join('')}</div>
      )}
    </>
  )
}
