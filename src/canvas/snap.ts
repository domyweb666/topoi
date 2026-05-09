// 拖卡對齊邏輯。對齊「其他卡」的左/中/右 + 上/中/下 共 6 條線。
// 給定當前 dragged box(已套用滑鼠 delta 的位置)+ 候選 others,
// 算出最接近的對齊位置與要回送的 dx / dy 修正(讓 dragged 「貼」到對齊線)。
// 同時回傳要顯示的紅色參考線(世界座標)。

export type Box = { x: number; y: number; width: number; height: number }

export type SnapGuide =
  | { axis: 'vertical'; x: number; minY: number; maxY: number }
  | { axis: 'horizontal'; y: number; minX: number; maxX: number }

export type SnapResult = {
  // 修正後的 box 位置(只動 x/y)
  x: number
  y: number
  guides: SnapGuide[]
}

// threshold 是世界座標的容忍距離 — 以螢幕 6px 為基準在 caller 換算成 6 / zoom
export function computeSnap(dragged: Box, others: Box[], threshold: number): SnapResult {
  const draggedLines = {
    left: dragged.x,
    centerX: dragged.x + dragged.width / 2,
    right: dragged.x + dragged.width,
    top: dragged.y,
    centerY: dragged.y + dragged.height / 2,
    bottom: dragged.y + dragged.height,
  }
  // 在所有 others 上收集候選對齊線
  const verticalLines: { x: number; refMinY: number; refMaxY: number }[] = []
  const horizontalLines: { y: number; refMinX: number; refMaxX: number }[] = []
  for (const o of others) {
    verticalLines.push(
      { x: o.x, refMinY: o.y, refMaxY: o.y + o.height },
      { x: o.x + o.width / 2, refMinY: o.y, refMaxY: o.y + o.height },
      { x: o.x + o.width, refMinY: o.y, refMaxY: o.y + o.height }
    )
    horizontalLines.push(
      { y: o.y, refMinX: o.x, refMaxX: o.x + o.width },
      { y: o.y + o.height / 2, refMinX: o.x, refMaxX: o.x + o.width },
      { y: o.y + o.height, refMinX: o.x, refMaxX: o.x + o.width }
    )
  }

  // 找 vertical:dragged 的 left/centerX/right 跟任何 other 的 vertical line 距離在 threshold 內
  let bestX: { delta: number; line: number; ref: { refMinY: number; refMaxY: number } } | null = null
  for (const dragLineKey of ['left', 'centerX', 'right'] as const) {
    const dragX = draggedLines[dragLineKey]
    for (const v of verticalLines) {
      const delta = v.x - dragX
      if (Math.abs(delta) <= threshold) {
        if (bestX === null || Math.abs(delta) < Math.abs(bestX.delta)) {
          bestX = { delta, line: v.x, ref: { refMinY: v.refMinY, refMaxY: v.refMaxY } }
        }
      }
    }
  }

  let bestY: { delta: number; line: number; ref: { refMinX: number; refMaxX: number } } | null = null
  for (const dragLineKey of ['top', 'centerY', 'bottom'] as const) {
    const dragY = draggedLines[dragLineKey]
    for (const h of horizontalLines) {
      const delta = h.y - dragY
      if (Math.abs(delta) <= threshold) {
        if (bestY === null || Math.abs(delta) < Math.abs(bestY.delta)) {
          bestY = { delta, line: h.y, ref: { refMinX: h.refMinX, refMaxX: h.refMaxX } }
        }
      }
    }
  }

  const x = bestX !== null ? dragged.x + bestX.delta : dragged.x
  const y = bestY !== null ? dragged.y + bestY.delta : dragged.y
  const guides: SnapGuide[] = []
  if (bestX !== null) {
    // 線涵蓋 dragged 與 ref box 的 y 範圍合集,看起來像 Heptabase 那種跨兩個 box 的長線
    const minY = Math.min(y, bestX.ref.refMinY)
    const maxY = Math.max(y + dragged.height, bestX.ref.refMaxY)
    guides.push({ axis: 'vertical', x: bestX.line, minY, maxY })
  }
  if (bestY !== null) {
    const minX = Math.min(x, bestY.ref.refMinX)
    const maxX = Math.max(x + dragged.width, bestY.ref.refMaxX)
    guides.push({ axis: 'horizontal', y: bestY.line, minX, maxX })
  }
  return { x, y, guides }
}
