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

    // 滾輪 zoom 也走 rAF 合併:trackpad 一段手勢瞬間爆 60+ event,
    // 一張幾百張卡時每次都 zoomAt 會把整個 store 訂閱鏈拉爆。
    // 多次 event 之間累積 factor(乘法),anchor 用最新 event 座標。
    let pendingFactor = 1
    let pendingAnchorX = 0
    let pendingAnchorY = 0
    let zoomRafId: number | null = null
    const flushZoom = () => {
      zoomRafId = null
      if (pendingFactor === 1) return
      const f = pendingFactor
      const ax = pendingAnchorX
      const ay = pendingAnchorY
      pendingFactor = 1
      useCameraStore.getState().zoomAt(ax, ay, f)
    }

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
      // 縮放(rAF 合併)
      const rect = target.getBoundingClientRect()
      pendingAnchorX = e.clientX - rect.left
      pendingAnchorY = e.clientY - rect.top
      // 0.0015 是手感調出來的,不要動
      pendingFactor *= Math.exp(-e.deltaY * 0.0015)
      if (zoomRafId === null) zoomRafId = requestAnimationFrame(flushZoom)
    }

    let dragging = false
    let lastX = 0
    let lastY = 0
    // 累積本幀的位移,rAF 才真正套用到 cameraStore。
    // 之前每個 pointermove(120Hz)直接 panBy → cameraStore 訂閱鏈整片炸開
    // (InfiniteCanvas / CanvasLayer / Minimap / SectionRenderer 全部 re-render),
    // 1000+ 卡時可感頓挫。
    let pendingDx = 0
    let pendingDy = 0
    let rafId: number | null = null
    const flushPan = () => {
      rafId = null
      if (pendingDx === 0 && pendingDy === 0) return
      const dx = pendingDx
      const dy = pendingDy
      pendingDx = 0
      pendingDy = 0
      useCameraStore.getState().panBy(dx, dy)
    }

    const onPointerDown = (e: PointerEvent) => {
      // Heptabase 風:中鍵 = 平移;左鍵不平移(空白左鍵 = 框選由 InfiniteCanvas 接)
      const isMiddle = e.button === 1
      if (!isMiddle) return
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
      pendingDx += e.clientX - lastX
      pendingDy += e.clientY - lastY
      lastX = e.clientX
      lastY = e.clientY
      if (rafId === null) rafId = requestAnimationFrame(flushPan)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (!dragging) return
      dragging = false
      target.releasePointerCapture(e.pointerId)
      // 放開前 flush 累積的位移(避免最後一格被吃掉)
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
        flushPan()
      }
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
      if (rafId !== null) cancelAnimationFrame(rafId)
      if (zoomRafId !== null) cancelAnimationFrame(zoomRafId)
    }
  }, [target])

  return isPanning
}
