// 8 向 resize 共用邏輯。卡片與 section 都用。
// dir 標準命名:n / s / e / w / ne / nw / se / sw

export type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

export type Box = { x: number; y: number; width: number; height: number }

export type ResizeBounds = {
  minW: number
  minH: number
  maxW: number
  maxH: number
}

// 給定起始 box 與滑鼠位移(世界座標),算出新的 box
// 從左/上邊拉:x/y 跟著動,但不能讓 width/height 跌破 min(碰到 min 時 x/y 卡住)
export function applyResize(
  start: Box,
  dir: ResizeDir,
  dx: number,
  dy: number,
  bounds: ResizeBounds
): Box {
  let x = start.x
  let y = start.y
  let width = start.width
  let height = start.height

  if (dir.includes('e')) {
    width = clamp(start.width + dx, bounds.minW, bounds.maxW)
  }
  if (dir.includes('w')) {
    const newW = clamp(start.width - dx, bounds.minW, bounds.maxW)
    x = start.x + (start.width - newW)
    width = newW
  }
  if (dir.includes('s')) {
    height = clamp(start.height + dy, bounds.minH, bounds.maxH)
  }
  if (dir.includes('n')) {
    const newH = clamp(start.height - dy, bounds.minH, bounds.maxH)
    y = start.y + (start.height - newH)
    height = newH
  }
  return { x, y, width, height }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

export function cursorFor(dir: ResizeDir): string {
  switch (dir) {
    case 'n':
    case 's':
      return 'ns-resize'
    case 'e':
    case 'w':
      return 'ew-resize'
    case 'ne':
    case 'sw':
      return 'nesw-resize'
    case 'nw':
    case 'se':
      return 'nwse-resize'
  }
}
