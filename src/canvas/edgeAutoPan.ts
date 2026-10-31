import { useCameraStore } from '../store/cameraStore'
import { visibleRect } from '../app/canvasNav'
import { cancelCameraAnimation } from './cameraAnimation'

// 拖卡、框選到視口邊緣時自動平移(2026-11-01,docs/feel-audit-2026-10-31.md B2)。
// 以前把卡拖到畫面邊緣就只能停在那,要移到遠處得先放開、縮小、再拖。
//
// 游標進到可見白板區(扣掉側欄與工具列)邊緣 EDGE_PX 內就啟動 rAF 迴圈,越貼邊越快,
// 最快每 16ms 推 MAX_PX 個螢幕 px。相機動了之後,被拖的東西要跟著補同樣的世界位移才會
// 一直在游標底下 —— 這個 helper 只管相機,位移補償由呼叫端在 onPan 裡做
// (useCardDrag / useCanvasTierPointer / useBoxSelect 各自的座標模型不同)。
const EDGE_PX = 28
const MAX_PX = 14
const GAIN = 0.6

export type EdgeAutoPan = {
  // 每個 pointermove 餵最新的游標位置
  update: (clientX: number, clientY: number) => void
  stop: () => void
}

function speed(dist: number): number {
  if (dist >= EDGE_PX) return 0
  return Math.min(MAX_PX, (EDGE_PX - dist) * GAIN)
}

// onPan(dx, dy):相機這一幀往哪移了幾個螢幕 px(camera.panBy 的參數)
export function startEdgeAutoPan(onPan: (dx: number, dy: number) => void): EdgeAutoPan {
  let px = Number.NaN
  let py = Number.NaN
  let rafId: number | null = null
  let lastT = 0
  const step = (now: number) => {
    rafId = null
    if (Number.isNaN(px)) return
    const r = visibleRect()
    // 游標跑出可見區(側欄上方、視窗外)也算貼邊:距離取負就是最快
    const vx = speed(px - r.left) - speed(r.left + r.width - px)
    const vy = speed(py - r.top) - speed(r.top + r.height - py)
    if (vx === 0 && vy === 0) {
      lastT = 0
      return
    }
    // 時間基準,不吃螢幕更新率(180Hz 一幀只推 60Hz 的三分之一)
    const dt = lastT === 0 ? 16 : Math.min(64, now - lastT)
    lastT = now
    const k = dt / 16
    // vx:貼左邊為正、貼右邊為負。貼右邊要看到右邊的內容 → 世界往左捲 → 相機 x 減少,
    // 所以相機位移跟 vx 同號
    const dx = vx * k
    const dy = vy * k
    cancelCameraAnimation()
    useCameraStore.getState().panBy(dx, dy)
    onPan(dx, dy)
    rafId = requestAnimationFrame(step)
  }
  return {
    update: (x, y) => {
      px = x
      py = y
      if (rafId === null) rafId = requestAnimationFrame(step)
    },
    stop: () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      rafId = null
      px = Number.NaN
      py = Number.NaN
    },
  }
}
