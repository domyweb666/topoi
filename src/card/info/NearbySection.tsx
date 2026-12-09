import { useMemo } from 'react'
import { useCardStore, type CardPlacement } from '../../store/cardStore'
import { queryBounds } from '../../store/spatialIndex'
import { InfoEmpty, InfoRow, InfoSection } from './InfoSection'
import { directionLabel, titleOf } from './infoText'

// 「附近的卡」(第 2 期):空間記憶的解方之一。紙本卡片盒翻一張會順手瞄到旁邊那幾張,
// 白板上同一件事要靠 rbush 查這張卡周圍。距離算卡片邊到邊的空隙,不是中心點:
// 一張很寬的卡貼著另一張放,中心可能離很遠,但人眼看就是「緊鄰」。

const RADIUS = 600
const LIMIT = 5

function gap(a: CardPlacement, b: CardPlacement): number {
  const dx = Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width))
  const dy = Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height))
  return Math.hypot(dx, dy)
}

export function NearbySection({ cardId, onOpen }: { cardId: string; onOpen: (id: string) => void }) {
  // 只訂閱這張卡自己的位置:別張卡拖來拖去時不必每幀重算,側欄開著也不拖慢拖曳
  const self = useCardStore((s) => s.placements.get(cardId))

  const rows = useMemo(() => {
    if (!self) return []
    const { placements, cards } = useCardStore.getState()
    const hits = queryBounds({
      minX: self.x - RADIUS,
      minY: self.y - RADIUS,
      maxX: self.x + self.width + RADIUS,
      maxY: self.y + self.height + RADIUS,
    })
    const cx = self.x + self.width / 2
    const cy = self.y + self.height / 2
    const out: { id: string; d: number; title: string; dir: string }[] = []
    for (const id of hits) {
      if (id === cardId) continue
      const p = placements.get(id)
      const c = cards.get(id)
      if (!p || !c) continue
      const d = gap(self, p)
      if (d > RADIUS) continue
      out.push({
        id,
        d,
        title: titleOf(c.md),
        dir: directionLabel(p.x + p.width / 2 - cx, p.y + p.height / 2 - cy),
      })
    }
    out.sort((a, b) => a.d - b.d)
    return out.slice(0, LIMIT)
  }, [self, cardId])

  return (
    <InfoSection id="nearby" heading="附近的卡" count={`白板上 ${RADIUS} 內`}>
      {!self ? (
        <InfoEmpty>這張卡收在卡片庫裡,還沒放上白板,所以沒有鄰居。</InfoEmpty>
      ) : rows.length === 0 ? (
        <InfoEmpty>旁邊空空的。把相關的卡拖過來放在一起,下次就會在這裡看到。</InfoEmpty>
      ) : (
        rows.map((r) => <InfoRow key={r.id} cardId={r.id} title={r.title} aside={r.dir} onOpen={onOpen} />)
      )}
    </InfoSection>
  )
}
