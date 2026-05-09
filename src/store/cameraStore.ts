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
  // 把世界座標 (wx, wy) 移到視口中央。可選 targetZoom 切到指定縮放
  // 視口尺寸用 window.innerWidth/Height(畫布鋪滿視窗的前提下夠準)
  panToWorld: (wx: number, wy: number, targetZoom?: number) => void
}

// MIN_ZOOM 0.05 = 真正鳥瞰能力。當卡片螢幕寬 < 60px 時走 Canvas 2D LOD,
// 不進 React,因此可以承受 5000+ 張同時可見。見 DECISIONS.md 2026-05-09
const MIN_ZOOM = 0.05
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
  panToWorld: (wx, wy, targetZoom) =>
    set((s) => {
      const z = targetZoom !== undefined
        ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, targetZoom))
        : s.zoom
      const w = typeof window !== 'undefined' ? window.innerWidth : 1280
      const h = typeof window !== 'undefined' ? window.innerHeight : 720
      return {
        zoom: z,
        x: w / 2 - wx * z,
        y: h / 2 - wy * z,
      }
    }),
}))
