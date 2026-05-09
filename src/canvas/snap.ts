// 拖卡對齊邏輯。
// 兩階段:
// 1) 用「最近一條」決定要 snap 多少(deltaX / deltaY)
// 2) 套上 delta 後,把 dragged 的 6 條線(left/centerX/right + top/centerY/bottom)
//    跟 *所有* others 的對應線比對,完全重合的全部畫成 guide。
//    這就是 Heptabase 那種「同時三線對齊」效果 — 等寬同列卡片會一次顯示
//    左邊、中央、右邊三條紅線。

export type Box = { x: number; y: number; width: number; height: number }

export type SnapGuide =
  | { axis: 'vertical'; x: number; minY: number; maxY: number }
  | { axis: 'horizontal'; y: number; minX: number; maxX: number }

export type SnapResult = {
  x: number
  y: number
  guides: SnapGuide[]
}

// 同一條對齊線(座標差 < EPS)就算重合
const EPS = 0.5

export function computeSnap(dragged: Box, others: Box[], threshold: number): SnapResult {
  if (others.length === 0) {
    return { x: dragged.x, y: dragged.y, guides: [] }
  }

  // 收集 others 的所有 vertical / horizontal 線
  const verticalLines: { x: number; minY: number; maxY: number }[] = []
  const horizontalLines: { y: number; minX: number; maxX: number }[] = []
  for (const o of others) {
    const ox2 = o.x + o.width
    const oy2 = o.y + o.height
    verticalLines.push(
      { x: o.x, minY: o.y, maxY: oy2 },
      { x: o.x + o.width / 2, minY: o.y, maxY: oy2 },
      { x: ox2, minY: o.y, maxY: oy2 }
    )
    horizontalLines.push(
      { y: o.y, minX: o.x, maxX: ox2 },
      { y: o.y + o.height / 2, minX: o.x, maxX: ox2 },
      { y: oy2, minX: o.x, maxX: ox2 }
    )
  }

  // 階段 1:找最佳 deltaX、deltaY(只看絕對值最小的那條,決定吸附力道)
  const dragLeft = dragged.x
  const dragCenterX = dragged.x + dragged.width / 2
  const dragRight = dragged.x + dragged.width
  const dragTop = dragged.y
  const dragCenterY = dragged.y + dragged.height / 2
  const dragBottom = dragged.y + dragged.height

  let bestDx: number | null = null
  for (const dx of [dragLeft, dragCenterX, dragRight]) {
    for (const v of verticalLines) {
      const delta = v.x - dx
      if (Math.abs(delta) <= threshold) {
        if (bestDx === null || Math.abs(delta) < Math.abs(bestDx)) bestDx = delta
      }
    }
  }
  let bestDy: number | null = null
  for (const dy of [dragTop, dragCenterY, dragBottom]) {
    for (const h of horizontalLines) {
      const delta = h.y - dy
      if (Math.abs(delta) <= threshold) {
        if (bestDy === null || Math.abs(delta) < Math.abs(bestDy)) bestDy = delta
      }
    }
  }

  const snapDx = bestDx ?? 0
  const snapDy = bestDy ?? 0
  const finalX = dragged.x + snapDx
  const finalY = dragged.y + snapDy

  // 階段 2:套上 delta 後,把 dragged 的 6 條線跟所有 others 的對應線比對,
  // EPS 內重合就加進 guides。同一條 vertical x 出現多次只保留一筆。
  const guides: SnapGuide[] = []

  if (bestDx !== null) {
    const draggedXs = [finalX, finalX + dragged.width / 2, finalX + dragged.width]
    const matchedX = new Set<number>()
    for (const dx of draggedXs) {
      for (const v of verticalLines) {
        if (Math.abs(v.x - dx) < EPS) {
          // 取整避免浮點誤差讓兩條本該疊的線分開
          const key = Math.round(v.x * 100)
          if (matchedX.has(key)) continue
          matchedX.add(key)
          // 線的範圍:涵蓋 dragged 與 ref 的合集
          const minY = Math.min(finalY, v.minY)
          const maxY = Math.max(finalY + dragged.height, v.maxY)
          guides.push({ axis: 'vertical', x: v.x, minY, maxY })
        }
      }
    }
  }

  if (bestDy !== null) {
    const draggedYs = [finalY, finalY + dragged.height / 2, finalY + dragged.height]
    const matchedY = new Set<number>()
    for (const dy of draggedYs) {
      for (const h of horizontalLines) {
        if (Math.abs(h.y - dy) < EPS) {
          const key = Math.round(h.y * 100)
          if (matchedY.has(key)) continue
          matchedY.add(key)
          const minX = Math.min(finalX, h.minX)
          const maxX = Math.max(finalX + dragged.width, h.maxX)
          guides.push({ axis: 'horizontal', y: h.y, minX, maxX })
        }
      }
    }
  }

  return { x: finalX, y: finalY, guides }
}
