import { clampZoom, crossesUnit, useCameraStore, type Camera } from '../store/cameraStore'

// 鏡頭動畫(2026-11-01,docs/feel-audit-2026-10-31.md A1 / A2)。
//
// 兩種動態共用這一檔,互相取消:
// 1. 飛行(animateCameraTo):搜尋、時光機、卡片庫、側欄、小地圖點一下、縮放鈕、鍵盤縮放,
//    以前九個入口九次瞬移。瞬移跟 CLAUDE.md §6 原罪 1「空間記憶」正好相反,你不知道從哪裡來、
//    往哪裡去,只知道畫面換了。zoom 走對數插值、畫面中心底下那個世界點走直線,曲線用
//    theme-apple.css 的 --ap-spring 那組 bezier,跟 UI 其他動態同一個手感。
// 2. 滾輪平滑(smoothZoomBy):一格滾輪以前在下一幀直接套 14% 的跳變;改成「目標 zoom」
//    每幀朝它逼近,時間常數 50ms,150ms 內走完 95%,連轉三格不會回頭也不會衝過頭。
//    中間幀只有合成(useWorldTransform 在 will-change 期間不重光柵),多出來的幀便宜。
//
// 使用者一有自己的手勢(滾輪、平移、小地圖拖曳)就 cancelCameraAnimation(),動畫立刻讓路。
// prefers-reduced-motion 時全部直接到位。

export type FlightDuration = number | 'auto'
export type FlightOptions = {
  duration?: FlightDuration
  // 「停在原地不動」的螢幕點(預設視窗中心):插值時這一點底下的世界座標走直線
  center?: { x: number; y: number }
}

// cubic-bezier(0.32, 0.72, 0, 1),跟 --ap-spring 一樣
const P1X = 0.32
const P1Y = 0.72
const P2X = 0
const P2Y = 1

function bezier(t: number, p1: number, p2: number): number {
  const mt = 1 - t
  return 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t
}

// 解 x(t) = x 的 t(牛頓法六次夠用),回傳 y(t)
function ease(x: number): number {
  let t = x
  for (let i = 0; i < 6; i++) {
    const err = bezier(t, P1X, P2X) - x
    const slope = 3 * (1 - t) * (1 - t) * P1X + 6 * (1 - t) * t * (P2X - P1X) + 3 * t * t * (1 - P2X)
    if (Math.abs(slope) < 1e-6) break
    t = Math.min(1, Math.max(0, t - err / slope))
  }
  return bezier(t, P1Y, P2Y)
}

export function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

let flightRaf: number | null = null

type Smooth = { target: number; ax: number; ay: number; lastT: number }
let smooth: Smooth | null = null
let smoothRaf: number | null = null
const SMOOTH_TAU_MS = 50

export function cancelCameraFlight(): void {
  if (flightRaf !== null) {
    cancelAnimationFrame(flightRaf)
    flightRaf = null
  }
}

export function cancelSmoothZoom(): void {
  if (smoothRaf !== null) {
    cancelAnimationFrame(smoothRaf)
    smoothRaf = null
  }
  smooth = null
}

export function cancelCameraAnimation(): void {
  cancelCameraFlight()
  cancelSmoothZoom()
}

// 近的 240ms、遠的最多 420ms:看「中心點飛了幾個螢幕 px」加上倍率變化的份
function autoDuration(from: Camera, to: Camera, c: { x: number; y: number }): number {
  const wFromX = (c.x - from.x) / from.zoom
  const wFromY = (c.y - from.y) / from.zoom
  const wToX = (c.x - to.x) / to.zoom
  const wToY = (c.y - to.y) / to.zoom
  const px = Math.hypot(wToX - wFromX, wToY - wFromY) * to.zoom
  const zoomPart = Math.abs(Math.log(to.zoom / from.zoom)) * 120
  return Math.min(420, Math.max(240, 200 + px / 8 + zoomPart))
}

export function animateCameraTo(target: Camera, opts: FlightOptions = {}): void {
  cancelCameraAnimation()
  const store = useCameraStore.getState()
  const from: Camera = { x: store.x, y: store.y, zoom: store.zoom }
  const to: Camera = { x: target.x, y: target.y, zoom: clampZoom(target.zoom) }
  if (from.x === to.x && from.y === to.y && from.zoom === to.zoom) return
  const c = opts.center ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 }
  const wanted = opts.duration ?? 'auto'
  const duration = reducedMotion() ? 0 : wanted === 'auto' ? autoDuration(from, to, c) : wanted
  if (duration <= 0) {
    store.setCamera(to)
    return
  }
  // c 底下那個世界點從哪飛到哪:直線;zoom 走對數,拉遠拉近的速度感才對稱
  const wFromX = (c.x - from.x) / from.zoom
  const wFromY = (c.y - from.y) / from.zoom
  const wToX = (c.x - to.x) / to.zoom
  const wToY = (c.y - to.y) / to.zoom
  const t0 = performance.now()
  const step = (now: number) => {
    flightRaf = null
    const t = Math.min(1, (now - t0) / duration)
    if (t >= 1) {
      useCameraStore.getState().setCamera(to)
      return
    }
    const e = ease(t)
    const zoom = from.zoom * Math.pow(to.zoom / from.zoom, e)
    const wx = wFromX + (wToX - wFromX) * e
    const wy = wFromY + (wToY - wFromY) * e
    useCameraStore.getState().setCamera({ zoom, x: c.x - wx * zoom, y: c.y - wy * zoom })
    flightRaf = requestAnimationFrame(step)
  }
  flightRaf = requestAnimationFrame(step)
}

// 一格滾輪:目標 zoom 乘上 factor,之後每幀朝目標逼近。錨點用最後一個事件的游標位置。
// 100% 磁鐵套在「目標」上:一格跨過 1 就把目標釘在 1;下一格從 1 出發照常離開
export function smoothZoomBy(factor: number, anchorX: number, anchorY: number): void {
  cancelCameraFlight()
  const store = useCameraStore.getState()
  const base = smooth?.target ?? store.zoom
  let target = clampZoom(base * factor)
  if (crossesUnit(base, target)) target = 1
  if (reducedMotion()) {
    smooth = null
    store.zoomAt(anchorX, anchorY, target / store.zoom)
    return
  }
  smooth = { target, ax: anchorX, ay: anchorY, lastT: performance.now() }
  if (smoothRaf === null) smoothRaf = requestAnimationFrame(smoothStep)
}

function smoothStep(now: number): void {
  smoothRaf = null
  const s = smooth
  if (!s) return
  const store = useCameraStore.getState()
  // dt 封頂 64ms:分頁切到背景再回來,第一幀不要一口氣跳到底
  const dt = Math.min(64, Math.max(1, now - s.lastT))
  s.lastT = now
  const ratio = s.target / store.zoom
  if (Math.abs(Math.log(ratio)) < 0.002) {
    store.zoomAt(s.ax, s.ay, ratio)
    smooth = null
    return
  }
  const k = 1 - Math.exp(-dt / SMOOTH_TAU_MS)
  store.zoomAt(s.ax, s.ay, Math.pow(ratio, k))
  smoothRaf = requestAnimationFrame(smoothStep)
}
