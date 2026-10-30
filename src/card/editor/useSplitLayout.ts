import { useEffect } from 'react'
import type { RefObject } from 'react'

// 筆記卡的三格版位(2026-10-31 多米第二輪)
//
//   ┌ 第一格:標題 ───────────┐  固定在上面,不捲
//   ├ 第二格:自己的筆記 ─────┤  自己的捲軸
//   ├ 第三格:原文 ───────────┤  自己的捲軸
//   └─────────────────────────┘
//
// 第一輪用 sticky 做,原文面板是「浮」在筆記上面、筆記從它底下捲過去 ——
// 多米看了說不像三個區塊。這輪改成三格各佔一塊、互不重疊:
// contenteditable 本身是第二格的捲動框,標題與原文兩個 block 用絕對定位
// 拉到捲動框外面(上面與下面),所以捲筆記時它們完全不動。
// 文件結構沒變:一張卡仍是一個 Slate、一份 markdown(CLAUDE.md §3.2)。
//
// 第一格高度跟著標題字數變(長標題會折行),這裡量出來寫進 CSS 變數,
// 第二格再用它算自己的上緣。

export function useSplitTitleHeight(
  wrapperRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper || !enabled) return
    const editable = wrapper.querySelector<HTMLElement>('[contenteditable="true"]')
    if (!editable) return
    let observed: Element | null = null
    const ro = new ResizeObserver(() => {
      if (observed instanceof HTMLElement) {
        wrapper.style.setProperty('--split-title-h', `${observed.offsetHeight}px`)
      }
    })
    // 標題 block 被刪掉或換掉時,第一個子節點會變;跟著換觀察對象
    const watchFirst = () => {
      const first = editable.firstElementChild
      if (first === observed) return
      if (observed) ro.unobserve(observed)
      observed = first
      if (first) ro.observe(first)
    }
    watchFirst()
    const mo = new MutationObserver(watchFirst)
    mo.observe(editable, { childList: true })
    return () => {
      ro.disconnect()
      mo.disconnect()
      wrapper.style.removeProperty('--split-title-h')
    }
  }, [wrapperRef, enabled])
}

// 游標捲進視線:只捲它自己那一格。
// Slate 預設的做法會沿著 DOM 祖先一路找可捲動的框來捲 —— 原文那格在 DOM 上仍是
// contenteditable 的子孫,於是在原文裡打字時,筆記那格也會被捲到底。
// 標題那格不捲(它本來就整個看得到)。
export function scrollCaretWithinPane(_editor: unknown, domRange: globalThis.Range): void {
  const node = domRange.startContainer
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  if (!el) return
  const editable = el.closest<HTMLElement>('[contenteditable="true"]')
  if (!editable) return
  if (editable.firstElementChild?.contains(el)) return
  const pane = el.closest<HTMLElement>('.cardbox-source-body') ?? editable
  let rect = domRange.getBoundingClientRect()
  // 空行上的游標拿不到矩形(全是 0),退回用所在元素
  if (rect.height === 0 && rect.top === 0) rect = el.getBoundingClientRect()
  const box = pane.getBoundingClientRect()
  const margin = 12
  if (rect.bottom > box.bottom - margin) pane.scrollTop += rect.bottom - box.bottom + margin
  else if (rect.top < box.top + margin) pane.scrollTop -= box.top - rect.top + margin
}
