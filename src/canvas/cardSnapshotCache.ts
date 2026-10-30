// Plan A snapshot cache:
// 卡片掛上 DOM 後拿 html-to-image 拍一張快照存起來,之後 CanvasLayer 用 drawImage,
// 視覺 100% 等於 high tier(因為就是 high tier 的 DOM 拍下來的)。
//
// Cache key 不只 cardId@updatedAt,還含「會影響視覺但不會推 updatedAt」的 color、
// collapsed 狀態 — 不然改卡背景色或摺疊狀態時 medium tier 會用舊快照。
// tagFilter 的 dim 改成繪圖時 globalAlpha,不烤進快照。
//
// LRU(用 Map 順序模擬):上限以「未壓縮位元組」計(width×height×4/張,480×278@dpr1
// ≈ 0.53MB,手動拉高到 1200 的卡 ≈ 2.2MB),預算 256MB;張數上限保留當第二道保險。
// failedKeys 也走 LRU(上限 200),避免無限成長 + 同卡新版本失敗時別卡到舊版重試。
//
// 2026-05-11 持久化(多米要求):
// - setSnapshot 寫入記憶體 cache + 非同步寫到 StorageAdapter
//   (Tauri = fs PNG 檔到 $APPDATA/cardbox/snapshots/<cardId>/;web fallback = Dexie Blob)
// - getSnapshot 同步:記憶體命中直接回;miss 時背景 fire adapter 查詢,目前畫面用
//   markdown fallback 撐著;載入後 decode 成 ImageBitmap 進 cache,通知監聽者
//   (CanvasLayer)排 rAF redraw
// - 同卡新版本進來時舊 record 一併刪(只動單一 cardId 範圍,其他卡完全不影響)
// - 重開 app 後不全量 hydrate(2000 × 300KB = 600MB 太重),lazy 等視口需要才載

import { getStorageAdapter } from '../persistence/db'
import { useSnapshotProgressStore } from './snapshotProgressStore'

// 記憶體 cache:HTMLCanvasElement(新拍的)或 ImageBitmap(從持久層解的),都能丟給 drawImage
export type SnapshotImage = HTMLCanvasElement | ImageBitmap
const cache = new Map<string, SnapshotImage>()
// 2026-05-11 多米要求:snap 預設長存,卡多時 LRU 才淘汰。
// 2026-07-11 M2:上限改以位元組計 — 記憶體裡是未壓縮點陣(不是磁碟 PNG 的 ~300KB),
// 只算張數時 1000 張實際是 0.5-2GB。MAX_SNAPSHOTS 保留當第二道保險。
const MAX_SNAPSHOT_BYTES = 256 * 1024 * 1024
const MAX_SNAPSHOTS = 1000
let cacheBytes = 0
// 未壓縮 RGBA 佔用量估算;HTMLCanvasElement / ImageBitmap 都有 width/height
function snapshotBytes(v: SnapshotImage): number {
  return v.width * v.height * 4
}
const failed = new Map<string, true>()
const MAX_FAILED = 200

// 持久層載入中的 key:同步 getSnapshot 第一次 miss 時開查,中間再被叫不重複查
const inflightDisk = new Set<string>()
// 持久層確認沒有的 key:同步 getSnapshot miss 時就不要再查
const diskMiss = new Set<string>()
const MAX_DISK_MISS = 5000

// 已被計入 HUD「快取進度」的 cardId(避免同張卡的不同 key 版本重複計數)
const countedCardIds = new Set<string>()
function markProgress(cardId: string): void {
  if (countedCardIds.has(cardId)) return
  countedCardIds.add(cardId)
  useSnapshotProgressStore.getState().incDone()
}

// App 啟動時掃 disk 把已存在的 cardId 加進來,讓 HUD 開始就反映「不必重生」的事實
// (F5 不會清 disk,只清記憶體 cache。disk 上的 PNG 都還在,只是 lazy 載入)
export function seedProgressFromDisk(cardIds: Iterable<string>): void {
  for (const id of cardIds) {
    if (countedCardIds.has(id)) continue
    countedCardIds.add(id)
    useSnapshotProgressStore.getState().incDone()
  }
}

// 監聽器:任何 IDB 載入完成、或新 snapshot 進 cache,通知者(CanvasLayer)排 rAF
const loadedListeners = new Set<() => void>()

export function onSnapshotLoaded(cb: () => void): () => void {
  loadedListeners.add(cb)
  return () => {
    loadedListeners.delete(cb)
  }
}

function notifyLoaded(): void {
  loadedListeners.forEach((cb) => cb())
}

function disposeSnapshot(v: SnapshotImage): void {
  if ('close' in v && typeof v.close === 'function') v.close()
}

function deleteCacheKey(key: string): void {
  const old = cache.get(key)
  if (old) {
    cacheBytes -= snapshotBytes(old)
    disposeSnapshot(old)
  }
  cache.delete(key)
}

// 所有 cache.set 都要走這裡,位元組計數才不會漂
function insertCacheKey(key: string, v: SnapshotImage): void {
  deleteCacheKey(key)
  cache.set(key, v)
  cacheBytes += snapshotBytes(v)
  trimCache()
}

function trimCache(): void {
  while (cacheBytes > MAX_SNAPSHOT_BYTES || cache.size > MAX_SNAPSHOTS) {
    const oldest = cache.keys().next().value
    if (!oldest) return
    deleteCacheKey(oldest)
  }
}

export interface SnapKey {
  cardId: string
  updatedAt: number
  color: string | null
  collapsed: boolean
  width: number
  height: number
}

// 卡片「長相」的版本號。快照存在磁碟上、跨啟動沿用,而 key 只認卡片自己的欄位,
// 改了卡片 CSS(字級、圓角、陰影)時沒編輯過的卡會一直用舊樣式的快照。
// 改卡片外觀時把這個數字 +1,所有卡就會在遠景重拍一次;舊檔在新快照寫入時
// 由 deleteSnapshotsByCardExcept 順手清掉。
// s2 = 2026-10-30 卡片字級折衷版 + 圓角 14(多米核准動此檔)
// s3 = 2026-10-31 筆記卡三格版位 + 第一格色帶
// s4 = 2026-10-31 筆記卡原文格平鋪(A 版)、第一格收緊
const CARD_STYLE_VERSION = 's4'

function keyOf(k: SnapKey): string {
  return `${k.cardId}@${k.updatedAt}@${k.color ?? ''}@${k.collapsed ? 'c' : 'x'}@${Math.round(k.width)}x${Math.round(k.height)}@${CARD_STYLE_VERSION}`
}

export function getSnapshot(k: SnapKey): SnapshotImage | null {
  const key = keyOf(k)
  const v = cache.get(key)
  if (v) {
    cache.delete(key)
    cache.set(key, v)
    return v
  }
  // 記憶體 miss:這個 key 還沒查過持久層 → 背景啟動查詢;查過 confirmed miss → 不再查
  if (!diskMiss.has(key) && !inflightDisk.has(key)) {
    inflightDisk.add(key)
    loadFromDisk(key).catch((err) => {
      console.warn('[snapshot] disk load failed', key, err)
      inflightDisk.delete(key)
    })
  }
  return null
}

async function loadFromDisk(key: string): Promise<void> {
  try {
    const adapter = await getStorageAdapter()
    const blob = await adapter.getSnapshot(key)
    if (!blob) {
      diskMiss.add(key)
      if (diskMiss.size > MAX_DISK_MISS) {
        const oldest = diskMiss.values().next().value
        if (oldest) diskMiss.delete(oldest)
      }
      return
    }
    // 二次檢查:同步邏輯可能在 disk IO 期間已經塞了新 snapshot,別覆蓋
    if (cache.has(key)) return
    const bitmap = await createImageBitmap(blob)
    if (cache.has(key)) {
      bitmap.close()
      return
    }
    insertCacheKey(key, bitmap)
    // key 一定有 `cardId@` 前綴
    const at = key.indexOf('@')
    if (at > 0) markProgress(key.slice(0, at))
    notifyLoaded()
    // 不在這裡刪同卡舊 record:那是 setSnapshot 寫入新版本時的責任,
    // 讀路徑不能根據單一 key 就 assume 它是「最新版本」
  } finally {
    inflightDisk.delete(key)
  }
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
    if (oldKey.startsWith(prefix) && oldKey !== key) deleteCacheKey(oldKey)
  }
  // 同卡先前的失敗也清掉:這次成功了,別卡住未來 key 變化後的重試
  for (const oldKey of Array.from(failed.keys())) {
    if (oldKey.startsWith(prefix)) failed.delete(oldKey)
  }
  // 同卡先前在 diskMiss 也清掉(舊版本可能 confirmed 沒,新版本未必沒)
  for (const oldKey of Array.from(diskMiss)) {
    if (oldKey.startsWith(prefix)) diskMiss.delete(oldKey)
  }
  insertCacheKey(key, canvas)
  markProgress(k.cardId)
  // 通知 CanvasLayer 排 rAF 重畫 + 通知 SnapshotPreloader 推進下一張
  notifyLoaded()
  // 非同步寫進持久層:不卡住主執行緒,失敗也只是少一份持久化,記憶體 cache 仍生效
  void persistToDisk(key, k.cardId, canvas)
}

async function persistToDisk(key: string, cardId: string, canvas: HTMLCanvasElement): Promise<void> {
  try {
    const blob = await canvasToBlob(canvas)
    if (!blob) return
    const adapter = await getStorageAdapter()
    // 同卡所有舊版本 record 先刪(只動這張卡的範圍,其他卡完全不影響)
    await adapter.deleteSnapshotsByCardExcept(cardId, key)
    await adapter.putSnapshot(key, cardId, blob)
  } catch (err) {
    console.warn('[snapshot] persist failed', key, err)
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png')
  })
}

function markFailed(key: string): void {
  failed.set(key, true)
  if (failed.size > MAX_FAILED) {
    const oldest = failed.keys().next().value
    if (oldest) failed.delete(oldest)
  }
}

export function clearSnapshots(): void {
  cache.forEach(disposeSnapshot)
  cache.clear()
  cacheBytes = 0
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
