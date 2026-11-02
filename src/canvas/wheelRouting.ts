import { isMac } from '../app/platform'
import { useUiStore } from '../store/uiStore'

// 滾輪事件該交給誰:白板平移、白板縮放,還是卡內的捲動區(2026-11-03 從 useGestures 拆出)

// 無修飾鍵的 wheel 是「平移」還是「縮放」(2026-11-01 A5)。
// 以前只有 mac 把它當平移;Windows 筆電的精準觸控板雙指一滑是縮放,跟 Windows 上每個 app 的
// 慣例相反。改成看事件本身:滑鼠滾輪一格在 Chromium 是 wheelDeltaY = ±120 的倍數(或非像素模式),
// 觸控板是任意小數、常帶 deltaX。平滑滾輪的滑鼠(自由滾動模式)會被當成觸控板,
// 設定頁的「滾輪動作」可以強制。mac 維持原樣:無修飾鍵一律平移(系統慣例,滑鼠滾輪也是)
export function wheelIsPan(e: WheelEvent): boolean {
  const mode = useUiStore.getState().wheelMode
  if (mode === 'pan') return true
  if (mode === 'zoom') return false
  if (isMac) return true
  if (e.deltaMode !== 0) return false
  if (e.deltaX !== 0) return true
  // 合成事件(e2e / 探針)的 wheelDeltaY 不是 120 的倍數,用 |deltaY| ≥ 50 補一道:一格是 100,觸控板通常是個位數到二三十
  const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0
  const fromMouse = (legacy !== 0 && legacy % 120 === 0) || Math.abs(e.deltaY) >= 50
  return !fromMouse
}

// 這個方向還有沒有捲動空間;捲到底 / 頂就交棒出去(回到白板縮放 / 平移),不要卡住手感
export const hasScrollRoom = (el: HTMLElement, dy: number): boolean =>
  dy > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop > 1 : el.scrollTop > 1

// 找滑鼠底下「還捲得動」的卡內捲動區(筆記格、原文格)。
// 為什麼用座標命中而不是從 e.target 往上找:預覽狀態的卡片內容是 pointer-events:none
// (滑鼠事件要穿透給畫布手勢),e.target 落在哪一格看不出來,rect 比對不吃 pointer-events,
// 編輯中與預覽兩種狀態共用同一條路。
// scope 是游標底下那張卡(2026-11-01):捲動區一定在它自己的卡裡,只掃那張卡的兩三個框,
// 不必每個 wheel 事件對整個 document 的區塊逐一 getBoundingClientRect;
// 找不到卡才退回全頁掃(保險,行為跟以前一樣)
export function scrollRegionAtPoint(
  scope: ParentNode,
  x: number,
  y: number,
  dy: number,
): HTMLElement | null {
  const regions = scope.querySelectorAll<HTMLElement>('[data-scroll-region]')
  // 由後往前找:DOM 後面的卡通常疊在上面
  for (let i = regions.length - 1; i >= 0; i--) {
    const el = regions[i]
    const r = el.getBoundingClientRect()
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue
    return hasScrollRoom(el, dy) ? el : null
  }
  return null
}
