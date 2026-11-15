import { create } from 'zustand'
import { useCardStore } from '../store/cardStore'
import { appToast } from './dialogStore'
import { jumpToCard } from './canvasNav'
import { firstLineTitle } from '../card/firstLineTitle'

// 時光機:隨機冒出一張很久沒動過的舊卡(CLAUDE.md 原罪 2「沒有偶然性」的解方之一)。
//
// 「多久沒看過」需要記錄每張卡的最後瀏覽時間,那要動資料模型(cardStore,要先問);
// 這版先用 updatedAt(最後編輯時間)近似:30 天沒改過的卡裡隨機挑一張。
// 都還不到 30 天(新使用者)就從最舊的那 20% 裡挑,讓按鈕永遠有反應。

// export:聚光燈提示(coachTriggers)用同一個門檻判斷「白板上有沒有舊卡可以翻」
export const STALE_MS = 30 * 24 * 60 * 60 * 1000
const FALLBACK_RATIO = 0.2

// 同一輪不要連續抽到同一張
let lastPicked: string | null = null

export function pickTimeMachineCard(now = Date.now()): string | null {
  const { cards, placements } = useCardStore.getState()
  const onBoard: { id: string; updatedAt: number }[] = []
  cards.forEach((c) => {
    if (placements.has(c.id)) onBoard.push({ id: c.id, updatedAt: c.updatedAt })
  })
  if (onBoard.length === 0) return null

  let pool = onBoard.filter((c) => now - c.updatedAt >= STALE_MS)
  if (pool.length === 0) {
    onBoard.sort((a, b) => a.updatedAt - b.updatedAt)
    pool = onBoard.slice(0, Math.max(1, Math.ceil(onBoard.length * FALLBACK_RATIO)))
  }
  if (pool.length > 1) pool = pool.filter((c) => c.id !== lastPicked)
  const pick = pool[Math.floor(Math.random() * pool.length)]
  lastPicked = pick.id
  return pick.id
}

// 時光機的提示卡(TimeMachineHud 顯示):帶插圖的浮層比一行 toast 更像「翻到一張舊卡」。
// 2026-11-01 多米:要寫出是哪張卡 —— 帶標題,點提示卡可以再跳回那張卡。
// nonce 讓連按時就算抽到相同天數也會重新計時。
export type TimeMachineNotice = { cardId: string; title: string; days: number | null; nonce: number }
export const useTimeMachineNotice = create<{ notice: TimeMachineNotice | null; clear: () => void }>(
  (set) => ({ notice: null, clear: () => set({ notice: null }) }),
)

export function openTimeMachine(): void {
  const id = pickTimeMachineCard()
  if (!id) {
    appToast('白板上還沒有卡片')
    return
  }
  const card = useCardStore.getState().cards.get(id)
  jumpToCard(id, true)
  const days = card ? Math.floor((Date.now() - card.updatedAt) / (24 * 60 * 60 * 1000)) : 0
  const title = card ? firstLineTitle(card.md) || '無標題卡片' : '無標題卡片'
  useTimeMachineNotice.setState({
    notice: { cardId: id, title, days: days >= 1 ? days : null, nonce: Date.now() },
  })
}
