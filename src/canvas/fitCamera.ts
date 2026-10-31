import type { CardPlacement } from '../store/cardStore'
import type { Camera } from '../store/cameraStore'

// 啟動時把相機對到卡片範圍(2026-10-31 Windows UIUX 審查第 1 條)。
// 相機不持久化,以前每次開機都從世界原點 (0,0)、zoom 1 開始;卡片不在原點附近的
// 使用者開起來就是一片空白,要靠 minimap 找回去。
// 純函式,不碰 store,方便鎖測試。

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number }
// 可見白板區(扣掉工具列與兩側面板)在螢幕上的位置與大小
export type ViewportRect = { left: number; top: number; width: number; height: number }

export function cardBounds(placements: Iterable<CardPlacement>): Bounds | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of placements) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x + p.width > maxX) maxX = p.x + p.width
    if (p.y + p.height > maxY) maxY = p.y + p.height
  }
  if (!Number.isFinite(minX)) return null
  return { minX, minY, maxX, maxY }
}

type FitOptions = {
  // 卡片範圍四周留的螢幕 px
  padding?: number
  // 內容很少時不放大超過這個值(開機看到 100% 的卡,不是放大的卡)
  maxZoom?: number
  minZoom?: number
}

// 回傳讓整個 bounds 落在 viewport 裡、置中的相機。
// 內容塞不下就縮小到塞得下(最小到 minZoom,之後只能置中、兩側會被切)。
export function fitCamera(bounds: Bounds, vp: ViewportRect, opts: FitOptions = {}): Camera {
  const padding = opts.padding ?? 40
  const maxZoom = opts.maxZoom ?? 1
  const minZoom = opts.minZoom ?? 0.05
  const worldW = Math.max(1, bounds.maxX - bounds.minX)
  const worldH = Math.max(1, bounds.maxY - bounds.minY)
  const availW = Math.max(1, vp.width - padding * 2)
  const availH = Math.max(1, vp.height - padding * 2)
  const raw = Math.min(availW / worldW, availH / worldH)
  // 浮點清理就好(cameraStore 2026-11-01 起不再量化);四位小數讓 1200/4000 算出來就是 0.3
  const zoom = Math.round(Math.min(maxZoom, Math.max(minZoom, raw)) * 1e4) / 1e4
  const cx = (bounds.minX + bounds.maxX) / 2
  const cy = (bounds.minY + bounds.maxY) / 2
  return {
    zoom,
    x: vp.left + vp.width / 2 - cx * zoom,
    y: vp.top + vp.height / 2 - cy * zoom,
  }
}
