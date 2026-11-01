import { createCardAt } from '../card/createCard'
import { visibleCenterWorld } from './canvasNav'

// 頂列「新卡片」(TopToolbar)與窄頂列的「更多」選單(ToolbarMore)共用。
// 連按時每張錯開一點,不會疊成同一張
const STAGGER = 28
let staggerStep = 0

export function newCardAtCenter(): void {
  const c = visibleCenterWorld()
  const k = staggerStep++ % 5
  createCardAt(c.x + k * STAGGER, c.y + k * STAGGER)
}
