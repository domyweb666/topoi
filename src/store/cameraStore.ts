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
// 2026-05-11 多米:zoom 量化避免連續縮放導致 tier 邊界頻繁切換 + snap 重拍
// step 改 0.01:原本 0.05 在低 zoom(<0.2)時遠大於滾輪一格的乘法增量(~16%),
// 會被 snap 拉回原值 → early-return → 滾輪整個失效。0.01 仍能對齊 tier 邊界 0.2/0.5
const ZOOM_STEP = 0.01
function snapZoom(z: number): number {
  const snapped = Math.round(z / ZOOM_STEP) * ZOOM_STEP
  // round 後 fix float 精度(0.1 + 0.05 = 0.15000...001 之類)
  return Math.round(snapped * 100) / 100
}

export const useCameraStore = create<CameraState>((set) => ({
  x: 0,
  y: 0,
  zoom: 1,
  setCamera: (c) => set(c),
  panBy: (dx, dy) => set((s) => ({ x: s.x + dx, y: s.y + dy })),
  zoomAt: (screenX, screenY, factor) =>
    set((s) => {
      const rawZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s.zoom * factor))
      const newZoom = snapZoom(rawZoom)
      if (newZoom === s.zoom) return s
      const realFactor = newZoom / s.zoom
      return {
        zoom: newZoom,
        x: screenX - (screenX - s.x) * realFactor,
        y: screenY - (screenY - s.y) * realFactor,
      }
    }),
  panToWorld: (wx, wy, targetZoom) =>
    set((s) => {
      const z = targetZoom !== undefined
        ? snapZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, targetZoom)))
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
