import { useCameraStore } from '../store/cameraStore'

// 平移 / 縮放的 rAF 合併(2026-11-03 從 useGestures 拆出)。
//
// 平移:累積本幀的位移,rAF 才真正套用到 cameraStore。
// 之前每個 pointermove(120Hz)直接 panBy → cameraStore 訂閱鏈整片炸開
// (InfiniteCanvas / CanvasLayer / Minimap / SectionRenderer 全部 re-render),
// 1000+ 卡時可感頓挫。mac 的 wheel 平移與觸控單指平移也共用這條 rAF 通道。
//
// 縮放:滾輪 zoom 也走 rAF 合併:trackpad 一段手勢瞬間爆 60+ event,
// 一張幾百張卡時每次都 zoomAt 會把整個 store 訂閱鏈拉爆。
// 多次 event 之間累積 factor(乘法),anchor 用最新 event 座標。
export type CameraFrameBatch = {
  pan: (dx: number, dy: number) => void
  zoom: (factor: number, anchorX: number, anchorY: number) => void
  // 放開前 flush 累積的位移(避免最後一格被吃掉)
  flushPanNow: () => void
  cancel: () => void
}

export function createCameraFrameBatch(): CameraFrameBatch {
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

  return {
    pan(dx, dy) {
      pendingDx += dx
      pendingDy += dy
      if (rafId === null) rafId = requestAnimationFrame(flushPan)
    },
    zoom(factor, anchorX, anchorY) {
      pendingAnchorX = anchorX
      pendingAnchorY = anchorY
      pendingFactor *= factor
      if (zoomRafId === null) zoomRafId = requestAnimationFrame(flushZoom)
    },
    flushPanNow() {
      if (rafId === null) return
      cancelAnimationFrame(rafId)
      rafId = null
      flushPan()
    },
    cancel() {
      if (rafId !== null) cancelAnimationFrame(rafId)
      if (zoomRafId !== null) cancelAnimationFrame(zoomRafId)
    },
  }
}
