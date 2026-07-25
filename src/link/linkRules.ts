import { useCardStore } from '../store/cardStore'
import { useSectionStore } from '../section/sectionStore'
import type { LinkEndKind } from './linkStore'

// 連線端點的合法性規則(多米 2026-07-21):
// 「卡片屬於 section」(中心點落在框內,對齊 sectionGeometry.cardsInSection 的語意)
// 這層關係已經由框框本身表達,不該再用一條線重複表達 —— 所以:
// - 卡片 ↔ 它所在的 section 不可互連
// - 巢狀 section(一個的中心落在另一個框內)同理不可互連
// 卡片 ↔ 卡片永遠合法(即使在同一個 section 內 —— 內部敘事順序正是要用線排的)

export type LinkEnd = { id: string; kind: LinkEndKind }

function inRect(
  px: number,
  py: number,
  r: { x: number; y: number; width: number; height: number },
): boolean {
  return px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height
}

// 卡片(中心)是否落在 section 框內。placement / section 不存在一律回 false(不擋)
function cardInsideSection(cardId: string, sectionId: string): boolean {
  const p = useCardStore.getState().placements.get(cardId)
  const s = useSectionStore.getState().sections.get(sectionId)
  if (!p || !s) return false
  return inRect(p.x + p.width / 2, p.y + p.height / 2, s)
}

// section a 的中心是否落在 section b 框內(巢狀判定,跟卡片同一套中心點語意)
function sectionInsideSection(aId: string, bId: string): boolean {
  const sections = useSectionStore.getState().sections
  const a = sections.get(aId)
  const b = sections.get(bId)
  if (!a || !b) return false
  return inRect(a.x + a.width / 2, a.y + a.height / 2, b)
}

// 這一對端點可以建線嗎?拖線的 hover 高亮與 pointerup 建線都走這裡
export function isLinkPairAllowed(a: LinkEnd, b: LinkEnd): boolean {
  if (a.id === b.id) return false
  if (a.kind === 'card' && b.kind === 'section') return !cardInsideSection(a.id, b.id)
  if (a.kind === 'section' && b.kind === 'card') return !cardInsideSection(b.id, a.id)
  if (a.kind === 'section' && b.kind === 'section') {
    return !sectionInsideSection(a.id, b.id) && !sectionInsideSection(b.id, a.id)
  }
  return true // card ↔ card
}
