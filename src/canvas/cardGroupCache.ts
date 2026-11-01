// 結構層的連線要知道兩端各在哪個群組(2026-11-01,docs/lod-redesign-2026-11-01.md 第 4 期):
// 群組內部的線不畫,位置已經說明它們相關。
//
// 歸屬規則跟 sectionGeometry.cardsInSection 一樣看卡片中心點;重疊的群組取面積最小的(sectionAtPoint)。
// 端點本身是群組時,它就屬於自己。每張卡記住「對哪個 placement 物件、哪一份 sections Map 算過」,
// 跟 linkCurveCache 同一招:store 是不可變更新,平移縮放全部命中,拖一張卡只重算那一張
import type { CardPlacement } from '../store/cardStore'
import type { Section } from '../section/sectionStore'
import { sectionAtPoint } from '../section/dropTargetStore'

type Entry = { p: CardPlacement; sections: Map<string, Section>; group: string | null }

const cache = new Map<string, Entry>()

export function groupOfNode(
  nodeId: string,
  placements: Map<string, CardPlacement>,
  sections: Map<string, Section>,
): string | null {
  if (sections.has(nodeId)) return nodeId
  const p = placements.get(nodeId)
  if (!p) return null
  const hit = cache.get(nodeId)
  if (hit && hit.p === p && hit.sections === sections) return hit.group
  const group = sections.size === 0 ? null : sectionAtPoint(p.x + p.width / 2, p.y + p.height / 2, sections)
  cache.set(nodeId, { p, sections, group })
  return group
}

// 兩端都在同一個群組裡 = 內部連線。沒進任何群組的卡彼此之間不算內部:散卡的位置不代表它們相關
export function isInsideOneGroup(
  fromId: string,
  toId: string,
  placements: Map<string, CardPlacement>,
  sections: Map<string, Section>,
): boolean {
  if (sections.size === 0) return false
  const a = groupOfNode(fromId, placements, sections)
  if (a === null) return false
  return a === groupOfNode(toId, placements, sections)
}

// 測試用:清掉模組級快取
export function resetCardGroupCache(): void {
  cache.clear()
}
