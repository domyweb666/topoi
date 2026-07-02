import { useEffect } from 'react'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkStore } from '../link/linkStore'
import type { Link } from '../link/linkStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkSelection } from '../link/linkSelection'
import { pushHistory } from '../history/historyStore'
import { createSectionFromSelectionOrCenter } from '../section/createSection'

// Esc:退出編輯 / 取消拖線 / 取消 link 選中 / 取消多選
// Del/Backspace:多選優先刪卡(批次 confirm),否則刪 link
// Ctrl+G:建 Section(2026-07-02 從沒掛載的 Toolbar.tsx 搬來,原 handler 是死碼)
// 編輯中不接管,讓 Slate 自己處理刪字
export function useCanvasKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'g') {
        const tgt = e.target as HTMLElement | null
        if (tgt && (tgt.isContentEditable || tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA'))
          return
        e.preventDefault()
        createSectionFromSelectionOrCenter()
        return
      }
      if (e.key === 'Escape') {
        useEditingStore.getState().setEditing(null)
        useLinkDraft.getState().end()
        useLinkSelection.getState().select(null)
        useSelectionStore.getState().clear()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (useEditingStore.getState().editingCardId !== null) return
        const selIds = useSelectionStore.getState().selectedIds
        if (selIds.size > 0) {
          e.preventDefault()
          // 直接刪,可 Ctrl+Z 復原(Heptabase 模式)。不用 window.confirm —
          // Tauri webview 不支援 window.confirm 會直接拋錯。多選時逐張各推一筆 history。
          const ids = Array.from(selIds)
          for (const id of ids) {
            const card = useCardStore.getState().cards.get(id)
            const placement = useCardStore.getState().placements.get(id)
            const affectedLinks: Link[] = []
            useLinkStore.getState().links.forEach((l) => {
              if (l.fromId === id || l.toId === id) affectedLinks.push(l)
            })
            useLinkStore.getState().removeLinksForCard(id)
            useCardStore.getState().removeCard(id)
            if (card && placement) {
              pushHistory({ kind: 'removeCard', card, placement, affectedLinks })
            }
          }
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
