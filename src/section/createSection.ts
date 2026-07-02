import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useSelectionStore } from '../store/selectionStore'
import { useSectionStore } from './sectionStore'
import { bboxOfPlacements } from './sectionGeometry'
import { SECTION_COLORS } from './SectionEditor'
import { screenToWorld } from '../canvas/Viewport'
import { pushHistory } from '../history/historyStore'

// 建立 section:選中 ≥ 2 張卡 → 用其 bbox + padding;否則在視口中央放 400×300 空 section
// 2026-07-02 從 Toolbar.tsx 搬出來 — Toolbar 已不掛載(死碼),困在裡面的
// Ctrl+G handler 跟著失效;拆到 section/ 讓 useCanvasKeyboard 與右鍵選單共用。
export function createSectionFromSelectionOrCenter(): void {
  const selIds = useSelectionStore.getState().selectedIds
  const placements = useCardStore.getState().placements

  let frame: { x: number; y: number; width: number; height: number } | null = null
  if (selIds.size >= 2) {
    frame = bboxOfPlacements(selIds, placements, 80)
  }
  if (!frame) {
    // 視口中央世界座標
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280
    const h = typeof window !== 'undefined' ? window.innerHeight : 720
    const c = screenToWorld(w / 2, h / 2, useCameraStore.getState())
    const W = 400
    const H = 300
    frame = { x: c.x - W / 2, y: c.y - H / 2, width: W, height: H }
  }

  const id = crypto.randomUUID()
  const section = {
    id,
    label: 'Section',
    x: frame.x,
    y: frame.y,
    width: frame.width,
    height: frame.height,
    color: SECTION_COLORS[0],
    createdAt: Date.now(),
  }
  useSectionStore.getState().addSection(section)
  pushHistory({ kind: 'addSection', section })
  // 建立完要清掉多選(避免 Del 之類誤刪框內所有卡)
  if (selIds.size > 0) useSelectionStore.getState().clear()
  // 不主動進編輯 SectionEditor;label 雙擊或右鍵才開,避免每次建都跳 modal 干擾
}
