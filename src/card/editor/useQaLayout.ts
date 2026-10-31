import { useEffect } from 'react'
import type { RefObject } from 'react'

// 問題集卡的模組底色要一路鋪到卡底(多米 2026-10-31 第九輪:這是特殊卡片,
// 模組下面不該露出白的)。編輯中一張卡只有一個 Slate,模組是連續的問題 wrap 拼的,
// 最後一條以下沒東西可以鋪色;而且 contenteditable 不能 min-height:100%
// (auto-fit 量的是它的內容高)。所以改成量「模組從哪裡開始」寫進 --qa-top,
// 外框用漸層在那條線以下鋪模組底色。預覽是 flex,模組 flex:1 就鋪滿,不用量。
export function useQaLayout(wrapperRef: RefObject<HTMLDivElement | null>, enabled: boolean) {
  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper || !enabled) return
    const editable = wrapper.querySelector<HTMLElement>('[contenteditable="true"]')
    if (!editable) return
    const measure = () => {
      const first = editable.querySelector<HTMLElement>(
        ':scope > .cardbox-block-wrap:has(> .cardbox-question)',
      )
      if (!first) {
        wrapper.style.removeProperty('--qa-top')
        return
      }
      const top =
        first.getBoundingClientRect().top - wrapper.getBoundingClientRect().top + wrapper.scrollTop
      wrapper.style.setProperty('--qa-top', `${Math.max(0, Math.round(top))}px`)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(editable)
    const mo = new MutationObserver(measure)
    mo.observe(editable, { childList: true, subtree: true, characterData: true })
    measure()
    return () => {
      ro.disconnect()
      mo.disconnect()
      wrapper.style.removeProperty('--qa-top')
    }
  }, [wrapperRef, enabled])
}
