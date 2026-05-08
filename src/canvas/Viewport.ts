import type { Camera } from '../store/cameraStore'

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number }

export function screenToWorld(sx: number, sy: number, cam: Camera) {
  return { x: (sx - cam.x) / cam.zoom, y: (sy - cam.y) / cam.zoom }
}

export function worldToScreen(wx: number, wy: number, cam: Camera) {
  return { x: wx * cam.zoom + cam.x, y: wy * cam.zoom + cam.y }
}

// 視口在世界座標下的邊界,加 padding(避免邊緣卡片切入時才彈出)
export function getVisibleBounds(
  cam: Camera,
  viewportWidth: number,
  viewportHeight: number,
  paddingPx = 200,
): Bounds {
  const tl = screenToWorld(-paddingPx, -paddingPx, cam)
  const br = screenToWorld(viewportWidth + paddingPx, viewportHeight + paddingPx, cam)
  return { minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y }
}
