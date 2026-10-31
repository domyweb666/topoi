import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { useCameraStore } from '../store/cameraStore'

// 世界層的 transform 直接寫 DOM,不經 React(2026-10-31,DECISIONS 同日條目「C」)。
// 相機每動一次只是改一個 style 屬性;InfiniteCanvas 不再訂閱相機,平移時整個元件樹
// 一次都不 render。
//
// 清晰度策略照舊(2026-05-11):
//   1. zoom ~= 1 時:跳過 scale,只 translate 並把 cam.x/y round 到整數像素
//      → 卡片螢幕座標落在整數像素 → 文字絕對銳利(編輯狀態最常用)
//   2. 任何平移 / 縮放中 → willChange: transform 開 GPU layer 保流暢;
//      閒置 200ms → 拿掉 willChange,瀏覽器重新光柵化 → 銳利
const ZOOM_EPSILON = 0.001
const IDLE_MS = 200

export function useWorldTransform(worldRef: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = worldRef.current
    if (!el) return
    let idleTimer: number | null = null
    const apply = () => {
      const cam = useCameraStore.getState()
      const isUnitZoom = Math.abs(cam.zoom - 1) < ZOOM_EPSILON
      el.style.transform = isUnitZoom
        ? `translate(${Math.round(cam.x)}px, ${Math.round(cam.y)}px)`
        : `translate(${cam.x}px, ${cam.y}px) scale(${cam.zoom})`
      el.style.willChange = 'transform'
      if (idleTimer !== null) window.clearTimeout(idleTimer)
      idleTimer = window.setTimeout(() => {
        idleTimer = null
        el.style.willChange = 'auto'
      }, IDLE_MS)
    }
    apply()
    const unsub = useCameraStore.subscribe(apply)
    return () => {
      unsub()
      if (idleTimer !== null) window.clearTimeout(idleTimer)
    }
  }, [worldRef])
}
