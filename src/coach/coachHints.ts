// 聚光燈提示的資料(規格:.uiux-win/07-首次體驗/聚光燈提示規格.md)。
// 新增或調整提示只改這個陣列;什麼時候出現寫在 coachTriggers.ts。

export type CoachHint = {
  id: string
  // 找目標用的 CSS selector。src/canvas/ 的元件不加屬性,要照它們就用現有的 class
  selector: string
  title: string
  body: string
  // 洞比目標外擴多少、洞的圓角(px)。圓形按鈕給 999
  holePadding?: number
  holeRadius?: number
}

export const COACH_HINTS: readonly CoachHint[] = [
  {
    id: 'link.drag',
    selector: '[data-coach="link.drag"]',
    title: '把兩張卡連起來',
    body: '按住這顆鈕,拖到另一張卡上放開。連線多的卡外框會變粗。',
  },
  {
    id: 'search.semantic',
    selector: '[data-coach="search.semantic"]',
    title: '用意思找卡',
    body: '按這裡開啟語意搜尋,用詞不同、意思相近的卡會列在「意思接近」。第一次要下載約 110MB 的模型。',
  },
  {
    id: 'timemachine.try',
    selector: '[data-coach="timemachine.try"]',
    title: '翻一張舊卡',
    body: '有些卡你一個月沒碰了。按這裡隨機翻一張出來看看。',
  },
  {
    id: 'ai.privacy',
    selector: '[data-coach="ai.privacy"]',
    title: '卡片不會自己送出去',
    body: '只有按送出時,問題和相關的卡片內容才會送給 AI。要換 AI,到設定的「AI 供應商」。',
  },
]

export function findHint(id: string | null): CoachHint | null {
  if (id === null) return null
  return COACH_HINTS.find((h) => h.id === id) ?? null
}
