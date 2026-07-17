import { useEffect } from 'react'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkStore } from '../link/linkStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkSelection } from '../link/linkSelection'
import { pushHistory } from '../history/historyStore'
import { createSectionFromSelectionOrCenter } from '../section/createSection'
import { deleteCards } from '../card/deleteCards'

// Esc:退出編輯 / 取消拖線 / 取消 link 選中 / 取消多選
// Del/Backspace:多選優先刪卡,否則刪 link
// Ctrl+G:建 Section(2026-07-02 從沒掛載的 Toolbar.tsx 搬來,原 handler 是死碼)
// 編輯中不接管,讓 Slate 自己處理刪字
export function useCanvasKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 輸入框防護(H2):焦點在搜尋框 / tag 輸入框打字修錯字時,
      // Backspace 不能冒泡成「刪掉選取中的卡」。
      // contentEditable(Slate)另計:Delete 交給編輯器,但 Esc 要放行 —
      // 「Esc 退出卡片編輯」(CLAUDE.md §3.2)就是靠這裡的 setEditing(null)
      // IME 守衛:注音/倉頡選字期間按 Esc 是「取消候選字」,不是「退出編輯」。
      // 少這行,組字到一半按 Esc 整張卡被關掉、打到一半的字直接丟(2026-07-17)
      if (e.isComposing) return

      const tgt = e.target as HTMLElement | null
      const inTextInput = !!tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')
      const inEditable = inTextInput || !!tgt?.isContentEditable

      // !altKey:AltGr(=Ctrl+Alt)組出的字元不當快捷鍵
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'g') {
        if (inEditable) return
        e.preventDefault()
        createSectionFromSelectionOrCenter()
        return
      }
      if (e.key === 'Escape') {
        // 輸入框裡按 Esc 是要關輸入框(SearchBar / tag picker 自己處理),
        // 不該順帶清掉白板的編輯 / 選取狀態
        if (inTextInput) return
        useEditingStore.getState().setEditing(null)
        useLinkDraft.getState().end()
        useLinkSelection.getState().select(null)
        useSelectionStore.getState().clear()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (inEditable) return
        if (useEditingStore.getState().editingCardId !== null) return
        const selIds = useSelectionStore.getState().selectedIds
        if (selIds.size > 0) {
          e.preventDefault()
          // 直接刪,不用 window.confirm — Tauri webview 不支援會直接拋錯。
          // 一筆複合 history,Ctrl+Z 一次整批復原(Heptabase 模式)
          deleteCards(Array.from(selIds))
          useSelectionStore.getState().clear()
          return
        }
        const linkSel = useLinkSelection.getState().selectedLinkId
        if (linkSel) {
          e.preventDefault()
          const link = useLinkStore.getState().links.get(linkSel)
          useLinkStore.getState().removeLink(linkSel)
          useLinkSelection.getState().select(null)
          if (link) pushHistory({ kind: 'removeLink', link })
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
