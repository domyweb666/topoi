import { create } from 'zustand'

// 世界座標轉螢幕公式:screen = world * zoom + offset
// (offset 是「世界原點在螢幕上的位置」,單位是螢幕 px)
export type Camera = {
  x: number
  y: number
  zoom: number
}

type CameraState = Camera & {
  setCamera: (c: Partial<Camera>) => void
  panBy: (dx: number, dy: number) => void
  // 以螢幕座標為錨點縮放,讓游標下的世界點不動
  zoomAt: (screenX: number, screenY: number, factor: number) => void
}

// MIN_ZOOM 0.3 是刻意選的:5000 張卡片在 320 stride 撒下時,zoom 0.3
// 視口可見約 60-100 張,順暢。再往外縮會塞 2700+ 張進 DOM,掉幀。
// 看全貌靠 minimap(階段 4),不靠縮放。對齊 CLAUDE.md §0「不需要鳥瞰星雲」。
const MIN_ZOOM = 0.3
const MAX_ZOOM = 4

export const useCameraStore = create<CameraState>((set) => ({
  x: 0,
  y: 0,
  zoom: 1,
  setCamera: (c) => set(c),
  panBy: (dx, dy) => set((s) => ({ x: s.x + dx, y: s.y + dy })),
  zoomAt: (screenX, screenY, factor) =>
    set((s) => {
      const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s.zoom * factor))
      const realFactor = newZoom / s.zoom
      // 錨點縮放:讓 (screenX, screenY) 對應的世界點不動
      // worldX = (screenX - x) / zoom 在新舊 zoom 下要相等
      // → newX = screenX - (screenX - x) * realFactor
      return {
        zoom: newZoom,
        x: screenX - (screenX - s.x) * realFactor,
        y: screenY - (screenY - s.y) * realFactor,
      }
    }),
}))
