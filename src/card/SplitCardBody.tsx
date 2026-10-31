import { useLayoutEffect, useRef } from 'react'
import type { Card } from '../store/cardStore'
import { MarkdownView } from './MarkdownView'
import { getCardScroll, saveCardScroll } from './cardScrollMemory'
import { sourceScrollKey } from './editor/useSplitLayout'
import { cardLayout } from './cardLayout'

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

  return (
    <div
      ref={ref}
      className={'cardbox-card-body is-split-preview' + (cardLayout(card) === 'qa' ? ' is-qa-preview' : '')}
    >
      <MarkdownView md={card.md} split />
    </div>
  )
}
