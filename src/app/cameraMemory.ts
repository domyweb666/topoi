import { useCameraStore, type Camera } from '../store/cameraStore'
import { fitCameraToAllCards } from './canvasNav'

// 相機記憶(2026-10-31):開機回到上次停的地方;沒有記錄(第一次、或 WebView 資料被清)
// 才用 fitCameraToAllCards 把整個白板對進視口。
// 實機驗證發現 50 張卡、三個群組的白板,開機對齊整板是 8% 的鳥瞰,卡片都讀不到;
// 使用者要的是「我昨天看到哪就從哪繼續」,鳥瞰留給 minimap 與縮放。
// 存 localStorage 不存 index.json:相機是這台機器的視角,不是筆記資料,丟了也不心疼。

const KEY = 'cardbox.camera'
const MIN_ZOOM = 0.05
const MAX_ZOOM = 4

export function parseStoredCamera(raw: string | null): Camera | null {
  if (!raw) return null
  try {
    const v: unknown = JSON.parse(raw)
    if (typeof v !== 'object' || v === null) return null
    const { x, y, zoom } = v as Record<string, unknown>
    if (typeof x !== 'number' || typeof y !== 'number' || typeof zoom !== 'number') return null
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(zoom)) return null
    if (zoom < MIN_ZOOM || zoom > MAX_ZOOM) return null
    return { x, y, zoom }
  } catch {
    return null
  }
}

export function restoreOrFitCamera(): 'restored' | 'fitted' {
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(KEY)
  } catch {
    // localStorage 被禁用:當成第一次
  }
  const cam = parseStoredCamera(raw)
  if (cam) {
    useCameraStore.getState().setCamera(cam)
    return 'restored'
  }
  fitCameraToAllCards()
  return 'fitted'
}

// 平移縮放每幀都在改 camera,localStorage 是同步 IO,照 uiStore 的做法 debounce 再落盤
export function installCameraMemory(): () => void {
  let timer: number | null = null
  const unsub = useCameraStore.subscribe((s) => {
    if (timer !== null) window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      timer = null
      try {
        window.localStorage.setItem(KEY, JSON.stringify({ x: s.x, y: s.y, zoom: s.zoom }))
      } catch {
        // 滿了或被禁用:下次開機就用對齊整板
      }
    }, 300)
  })
  return () => {
    if (timer !== null) window.clearTimeout(timer)
    unsub()
  }
}
