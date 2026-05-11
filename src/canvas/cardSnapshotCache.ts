// Plan A snapshot cache:
// 卡片掛上 DOM 後拿 html-to-image 拍一張快照存起來,之後 CanvasLayer 用 drawImage,
// 視覺 100% 等於 high tier(因為就是 high tier 的 DOM 拍下來的)。
//
// Cache key 不只 cardId@updatedAt,還含「會影響視覺但不會推 updatedAt」的 color、
// collapsed 狀態 — 不然改卡背景色或摺疊狀態時 medium tier 會用舊快照。
// tagFilter 的 dim 改成繪圖時 globalAlpha,不烤進快照。
//
// LRU(用 Map 順序模擬):500 張 ~ 280×320 × 4 × 2² ≈ 280MB(dpr=2 上限),可接受。
// failedKeys 也走 LRU(上限 200),避免無限成長 + 同卡新版本失敗時別卡到舊版重試。

const cache = new Map<string, HTMLCanvasElement>()
// 2026-05-11 多米要求:snap 預設長存,卡多時 LRU 才淘汰。2000 張 × ~300KB ≈ 600MB 上限,可接受
const MAX_SNAPSHOTS = 2000
const failed = new Map<string, true>()
const MAX_FAILED = 200

export interface SnapKey {
  cardId: string
  updatedAt: number
  color: string | null
  collapsed: boolean
  width: number
  height: number
}

function keyOf(k: SnapKey): string {
  return `${k.cardId}@${k.updatedAt}@${k.color ?? ''}@${k.collapsed ? 'c' : 'x'}@${Math.round(k.width)}x${Math.round(k.height)}`
}

export function getSnapshot(k: SnapKey): HTMLCanvasElement | null {
  const key = keyOf(k)
  const v = cache.get(key)
  if (v) {
    cache.delete(key)
    cache.set(key, v)
    return v
  }
  return null
}

export function hasSnapshot(k: SnapKey): boolean {
  return cache.has(keyOf(k))
}

export function hasFailed(k: SnapKey): boolean {
  return failed.has(keyOf(k))
}

export function setSnapshot(k: SnapKey, canvas: HTMLCanvasElement): void {
  const key = keyOf(k)
  if (canvas.width === 0 || canvas.height === 0) {
    console.warn('[snapshot] reject empty canvas for', k.cardId)
    markFailed(key)
    return
  }
  if (isCanvasTransparent(canvas)) {
    console.warn('[snapshot] reject transparent canvas for', k.cardId)
    markFailed(key)
    return
  }
  // 同 cardId 的舊版本(任何 updatedAt/color/collapsed 組合)全清掉
  const prefix = `${k.cardId}@`
  for (const oldKey of Array.from(cache.keys())) {
    if (oldKey.startsWith(prefix) && oldKey !== key) cache.delete(oldKey)
  }
  // 同卡先前的失敗也清掉:這次成功了,別卡住未來 key 變化後的重試
  for (const oldKey of Array.from(failed.keys())) {
    if (oldKey.startsWith(prefix)) failed.delete(oldKey)
  }
  cache.set(key, canvas)
  if (cache.size > MAX_SNAPSHOTS) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
}

function markFailed(key: string): void {
  failed.set(key, true)
  if (failed.size > MAX_FAILED) {
    const oldest = failed.keys().next().value
    if (oldest) failed.delete(oldest)
  }
}

export function clearSnapshots(): void {
  cache.clear()
  failed.clear()
}

function isCanvasTransparent(canvas: HTMLCanvasElement): boolean {
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    const x = Math.floor(canvas.width / 2)
    const y = Math.floor(canvas.height / 2)
    const data = ctx.getImageData(x, y, 1, 1).data
    return data[3] < 10
  } catch {
    return false
  }
}
