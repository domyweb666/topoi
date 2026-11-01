import { useEffect } from 'react'
import type { RefObject } from 'react'
import { Editor, Element as SlateElement, Transforms } from 'slate'
import type { BaseEditor } from 'slate'
import { ReactEditor } from 'slate-react'
import type { HistoryEditor } from 'slate-history'
import { useCardStore } from '../../store/cardStore'
import { useEditingStore } from '../../store/editingStore'
import { useUiStore } from '../../store/uiStore'

// CardEditor 實際用的 editor 是 withMarkdownShortcuts(withHistory(withReact(...)))
// — 同時是 ReactEditor 與 HistoryEditor。Transforms / Editor 需要完整交集型別才不報錯。
type FullEditor = BaseEditor & ReactEditor & HistoryEditor

// 自動貼合高度的上下限。編輯器不再內部捲動(overflow:hidden),所以上限拉高,
// 讓卡片跟著內容一路長高(Heptabase 模式);上限只是防呆,避免異常內容撐出天文數字。
const AUTOFIT_MIN_H = 80
const AUTOFIT_MAX_H = 20000
// .cardbox-card-editor 的上下 padding(20 + 24),量內容高時要加回去
const EDITOR_PAD_V = 44
// 底部緩衝:Chromium 對 contenteditable 捲動容器的 scrollHeight 會比實際
// 內容(editable.offsetHeight + padding)多回報約 10px(非真實內容,沒有東西在那)。
// 不補的話 overflow:hidden 下 clientHeight 會略小於 scrollHeight,雖不裁到內容但不乾淨。
// 加一點緩衝讓 clientHeight ≥ scrollHeight 恆成立,順便當編輯器底部留白(對齊 Heptabase 手感)。
const EDITOR_BOTTOM_SLACK = 16

// 三格版位(見 useSplitLayout)的卡高 = 標題格 + 第二格 + 第三格,三格各有自己的高度
// (2026-11-01 多米:區塊二、區塊三是分開的,拉中間是拉區塊二、拉下緣是拉區塊三,
// 一格變大不擠另一格,卡片跟著長高):
//  - 第二格:拖過中間那條就用拖出來的高(metadata.notesPaneH);沒拖過照筆記內容高,
//    但最多 NOTES_AUTO_MAX,再長就在格子裡捲,卡片不會一路長下去
//  - 第三格:metadata.sourcePaneH(沒有就全域預設);收合時只剩那條標題列
// 不能量 contenteditable:它在三格下是固定高的捲動框,量到的是框不是內容
const SPLIT_NOTES_PAD = 24 // 筆記格上下內距
const SPLIT_COLLAPSED_SRC = 39 // 原文收合後只剩標題列(量不到時的退路,= App.css --split-collapsed-h)
export const NOTES_MIN_H = 44
export const NOTES_AUTO_MAX_H = 480
export const NOTES_MAX_H = 2000

function splitNaturalHeight(cardId: string, wrapper: HTMLElement, editable: HTMLElement): number {
  const kids = Array.from(editable.children) as HTMLElement[]
  // 第三格:原文區或問題模組(2026-11-01),兩者的高度共用 metadata.sourcePaneH
  const isSource = (k: HTMLElement) => k.querySelector(':scope > .cardbox-source, :scope > .cardbox-qa') !== null
  const title = kids[0]
  const notes = kids.slice(1).filter((k) => !isSource(k))
  const titleH = title?.offsetHeight ?? 0
  let notesH = 0
  if (notes.length > 0) {
    const first = notes[0]
    const last = notes[notes.length - 1]
    notesH = last.offsetTop + last.offsetHeight - first.offsetTop
  }
  // 標題帶卡(is-split-plain)沒有第三格:標題格 + 內文就是全部,照內容長高
  if (wrapper.classList.contains('is-split-plain')) return titleH + notesH + SPLIT_NOTES_PAD
  const notesBox =
    notesPaneHeightOf(cardId) ??
    Math.max(NOTES_MIN_H, Math.min(NOTES_AUTO_MAX_H, notesH + SPLIT_NOTES_PAD))
  if (wrapper.classList.contains('is-source-collapsed')) {
    const bar = kids.find(isSource)?.offsetHeight ?? SPLIT_COLLAPSED_SRC
    return titleH + notesBox + bar
  }
  return titleH + notesBox + sourcePaneHeightOf(cardId)
}

// 第二格拖出來的高度。存在 metadata 的擴充欄(CardMetadata 的 index signature),
// 讀的時候自己檢查型別;沒拖過回 null,由內容決定
export function notesPaneHeightOf(cardId: string): number | null {
  const v = useCardStore.getState().cards.get(cardId)?.metadata.notesPaneH
  return typeof v === 'number' && v > 0 ? v : null
}

// 原文格的高度:這張卡自己拖出來的值優先,沒有就用全域預設(跟 CSS 的
// `--cb-source-h` 讀法一致:卡片 inline 變數蓋過 :root 的)
export function sourcePaneHeightOf(cardId: string): number {
  const own = useCardStore.getState().cards.get(cardId)?.metadata.sourcePaneH
  return typeof own === 'number' && own > 0 ? own : useUiStore.getState().sourcePaneH
}

// 把螢幕座標轉成 DOM Range。WebView2 / Chromium 走 caretRangeFromPoint;
// caretPositionFromPoint 是標準版 fallback(Firefox 只有它)。
function caretRangeAtPoint(x: number, y: number): globalThis.Range | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  if (typeof doc.caretRangeFromPoint === 'function') {
    return doc.caretRangeFromPoint(x, y)
  }
  const pos = doc.caretPositionFromPoint?.(x, y)
  if (!pos) return null
  const range = document.createRange()
  range.setStart(pos.offsetNode, pos.offset)
  range.collapse(true)
  return range
}

// 進編輯立即把游標放進去:Slate 的 autoFocus 在剛掛載時常常沒真的 place caret,
// 導致新卡看得到 placeholder 卻打不進字。明確 focus 一次,然後:
// 1. 有 enterPoint(單擊卡片進編輯)→ 游標落在點擊的那個字上(Heptabase 手感)。
//    預覽與編輯共用同一組排版(8802dce 的 WYSIWYG 對齊),所以點擊當下看到的字
//    和編輯器掛載後同座標的字是同一個。
// 2. 沒有 enterPoint 或落點在內容外(padding / 卡片邊框)→ 游標移到文末。
export function useEditorAutoFocus(editor: FullEditor) {
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        ReactEditor.focus(editor)
        const point = useEditingStore.getState().consumeEnterPoint()
        if (point) {
          const domRange = caretRangeAtPoint(point.x, point.y)
          if (domRange) {
            const slateRange = ReactEditor.toSlateRange(editor, domRange, {
              exactMatch: false,
              suppressThrow: true,
            })
            if (slateRange) {
              Transforms.select(editor, slateRange)
              return
            }
          }
        }
        // 剛開的新卡:游標落在標題行末(文件最末在模板的原文區裡面,不該掉進去)
        if (useEditingStore.getState().consumeCaretAtTitle()) {
          Transforms.select(editor, Editor.end(editor, [0]))
          return
        }
        if (!editor.selection) {
          // 筆記卡的文件最末在原文區(問題集卡是問題模組)裡面;沒指定落點時停在第二格最後一行,
          // 不要一進編輯(從搜尋、卡片庫跳過來)就開始在第三格裡打字
          const srcIdx = editor.children.findIndex(
            (n) => SlateElement.isElement(n) && (n.type === 'source' || n.type === 'question-set'),
          )
          Transforms.select(editor, Editor.end(editor, srcIdx > 0 ? [srcIdx - 1] : []))
        }
      } catch {
        // 卡片可能在這一幀被卸載,忽略
      }
    })
    return () => cancelAnimationFrame(id)
  }, [editor])
}

// 自動貼合內容高度(Heptabase):邊打字邊把卡高調到剛好包住內容。
// 量 contenteditable 本身的 offsetHeight(編輯器已移除 minHeight:100%,等於純內容高),
// 不量捲動容器 scrollHeight — 那個會被容器撐住、內容變少時無法縮小。
// 只動 height,寬度從 store 即時讀(尊重同時進行的左右 resize)。不寫 history,避免打字洗版。
export function useEditorAutoFit(
  cardId: string,
  wrapperRef: RefObject<HTMLDivElement | null>,
  maxHeight = AUTOFIT_MAX_H,
) {
  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const editable = wrapper.querySelector<HTMLElement>('[contenteditable="true"]')
    if (!editable) return
    const cardEl = wrapper.closest<HTMLElement>('[data-card]')
    const fit = () => {
      // 使用者拉過上下高度的卡片:尊重手動高度,auto-fit 不再覆蓋。
      const paned = wrapper.classList.contains('is-split') && !wrapper.classList.contains('is-split-plain')
      // 有第三格的卡不看 manualHeight:卡高就是三格加起來,拉上下緣改的也是格子高(useCardResize)
      if (!paned && useCardStore.getState().cards.get(cardId)?.metadata.manualHeight) return
      const toolbar = cardEl?.querySelector<HTMLElement>('.cardbox-card-toolbar')
      const toolbarH = toolbar?.offsetHeight ?? 0
      const natural = wrapper.classList.contains('is-split')
        ? toolbarH + splitNaturalHeight(cardId, wrapper, editable)
        : toolbarH + EDITOR_PAD_V + EDITOR_BOTTOM_SLACK + editable.offsetHeight
      const newH = Math.max(AUTOFIT_MIN_H, Math.min(maxHeight, natural))
      const cur = useCardStore.getState().placements.get(cardId)
      if (!cur || Math.abs(cur.height - newH) <= 1) return
      useCardStore.getState().resizePlacement(cardId, cur.width, newH)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(editable)
    // 三格版位下 contenteditable 是固定高的捲動框,打字不會改變它的大小,
    // ResizeObserver 看不到內容長高 —— 改聽 DOM 變動
    const mo = new MutationObserver(fit)
    mo.observe(editable, { childList: true, subtree: true, characterData: true })
    fit() // 進編輯先量一次,把預設 320 高縮到實際內容
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [cardId, wrapperRef, maxHeight])
}
