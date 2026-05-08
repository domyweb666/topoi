import { useEffect, useState } from 'react'
import { useCameraStore } from '../store/cameraStore'

// 滾輪 = 縮放(以游標為錨);左鍵在空白處拖曳 = 平移
// 卡片上的左鍵之後階段 2 會接編輯,這裡用 data-card 屬性過濾掉
// 回傳 isPanning 給 InfiniteCanvas 切游標(只在實際 pan 中才顯示 grabbing)
export function useGestures(target: HTMLElement | null) {
  const [isPanning, setIsPanning] = useState(false)

  useEffect(() => {
    if (!target) return

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = target.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      // ctrl/meta+滾輪 也走縮放(觸控板 pinch);否則一般滾輪也縮放(對齊 Figma)
      // 0.0015 是手感調出來的,不要動
      const factor = Math.exp(-e.deltaY * 0.0015)
      useCameraStore.getState().zoomAt(sx, sy, factor)
    }

    let dragging = false
    let lastX = 0
    let lastY = 0

    const onPointerDown = (e: PointerEvent) => {
      // 左鍵且落在空白處 = 平移畫布。落在卡片上的事件由 CardView 自己接(拖卡片)
      if (e.button !== 0) return
      const t = e.target as HTMLElement | null
      if (t?.closest('[data-card]')) return
      dragging = true
      lastX = e.clientX
      lastY = e.clientY
      target.setPointerCapture(e.pointerId)
      setIsPanning(true)
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return
      const dx = e.clientX - lastX
      const dy = e.clientY - lastY
      lastX = e.clientX
      lastY = e.clientY
      useCameraStore.getState().panBy(dx, dy)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (!dragging) return
      dragging = false
      target.releasePointerCapture(e.pointerId)
      setIsPanning(false)
    }

    target.addEventListener('wheel', onWheel, { passive: false })
    target.addEventListener('pointerdown', onPointerDown)
    target.addEventListener('pointermove', onPointerMove)
    target.addEventListener('pointerup', onPointerUp)
    target.addEventListener('pointercancel', onPointerUp)

    return () => {
      target.removeEventListener('wheel', onWheel)
      target.removeEventListener('pointerdown', onPointerDown)
      target.removeEventListener('pointermove', onPointerMove)
      target.removeEventListener('pointerup', onPointerUp)
      target.removeEventListener('pointercancel', onPointerUp)
    }
  }, [target])

  return isPanning
}
