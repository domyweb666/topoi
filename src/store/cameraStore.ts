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
export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 4
// 2026-11-01:拿掉 0.01 量化(2026-05-11 加的)。量化當初是讓 canvas 文字量測快取
// 不要每個刻度都 miss,那個快取 2026-07-11 M1 改成跟 zoom 無關之後理由就沒了;副作用卻
// 一直在:zoom 0.3 以下,觸控板 pinch / 平滑滾輪那種每幀 1-3% 的輸入,量化後跟現值一樣
// 就被 zoomAt 退回,而 useGestures 的累積 factor 每幀歸零,退回的那份直接遺失,縮到鳥瞰
// 就捏不回來(實測 zoom 0.1 連送 20 個 3% 的事件一動也不動,docs/feel-audit-2026-10-31.md)。
// 只留浮點清理,免得 0.1 × 1.16 乘出 0.11600000000000002 這種尾巴
function cleanZoom(z: number): number {
  return Math.round(z * 1e4) / 1e4
}
export function clampZoom(z: number): number {
  return cleanZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)))
}
// 100% 磁鐵:連續縮放幾乎不會剛好停在 1,而 useWorldTransform 只有 zoom === 1 才走整數平移
// (文字最銳利的狀態)。一步跨過 1 就停在 1;從 1 出發的下一步照常離開,連續的小步不會被卡住。
// 滾輪平滑(cameraAnimation.smoothZoomBy)把同一個磁鐵套在目標 zoom 上,所以也 export
export function crossesUnit(from: number, to: number): boolean {
  return (from < 1 && to > 1) || (from > 1 && to < 1)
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
      const newZoom = crossesUnit(s.zoom, rawZoom) ? 1 : cleanZoom(rawZoom)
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
      const z = targetZoom !== undefined ? clampZoom(targetZoom) : s.zoom
      const w = typeof window !== 'undefined' ? window.innerWidth : 1280
      const h = typeof window !== 'undefined' ? window.innerHeight : 720
      return {
        zoom: z,
        x: w / 2 - wx * z,
        y: h / 2 - wy * z,
      }
    }),
}))
