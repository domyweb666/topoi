import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useCardStore } from '../store/cardStore'
import type { Card } from '../store/cardStore'
import { MarkdownView } from './MarkdownView'
import { autoFitResize } from './autoFitResize'
import { getCardScroll, saveCardScroll } from './cardScrollMemory'
import { sourceScrollKey } from './editor/useSplitLayout'
import { cardLayout } from './cardLayout'
import { blocksSpan, cardChromeH, splitCardHeight } from './splitHeight'

// 預覽也照三格算卡高(2026-11-02 多米):以前只有編輯中(useEditorAutoFit)會貼合,
// 卡高比三格加起來矮的舊卡(11-02 字級放大後幾乎每張都是),預覽時第二格被壓到最小 44,
// 點進去編輯一次才對齊。量法跟編輯中同一套(splitHeight.ts),進出編輯卡高不會跳。
// 只在內容、metadata 變了或標題格換行時重算;拖下緣時卡高跟格子一起走,算出來本來就一樣
function usePreviewAutoFit(card: Card, ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const root = ref.current
    const cardEl = root?.closest<HTMLElement>('[data-card]')
    const title = root?.querySelector<HTMLElement>(':scope > .cardbox-split-title')
    if (!root || !cardEl || !title) return
    const plain = cardLayout(card) === 'titled'
    // 標題帶卡拉過上下緣就尊重手動高度(同編輯中);有第三格的卡,卡高就是三格加起來
    if (plain && card.metadata.manualHeight) return
    const fit = () => {
      const notes = root.querySelector<HTMLElement>(':scope > .cardbox-split-notes')
      const collapsed = root.querySelector<HTMLElement>(':scope > .cardbox-source:not([open])')
      // 80 = 編輯中 AUTOFIT_MIN_H,兩邊夾一樣的下限
      const natural = Math.max(
        80,
        cardChromeH(cardEl) +
          splitCardHeight(card.id, {
            titleH: title.offsetHeight,
            notesH: blocksSpan(notes ? (Array.from(notes.children) as HTMLElement[]) : []),
            plain,
            collapsedBarH: collapsed ? collapsed.offsetHeight : null,
          }),
      )
      const cur = useCardStore.getState().placements.get(card.id)
      if (!cur || Math.abs(cur.height - natural) <= 1) return
      autoFitResize(card.id, natural)
    }
    fit()
    // 字型晚載入、卡片變寬變窄時標題會換行,標題格一變就重算
    const ro = new ResizeObserver(fit)
    ro.observe(title)
    // 頁腳出現或消失(加第一條連結、拿掉最後一個標籤)是卡片的直屬子節點變了,不在 Card 物件上,
    // effect 不會重跑;只看直屬子節點,不看 subtree,打字不會叫到這裡
    const mo = new MutationObserver(fit)
    mo.observe(cardEl, { childList: true })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [card, ref])
}

// 筆記卡沒在編輯時的樣子:跟編輯中一樣分成標題 / 筆記 / 原文三格,
// 筆記與原文各自停在剛剛捲到的地方(多米 2026-10-31 第三輪:編輯前後要一樣)。
//
// 一般卡的預覽不能捲、用 translateY 假裝停在原位;這裡兩格是真的捲動框,
// 滾輪靠 data-scroll-region 由白板手勢轉交進來(預覽內容是 pointer-events:none)。
// 在這裡捲過的位置也寫回記憶,進編輯時接著用。
export function SplitCardBody({ card }: { card: Card }) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const notes = root.querySelector<HTMLElement>('.cardbox-split-notes')
    // 第三格:原文內文,或問題集卡的問題清單(2026-11-01),捲動位置共用同一把 key
    const source = root.querySelector<HTMLElement>('.cardbox-source-body, .cardbox-qa-list')
    const srcKey = sourceScrollKey(card.id)
    if (notes) notes.scrollTop = getCardScroll(card.id)
    if (source) source.scrollTop = getCardScroll(srcKey)
    const onNotes = () => notes && saveCardScroll(card.id, notes.scrollTop)
    const onSource = () => source && saveCardScroll(srcKey, source.scrollTop)
    notes?.addEventListener('scroll', onNotes, { passive: true })
    source?.addEventListener('scroll', onSource, { passive: true })
    return () => {
      notes?.removeEventListener('scroll', onNotes)
      source?.removeEventListener('scroll', onSource)
    }
  }, [card.id, card.md])

  usePreviewAutoFit(card, ref)

  return (
    <div
      ref={ref}
      className={'cardbox-card-body is-split-preview' + (cardLayout(card) === 'qa' ? ' is-qa-preview' : '')}
    >
      <MarkdownView md={card.md} split />
    </div>
  )
}
