import { useEffect } from 'react'
import type { RefObject } from 'react'
import { Editor, Transforms } from 'slate'
import type { BaseEditor } from 'slate'
import { ReactEditor } from 'slate-react'
import type { HistoryEditor } from 'slate-history'
import { useCardStore } from '../../store/cardStore'
import { useEditingStore } from '../../store/editingStore'

// CardEditor 實際用的 editor 是 withMarkdownShortcuts(withHistory(withReact(...)))
// — 同時是 ReactEditor 與 HistoryEditor。Transforms / Editor 需要完整交集型別才不報錯。
type FullEditor = BaseEditor & ReactEditor & HistoryEditor

// 自動貼合高度的上下限。編輯器不再內部捲動(overflow:hidden),所以上限拉高,
// 讓卡片跟著內容一路長高(Heptabase 模式);上限只是防呆,避免異常內容撐出天文數字。
const AUTOFIT_MIN_H = 80
const AUTOFIT_MAX_H = 20000
// 有原文區的筆記卡改走「上下兩格」版位(2026-10-31 多米):卡片本身是一扇固定
// 大小的窗,標題釘在上面、原文面板釘在下面,中間的筆記自己捲。所以高度要封頂 ——
// 不封頂的話卡片會一路長高把原文面板推到視線外,兩格就同時看不到了。
export const SPLIT_CARD_MAX_H = 720
// .cardbox-card-editor 的上下 padding(20 + 24),量內容高時要加回去
const EDITOR_PAD_V = 44
// 底部緩衝:Chromium 對 contenteditable 捲動容器的 scrollHeight 會比實際
// 內容(editable.offsetHeight + padding)多回報約 10px(非真實內容,沒有東西在那)。
// 不補的話 overflow:hidden 下 clientHeight 會略小於 scrollHeight,雖不裁到內容但不乾淨。
// 加一點緩衝讓 clientHeight ≥ scrollHeight 恆成立,順便當編輯器底部留白(對齊 Heptabase 手感)。
const EDITOR_BOTTOM_SLACK = 16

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
          Transforms.select(editor, Editor.end(editor, []))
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
      if (useCardStore.getState().cards.get(cardId)?.metadata.manualHeight) return
      const toolbar = cardEl?.querySelector<HTMLElement>('.cardbox-card-toolbar')
      const toolbarH = toolbar?.offsetHeight ?? 0
      const newH = Math.max(
        AUTOFIT_MIN_H,
        Math.min(
          maxHeight,
          toolbarH + EDITOR_PAD_V + EDITOR_BOTTOM_SLACK + editable.offsetHeight,
        ),
      )
      const cur = useCardStore.getState().placements.get(cardId)
      if (!cur || Math.abs(cur.height - newH) <= 1) return
      useCardStore.getState().resizePlacement(cardId, cur.width, newH)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(editable)
    fit() // 進編輯先量一次,把預設 320 高縮到實際內容
    return () => ro.disconnect()
  }, [cardId, wrapperRef, maxHeight])
}
