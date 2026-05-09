import { useEffect, useState } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
// editingStore 在 wheel 處理裡用 .getState() 拿即時值,不訂閱(避免 wheel 期間 re-render)

// 滾輪 = 縮放(以游標為錨);左鍵在空白處拖曳 = 平移
// 卡片上的左鍵之後階段 2 會接編輯,這裡用 data-card 屬性過濾掉
// 回傳 isPanning 給 InfiniteCanvas 切游標(只在實際 pan 中才顯示 grabbing)
export function useGestures(target: HTMLElement | null) {
  const [isPanning, setIsPanning] = useState(false)

  useEffect(() => {
    if (!target) return

    const onWheel = (e: WheelEvent) => {
      // 滾輪語意:
      // - 編輯中卡片內 = 卡片內容捲動(吃掉,不縮放畫布)
      // - 預覽卡 / 白板 / Canvas tier = 縮放(以游標為錨)
      e.preventDefault()
      const t = e.target as HTMLElement | null
      const cardDiv = t?.closest('[data-card]') as HTMLElement | null
      if (cardDiv) {
        const editingId = useEditingStore.getState().editingCardId
        const cardId = cardDiv.getAttribute('data-card')
        if (cardId === editingId) {
          const editorEl = cardDiv.querySelector('[data-card-editor]') as HTMLElement | null
          if (editorEl) editorEl.scrollTop += e.deltaY
          return
        }
        // 非編輯卡:穿透,fall through 到下面的縮放
      }
      // 縮放
      const rect = target.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      // 0.0015 是手感調出來的,不要動
      const factor = Math.exp(-e.deltaY * 0.0015)
      useCameraStore.getState().zoomAt(sx, sy, factor)
    }

    let dragging = false
    let lastX = 0
    let lastY = 0

    const onPointerDown = (e: PointerEvent) => {
      // 左鍵在空白處 = 平移;中鍵任何位置 = 平移(穿透卡片);其餘忽略
      const isLeft = e.button === 0
      const isMiddle = e.button === 1
      if (!isLeft && !isMiddle) return
      if (isLeft) {
        // Shift + 左鍵 = 框選,讓 InfiniteCanvas 接,不啟動平移
        if (e.shiftKey) return
        const t = e.target as Element | null
        // 卡片、link、HUD 內的 button(時光機等)的點擊由它們自己接,不觸發平移
        // 不擋下來會被 setPointerCapture 把後續 pointerup 吃掉,button onClick 不會觸發
        if (
          t?.closest('[data-card]') ||
          t?.closest('[data-link]') ||
          t?.closest('button')
        ) {
          return
        }
      }
      // 阻止瀏覽器中鍵 auto-scroll 預設行為
      if (isMiddle) e.preventDefault()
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
