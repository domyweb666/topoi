import { useEffect } from 'react'
import type { RefObject } from 'react'
import { getCardScroll, saveCardScroll } from '../cardScrollMemory'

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
// 量兩個數字寫進 CSS 變數,版位本身全在 CSS(App.css 的三格段落):
//  --split-title-h :第一格(標題)多高 —— 長標題會折行
//  --split-notes-h :第二格的筆記「內容」多高 —— 筆記短時,第二格只佔內容那麼高,
//                    原文格往上長、把剩下的空間補滿,中間不會空一大塊(多米第三輪)
// 打字不會改變任何框的大小(第二格是固定高的捲動框),所以靠 MutationObserver 重量。
const NOTES_PAD = 24 // 第二格上下內距(App.css:10px + 14px)
const NOTES_MIN = 44 // 一條筆記都沒有時,至少留一行讓游標放得進去

// 第三格的 wrap:原文區,或問題集卡的問題模組(2026-11-01)
function isPaneWrap(el: Element): boolean {
  return el.querySelector(':scope > .cardbox-source, :scope > .cardbox-qa') !== null
}

export function useSplitMeasure(
  wrapperRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper || !enabled) return
    const editable = wrapper.querySelector<HTMLElement>('[contenteditable="true"]')
    if (!editable) return

    const measure = () => {
      const kids = Array.from(editable.children) as HTMLElement[]
      const title = kids[0]
      if (title) wrapper.style.setProperty('--split-title-h', `${title.offsetHeight}px`)
      // 筆記 = 標題與原文以外的頂層 block。offsetTop 不受捲動影響,
      // 頭尾相減就是內容高(兩端的 margin 用內距常數一起涵蓋)
      const notes = kids.slice(1).filter((k) => !isPaneWrap(k))
      let h = 0
      if (notes.length > 0) {
        const first = notes[0]
        const last = notes[notes.length - 1]
        h = last.offsetTop + last.offsetHeight - first.offsetTop
      }
      wrapper.style.setProperty('--split-notes-h', `${Math.max(NOTES_MIN, h + NOTES_PAD)}px`)
    }

    const ro = new ResizeObserver(measure)
    ro.observe(editable)
    const mo = new MutationObserver(measure)
    mo.observe(editable, { childList: true, subtree: true, characterData: true })
    measure()
    return () => {
      ro.disconnect()
      mo.disconnect()
      wrapper.style.removeProperty('--split-title-h')
      wrapper.style.removeProperty('--split-notes-h')
    }
  }, [wrapperRef, enabled])
}

// 原文格的捲動位置也記住(筆記格走 useCardScrollMemory),
// 預覽時兩格各自停在剛剛讀到的地方,進出編輯畫面一樣
export function useSourceScrollMemory(
  cardId: string,
  wrapperRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper || !enabled) return
    const body = wrapper.querySelector<HTMLElement>('.cardbox-source-body, .cardbox-qa-list')
    if (!body) return
    const key = sourceScrollKey(cardId)
    const saved = getCardScroll(key)
    if (saved > 0) body.scrollTop = saved
    const onScroll = () => saveCardScroll(key, body.scrollTop)
    body.addEventListener('scroll', onScroll, { passive: true })
    return () => body.removeEventListener('scroll', onScroll)
  }, [cardId, wrapperRef, enabled])
}

// CardEditor 的單一入口(那個檔貼著 400 行上限,三格相關的 hook 收在這裡一次叫)
export function useSplitPanes(
  cardId: string,
  wrapperRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useSplitMeasure(wrapperRef, enabled)
  useSourceScrollMemory(cardId, wrapperRef, enabled)
}

export function sourceScrollKey(cardId: string): string {
  return `${cardId}:source`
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
  const pane = el.closest<HTMLElement>('.cardbox-source-body, .cardbox-qa-list') ?? editable
  let rect = domRange.getBoundingClientRect()
  // 空行上的游標拿不到矩形(全是 0),退回用所在元素
  if (rect.height === 0 && rect.top === 0) rect = el.getBoundingClientRect()
  const box = pane.getBoundingClientRect()
  const margin = 12
  if (rect.bottom > box.bottom - margin) pane.scrollTop += rect.bottom - box.bottom + margin
  else if (rect.top < box.top + margin) pane.scrollTop -= box.top - rect.top + margin
}
