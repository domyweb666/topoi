import { useEffect } from 'react'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useCardStore } from '../store/cardStore'
import { useCardZOrderStore } from '../store/cardZOrderStore'
import { useLinkStore } from '../link/linkStore'
import { useLinkDraft } from '../link/linkDraft'
import { useLinkSelection } from '../link/linkSelection'
import { pushHistory } from '../history/historyStore'
import { createSectionFromSelectionOrCenter } from '../section/createSection'
import { deleteCards } from '../card/deleteCards'
import { duplicateCards } from '../card/duplicateCards'
import { useCameraStore } from '../store/cameraStore'
import { jumpToCard, visibleCardIds, visibleRect } from '../app/canvasNav'
import { cancelCameraAnimation } from './cameraAnimation'
import { NUDGE_BIG_STEP, NUDGE_STEP, nudgeSelection } from './nudgeSelection'
import { jumpToNeighborCard } from './jumpToNeighbor'

// 沒選取時方向鍵一下平移的螢幕 px(B3)
const PAN_STEP = 40

// 白板層的鍵盤(焦點不在輸入框 / 編輯器時):
// Esc:分兩層(2026-11-01)。編輯中 → 退出編輯、這張卡留在選取,接著 Delete / 方向鍵 / Ctrl+D
//      都對得上它;沒在編輯 → 清掉拖線 / 連線選取 / 多選。以前一個 Esc 全清,編輯完什麼都沒選,
//      想刪剛才那張卡還得再去點它的工具列
// Enter:恰好選了一張卡 → 進編輯(框選完的卡沒有鍵盤焦點,cardKeyboard 那條路接不到)
// 方向鍵:微移選取的卡 1px,Shift 22px(點陣一格);焦點在卡片根節點上時 ← → 歸 cardKeyboard
//      (進工具列,2026-10-31 的鍵盤路),↑ ↓ 仍是微移;沒選取 → 平移白板 40px,Shift 三分之一視口(B3)
// Ctrl + 方向鍵:跳到那個方向最近的卡,選取與焦點跟過去(2026-11-01,jumpToNeighbor.ts)
// Del/Backspace:多選優先刪卡,否則刪 link
// Ctrl+D:複製選取的卡;Ctrl+A:選取視口內所有卡(5000 張的白板全選整板太危險)
// Ctrl+G:建 Section(2026-07-02 從沒掛載的 Toolbar.tsx 搬來,原 handler 是死碼)
// 編輯中不接管,讓 Slate 自己處理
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
      // 焦點在按鈕 / 連結上:Enter、空白鍵是它們自己的
      const onControl = !!tgt && (tgt.tagName === 'BUTTON' || tgt.tagName === 'A' || tgt.tagName === 'SELECT')
      const mod = (e.ctrlKey || e.metaKey) && !e.altKey

      // !altKey:AltGr(=Ctrl+Alt)組出的字元不當快捷鍵
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'g') {
        if (inEditable) return
        e.preventDefault()
        createSectionFromSelectionOrCenter()
        return
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'd') {
        if (inEditable) return
        const ids = Array.from(useSelectionStore.getState().selectedIds)
        if (ids.length === 0) return
        e.preventDefault()
        const newIds = duplicateCards(ids)
        if (newIds.length > 0) useSelectionStore.getState().set(newIds)
        return
      }
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'a') {
        if (inEditable) return
        e.preventDefault()
        useSelectionStore.getState().set(visibleCardIds())
        return
      }
      if (e.key === 'Escape') {
        // 輸入框裡按 Esc 是要關輸入框(SearchBar / tag picker 自己處理),
        // 不該順帶清掉白板的編輯 / 選取狀態
        if (inTextInput) return
        const editingId = useEditingStore.getState().editingCardId
        if (editingId !== null) {
          useEditingStore.getState().setEditing(null)
          useLinkDraft.getState().end()
          useSelectionStore.getState().set([editingId])
          return
        }
        useLinkDraft.getState().end()
        useLinkSelection.getState().select(null)
        useSelectionStore.getState().clear()
        return
      }
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        if (inEditable || onControl) return
        if (useEditingStore.getState().editingCardId !== null) return
        const sel = useSelectionStore.getState().selectedIds
        if (sel.size !== 1) return
        const id = sel.values().next().value
        if (!id) return
        const p = useCardStore.getState().placements.get(id)
        if (!p) return
        e.preventDefault()
        if (p.collapsed) {
          useCardStore.getState().setCollapsed(id, false)
          return
        }
        useCardZOrderStore.getState().bringToFront(id)
        // 找路層(zoom < 0.8)的卡沒有 DOM、字也讀不到:先飛到 zoom 1 置中再進編輯(第 2 期),
        // 跟中景建卡、搜尋跳卡同一條路;近景照舊就地進編輯
        if (useCameraStore.getState().zoom < 0.8) jumpToCard(id, false)
        else useEditingStore.getState().setEditing(id)
        return
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        // 焦點在卡片工具列的按鈕上也接(onControl 不擋):那顆鈕屬於某張卡,從那張卡起跳
        if (mod && !e.shiftKey && !inEditable && useEditingStore.getState().editingCardId === null) {
          const dir = e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : e.key === 'ArrowUp' ? 'up' : 'down'
          if (jumpToNeighborCard(dir)) e.preventDefault()
          return
        }
        if (inEditable || onControl || e.ctrlKey || e.metaKey || e.altKey) return
        if (useEditingStore.getState().editingCardId !== null) return
        const sx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
        const sy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
        if (useSelectionStore.getState().selectedIds.size === 0) {
          // 沒選取 → 平移白板(2026-11-01 B3):一下 40 螢幕 px,Shift 一下三分之一個可見視口。
          // 方向是「視線往那邊走」,所以相機位移是反的
          e.preventDefault()
          const r = visibleRect()
          const dx = e.shiftKey ? r.width / 3 : PAN_STEP
          const dy = e.shiftKey ? r.height / 3 : PAN_STEP
          cancelCameraAnimation()
          useCameraStore.getState().panBy(-sx * Math.round(dx), -sy * Math.round(dy))
          return
        }
        e.preventDefault()
        const step = e.shiftKey ? NUDGE_BIG_STEP : NUDGE_STEP
        nudgeSelection(sx * step, sy * step)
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
