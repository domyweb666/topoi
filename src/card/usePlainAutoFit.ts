import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import type { Card } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { cardChromeH } from './splitHeight'
import { autoFitResize } from './autoFitResize'

// 平鋪卡(第一行不是標題)預覽時的貼合(2026-12-09 第 3c 期):頁腳那一列出現後把內文擠掉一截,
// 卡片要長到放得下,跟標題帶 / 筆記 / 問題集卡在 DOM 層掛上時的 usePreviewAutoFit 同一個時機。
//
// 只長「被頁腳擠掉的那一截」:差距在一列頁腳(加 2px 誤差)以內才長。平鋪卡以前預覽不貼合,
// 匯入的長卡本來就裁在卡底,不能一掛上就整張撐到內容高;只長不縮,也不跟編輯中的貼合(量法不同)來回拉。
// 手動拉過高度的卡不長(同其他卡)
export function usePlainAutoFit(card: Card, ref: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const body = ref.current
    const cardEl = body?.closest<HTMLElement>('[data-card]')
    if (!body || !cardEl) return
    const fit = () => {
      if (card.metadata.manualHeight) return
      const foot = cardEl.querySelector<HTMLElement>(':scope > .cardbox-card-foot')?.offsetHeight ?? 0
      if (foot === 0) return
      const natural = cardChromeH(cardEl) + body.scrollHeight
      const cur = useCardStore.getState().placements.get(card.id)
      if (!cur) return
      const short = natural - cur.height
      if (short > 1 && short <= foot + 2) autoFitResize(card.id, natural)
    }
    fit()
    // 頁腳出現(加第一條連結)是卡片直屬子節點變了,只看這一層
    const mo = new MutationObserver(fit)
    mo.observe(cardEl, { childList: true })
    return () => mo.disconnect()
  }, [card, ref])
}
