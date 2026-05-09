import type { CardPlacement } from '../store/cardStore'
import type { Section } from './sectionStore'

// 純函式,不 import store。給 sectionStore / Toolbar / SectionRenderer 共用

// 卡片中心點落在 section 框內 = 屬於該 section
// 之所以用「中心點」而非「整張卡矩形交集」:
// 1. 拖卡時邊角碰到 section 邊不會誤入,行為更直覺
// 2. 一張卡只可能被歸到「中心所在」的那個 section,語意明確
export function cardsInSection(
  section: Pick<Section, 'x' | 'y' | 'width' | 'height'>,
  placements: Map<string, CardPlacement>,
): string[] {
  const { x, y, width, height } = section
  const x2 = x + width
  const y2 = y + height
  const ids: string[] = []
  placements.forEach((p, id) => {
    const cx = p.x + p.width / 2
    const cy = p.y + p.height / 2
    if (cx >= x && cx <= x2 && cy >= y && cy <= y2) ids.push(id)
  })
  return ids
}

// 給選中的多張 placement 算外包框 + padding
// 用於「框選 N 卡 → Section」自動算 section 大小
export function bboxOfPlacements(
  ids: Iterable<string>,
  placements: Map<string, CardPlacement>,
  padding = 80,
): { x: number; y: number; width: number; height: number } | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let found = false
  for (const id of ids) {
    const p = placements.get(id)
    if (!p) continue
    found = true
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x + p.width > maxX) maxX = p.x + p.width
    if (p.y + p.height > maxY) maxY = p.y + p.height
  }
  if (!found) return null
  return {
    x: minX - padding,
    y: minY - padding,
    width: maxX - minX + padding * 2,
    height: maxY - minY + padding * 2,
  }
}
