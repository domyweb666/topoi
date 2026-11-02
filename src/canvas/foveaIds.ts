import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import type { Camera } from '../store/cameraStore'
import { reducedMotion } from './cameraAnimation'

// LOD 閾值:卡片螢幕寬 < 此值改走 Canvas 2D。見 DECISIONS.md 2026-05-09。
// 完整卡片門檻 30% 時只對窄於 200 設計 px 的卡有效,留著當保險
const LOD_DOM_THRESHOLD_PX = 60

// Foveated rendering(2026-05-11):全域 DOM 上限,離視口中心最近的 N 張才 DOM 渲染,
// 其他降級成 canvas 找路層。2026-11-02 門檻改成 30% 時量過(dom-density.mjs):自然排法一屏約 22 張,
// 卡片擠滿時約 93 張、平移已經掉幀;多米選不加保險,這個上限維持 300,實際上碰不到
const FOVEA_DOM_CAP = 300
// zoom 低於門檻時,所有卡走 canvas 找路層,不給任何 DOM(編輯中那張例外)。
// 2026-05-11:0.5 → 0.4;2026-11-01(G2)加遲滯 0.38 / 0.42;2026-11-01 第 2 期:0.42 → 0.75,遲滯 0.72 / 0.78
// (docs/lod-redesign-2026-11-01.md,理由是 0.75 以下讀不到內文)。
// 2026-11-02 多米:改成設定值(uiStore.fullCardZoom,預設 0.5),要 75% 以下也能直接操作卡片。
// 遲滯照比例上下 7%(50% 時 0.465 / 0.535、30% 時 0.279 / 0.321),一格滾輪 ×1.16 跨得過去,停在交界附近不會來回跳
const HIGH_TIER_BAND = 0.07
let highTier = true
// 換層淡入淡出(2026-11-02 多米:交界要自然過渡)。換層後 TIER_FADE_MS 內,canvas 同時畫找路卡片與
// 完整卡片(cardCanvasNote 的近景畫法,長得跟 DOM 一樣)兩種樣子,一個淡出一個淡入。拉近時 DOM 等淡完才掛
// (computeFoveaIds),掛上去那一幀看不出來;拉遠時 DOM 立刻拿掉,canvas 從完整卡片的樣子接著淡。
// 兩種樣子都由同一張 canvas 在同一幀畫,縮放中也不會像 DOM 疊 canvas 那樣差一幀出現重影
export const TIER_FADE_MS = 200
let flipAt = -Infinity
// 套遲滯後「這個 zoom 整層是不是 DOM 層」。computeFoveaIds 跟 CanvasLayer 都從這裡問:同一幀兩邊各自
// 的 rAF 誰先跑不一定,同一個 zoom 問兩次答案一樣,所以 canvas 畫法跟 DOM 有沒有 mount 永遠同一幀對齊
export function highTierAt(zoom: number): boolean {
  const t = useUiStore.getState().fullCardZoom
  const was = highTier
  if (!highTier && zoom >= t * (1 + HIGH_TIER_BAND)) highTier = true
  else if (highTier && zoom < t * (1 - HIGH_TIER_BAND)) highTier = false
  if (highTier !== was) {
    // 淡到一半又換回來:從目前的混合比例接著淡回去,畫面不跳
    const now = performance.now()
    flipAt = now - Math.max(0, TIER_FADE_MS - (now - flipAt))
  }
  return highTier
}
// 換層淡入淡出的進度:0 = 剛換層、1 = 淡完。Windows 關掉動畫效果時直接是 1
export function tierFadeProgress(now: number): number {
  const p = Math.min(1, (now - flipAt) / TIER_FADE_MS)
  return p >= 1 || reducedMotion() ? 1 : p
}

// Hysteresis(2026-05-11):用「進入半徑」「離開半徑」兩個閾值避免邊界震盪。
// 卡片中心離視口中心:
// - 距離 ≤ enterR → 升 DOM
// - enterR < 距離 ≤ exitR + 上幀已是 DOM → 維持 DOM(sticky)
// - 距離 > exitR → 降 Canvas(白塊)
// 沒這層 hysteresis 時,使用者把卡拖到視口邊緣附近會看到 DOM 抖動 mount/unmount
const ENTER_BUFFER_PX = 200
const EXIT_BUFFER_PX = 600

// 一次(一幀)最多讓幾張新卡進 DOM。mount 一張真實卡片約 4-5ms(React 建 90 個節點 +
// layout + 首次光柵),平移或縮小時一幀同時進三四張就撞 20ms;每幀只放幾張進來,
// 剩下的下一幀再進(呼叫端看到 pending 會再排一幀)。縮放拉遠時卡片會分幾幀陸續出現,
// 180Hz 下無感、60Hz 下也只是幾十 ms 的填入(docs/perf-audit-2026-10-31.md)
//
// 2026-11-01(G3):固定 2 是在 180Hz 螢幕上調的;60Hz 一幀 16ms 可以放四五張。改成照
// 「上一個有 mount 的幀花了多久」調:沒用到半幀就多放一張,超過八成五就少放一張,
// 兩種螢幕都是剛好填滿一幀。幀長由 useCanvasTiers 從連續 rAF 的間隔估
const MOUNT_BUDGET_MIN = 1
const MOUNT_BUDGET_MAX = 6
let mountBudget = 2
export function reportMountFrame(costMs: number, mounted: number, frameMs: number): void {
  if (costMs < frameMs * 0.5 && mounted >= mountBudget) {
    mountBudget = Math.min(MOUNT_BUDGET_MAX, mountBudget + 1)
  } else if (costMs > frameMs * 0.85) {
    mountBudget = Math.max(MOUNT_BUDGET_MIN, mountBudget - 1)
  }
}
// HUD / 探針看目前的預算
export function currentMountBudget(): number {
  return mountBudget
}

// 上幀的 DOM 卡 ID。模組級 cache,跨 hook 呼叫保留(單例 InfiniteCanvas 前提下安全)
let lastCloseIds = new Set<string>()

// 出口結構比較用:上次回傳的 closeIds 陣列 ref。
// 平移時若集合內容沒實際變化(同一組 id),回傳同一個 ref → React 跳過
// closeIds.map(...) 整段 reconcile,DOM 不重新 mount/unmount
// 5000 卡 + cap 300 時這個比較約 ~5µs,但能省下 React 數十次 fiber 比較
let lastReturnedCloseIds: string[] = []
function reuseIfSame(next: string[]): string[] {
  if (next.length !== lastReturnedCloseIds.length) return next
  for (let i = 0; i < next.length; i++) {
    if (next[i] !== lastReturnedCloseIds[i]) return next
  }
  return lastReturnedCloseIds
}

type Args = {
  visibleIds: string[]
  cam: Camera
  effectiveW: number
  sizeH: number
  editingId: string | null
}

// LOD:DOM tier 是疊加層,Canvas 永遠畫全部
// 螢幕寬 ≥ 閾值的卡片才在 DOM 多渲染一份(可編輯、可互動)
// 切換 tier 時 Canvas 色塊已就緒,視覺無空白
// placements 用 getState() 即時取,不訂閱 — 上游 useVisibleIds 已經做過結構性比較,
// 這個 hook 只在 visibleIds / cam 變動時被叫,讀當下的 placements 就夠
export function computeFoveaIds({
  visibleIds,
  cam,
  effectiveW,
  sizeH,
  editingId,
}: Args): { closeIds: string[]; farCount: number; pending: boolean; fresh: number; domTier: boolean } {
  const placements = useCardStore.getState().placements
  // 中景 → 全部走 canvas 找路層,只有編輯中的卡保留 DOM。拉近換層的淡入期間也一樣:canvas 在畫淡入,
  // DOM 等淡完才掛;pending 讓呼叫端每幀再問一次,淡完那一幀就開始掛
  const high = highTierAt(cam.zoom)
  const fadingIn = high && tierFadeProgress(performance.now()) < 1
  if (!high || fadingIn) {
    const closeIds = editingId && visibleIds.includes(editingId) ? [editingId] : []
    lastCloseIds = new Set(closeIds)
    const stable = reuseIfSame(closeIds)
    lastReturnedCloseIds = stable
    return { closeIds: stable, farCount: visibleIds.length - stable.length, pending: fadingIn, fresh: 0, domTier: false }
  }

  // 進/離開半徑(以視口中心為原點的螢幕距離平方)。視口越大,半徑越大
  const halfDiag = Math.sqrt(effectiveW * effectiveW + sizeH * sizeH) / 2
  const enterR = halfDiag + ENTER_BUFFER_PX
  const exitR = halfDiag + EXIT_BUFFER_PX
  const enterR2 = enterR * enterR
  const exitR2 = exitR * exitR

  const fovX = effectiveW / 2
  const fovY = sizeH / 2

  // 一輪掃描:同時做 LOD 閾值、enter/exit 判斷、距離記分
  const scored: { id: string; d2: number }[] = []
  for (const id of visibleIds) {
    const p = placements.get(id)
    if (!p) continue
    if (p.width * cam.zoom < LOD_DOM_THRESHOLD_PX) continue

    const sx = (p.x + p.width / 2) * cam.zoom + cam.x
    const sy = (p.y + p.height / 2) * cam.zoom + cam.y
    const dx = sx - fovX
    const dy = sy - fovY
    const d2 = dx * dx + dy * dy

    if (d2 <= enterR2) {
      scored.push({ id, d2 })
    } else if (lastCloseIds.has(id) && d2 <= exitR2) {
      // 上幀已是 DOM,還沒超出 exit 半徑 → sticky 維持
      scored.push({ id, d2 })
    }
  }

  // Hard cap:超過則照距離前 cap 名取
  const cap = FOVEA_DOM_CAP
  let closeIds: string[]
  if (scored.length <= cap) {
    closeIds = scored.map((s) => s.id)
  } else {
    scored.sort((a, b) => a.d2 - b.d2)
    closeIds = scored.slice(0, cap).map((s) => s.id)
  }

  // 新進來的卡每幀最多放 mountBudget 張(離視口中心近的先),其餘留到下一幀
  let pending = false
  let fresh = 0
  const admitted: string[] = []
  const deferred: { id: string; d2: number }[] = []
  for (const s of scored) {
    if (!closeIds.includes(s.id)) continue
    if (lastCloseIds.has(s.id)) {
      admitted.push(s.id)
    } else {
      deferred.push(s)
    }
  }
  if (deferred.length > mountBudget) {
    deferred.sort((a, b) => a.d2 - b.d2)
    for (const s of deferred) {
      if (fresh < mountBudget) {
        admitted.push(s.id)
        fresh++
      } else {
        pending = true
      }
    }
    closeIds = admitted
  } else {
    fresh = deferred.length
  }

  // editingId 強制保留(編輯期間不能 unmount)
  if (editingId && !closeIds.includes(editingId) && visibleIds.includes(editingId)) {
    closeIds.push(editingId)
  }

  // 結構比較前先排序,讓「同集合不同路徑」(cap 內 vs cap 外)也能命中 reuse
  // closeIds 順序對 React 渲染無語意(用 id 當 key + absolute positioning + z-index store)
  closeIds.sort()

  lastCloseIds = new Set(closeIds)
  const stable = reuseIfSame(closeIds)
  lastReturnedCloseIds = stable
  return { closeIds: stable, farCount: visibleIds.length - stable.length, pending, fresh, domTier: true }
}
