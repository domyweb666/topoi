import { create } from 'zustand'
import type { Section } from './sectionStore'

// 拖卡時「放開會進哪個群組」的暫態(2026-11-01,docs/feel-audit-2026-10-31.md C3)。
// 卡片屬不屬於群組看中心點(sectionGeometry.cardsInSection),以前拖的時候完全沒有回饋,
// 放開才知道有沒有進去。useCardDrag / useCanvasTierPointer 每幀算完位置就 set,
// SectionFrame 只訂閱「是不是我」,邊框換成自己的顏色。
type State = {
  sectionId: string | null
  set: (id: string | null) => void
}

export const useDropTarget = create<State>((set) => ({
  sectionId: null,
  set: (id) => set((s) => (s.sectionId === id ? s : { sectionId: id })),
}))

// 世界座標點落在哪個群組裡;重疊時面積最小的優先(小框通常在大框裡面,使用者看到的是小框)
export function sectionAtPoint(
  wx: number,
  wy: number,
  sections: Map<string, Pick<Section, 'id' | 'x' | 'y' | 'width' | 'height'>>,
): string | null {
  let best: string | null = null
  let bestArea = Infinity
  sections.forEach((s) => {
    if (wx < s.x || wx > s.x + s.width || wy < s.y || wy > s.y + s.height) return
    const area = s.width * s.height
    if (area < bestArea) {
      bestArea = area
      best = s.id
    }
  })
  return best
}
