import { useEffect } from 'react'
import type { RefObject } from 'react'
import { Editor, Transforms } from 'slate'
import type { BaseEditor } from 'slate'
import { ReactEditor } from 'slate-react'
import type { HistoryEditor } from 'slate-history'
import { useCardStore } from '../../store/cardStore'

// CardEditor 實際用的 editor 是 withMarkdownShortcuts(withHistory(withReact(...)))
// — 同時是 ReactEditor 與 HistoryEditor。Transforms / Editor 需要完整交集型別才不報錯。
type FullEditor = BaseEditor & ReactEditor & HistoryEditor

// 自動貼合高度的上下限。超過上限就讓編輯器內部捲動,不再無限長高。
const AUTOFIT_MIN_H = 80
const AUTOFIT_MAX_H = 1200
// .cardbox-card-editor 的上下 padding(20 + 24),量內容高時要加回去
const EDITOR_PAD_V = 44

// 進編輯立即把游標放進去:Slate 的 autoFocus 在剛掛載時常常沒真的 place caret,
// 導致新卡看得到 placeholder 卻打不進字。明確 focus 一次;只有在還沒有 selection
// (新卡 / 雙擊既有卡時 caret 尚未落點)才把游標移到文末,不覆蓋使用者真的點到的位置。
export function useEditorAutoFocus(editor: FullEditor) {
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        ReactEditor.focus(editor)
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
export function useEditorAutoFit(cardId: string, wrapperRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const editable = wrapper.querySelector<HTMLElement>('[contenteditable="true"]')
    if (!editable) return
    const cardEl = wrapper.closest<HTMLElement>('[data-card]')
    const fit = () => {
      const toolbar = cardEl?.querySelector<HTMLElement>('.cardbox-card-toolbar')
      const toolbarH = toolbar?.offsetHeight ?? 0
      const newH = Math.max(
        AUTOFIT_MIN_H,
        Math.min(AUTOFIT_MAX_H, toolbarH + EDITOR_PAD_V + editable.offsetHeight),
      )
      const cur = useCardStore.getState().placements.get(cardId)
      if (!cur || Math.abs(cur.height - newH) <= 1) return
      useCardStore.getState().resizePlacement(cardId, cur.width, newH)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(editable)
    fit() // 進編輯先量一次,把預設 320 高縮到實際內容
    return () => ro.disconnect()
  }, [cardId, wrapperRef])
}
