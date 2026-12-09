import { useCardStore } from '../store/cardStore'
import { queryBounds } from '../store/spatialIndex'
import { pushDownMoves, type Box } from './pushDown'

// 自動貼合高度(預覽、編輯中、雙擊下緣、平鋪卡的頁腳)共用的寫入口:改卡高,長高時順手把
// 因此被蓋到的下方卡往下推(pushDown.ts 的規則)。
// 跟自動貼合本身一樣不進 undo:auto-fit 的 resizePlacement 一直都不寫 history(打字會洗版),
// 推開是它的副作用,undo 的單位是使用者的動作,不是版面自己調整
const COLLAPSED_H = 42 // = CardView 的 COLLAPSED_HEIGHT:摺疊卡在白板上只佔這麼高

export function autoFitResize(cardId: string, newH: number): void {
  const s = useCardStore.getState()
  const cur = s.placements.get(cardId)
  if (!cur) return
  const grew = newH > cur.height && cur.collapsed !== true
  // 先用舊位置查(空間索引這時還是長高前的樣子),再一起寫
  const moves = grew
    ? pushDownMoves({ id: cardId, x: cur.x, y: cur.y, w: cur.width, h: cur.height }, newH, (minX, minY, maxX, maxY) => {
        const out: Box[] = []
        for (const id of queryBounds({ minX, minY, maxX, maxY })) {
          const p = s.placements.get(id)
          if (p) out.push({ id, x: p.x, y: p.y, w: p.width, h: p.collapsed ? COLLAPSED_H : p.height })
        }
        return out
      })
    : []
  s.resizePlacement(cardId, cur.width, newH)
  if (moves.length > 0) {
    useCardStore.getState().moveManyTo(
      moves.map((m) => {
        const p = s.placements.get(m.id)
        return { id: m.id, x: p ? p.x : 0, y: m.y }
      }),
    )
  }
}
