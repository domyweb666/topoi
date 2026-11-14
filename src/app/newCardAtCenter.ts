import { createCardAt, createCardWithMd } from '../card/createCard'
import { newQuestionSetMd } from '../card/questionSet'
import { newBlankCardMd } from '../card/cardTemplate'
import { useSectionStore } from '../section/sectionStore'
import { SECTION_COLORS } from '../section/sectionColors'
import { pushHistory } from '../history/historyStore'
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

// 下方工具塢的「問題集」:跟白板右鍵那顆同一條建卡路,位置換成畫面中央
export function newQuestionSetAtCenter(): void {
  const c = visibleCenterWorld()
  createCardWithMd(c.x, c.y, newQuestionSetMd())
}

// 右上「更多」選單的「空白卡片」:只有標題跟一段內文,沒有子彈、沒有原文區
export function newBlankCardAtCenter(): void {
  const c = visibleCenterWorld()
  createCardWithMd(c.x, c.y, newBlankCardMd())
}

// 下方工具塢的「群組」。尺寸跟白板右鍵選單(CanvasContextMenu 的 NEW_SECTION_W / H)一樣;
// 那個檔在 src/canvas/ 底下,這輪沒核准動它,所以常數先各寫一份
const NEW_SECTION_W = 400
const NEW_SECTION_H = 300

export function newSectionAtCenter(): void {
  const c = visibleCenterWorld()
  const section = {
    id: crypto.randomUUID(),
    label: '群組',
    x: c.x - NEW_SECTION_W / 2,
    y: c.y - NEW_SECTION_H / 2,
    width: NEW_SECTION_W,
    height: NEW_SECTION_H,
    color: SECTION_COLORS[0],
    createdAt: Date.now(),
  }
  useSectionStore.getState().addSection(section)
  pushHistory({ kind: 'addSection', section })
}
