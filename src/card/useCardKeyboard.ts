import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import { useCardStore } from '../store/cardStore'
import { useCardZOrderStore } from '../store/cardZOrderStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { cardKeyAction, cardTools, toolbarKeyAction } from './cardKeyboard'

// 卡片層鍵盤路的 DOM 端(決策在 cardKeyboard.ts,這裡只把結果對應到 store 與 focus)。
// 抽成 hook 是因為 CardView 貼著 400 行上限。
//
// 一張卡只佔一個 Tab 停點(Windows UIUX 第三次審查第 8 條:之前一張卡 7 個停點,
// 50 張卡就是 350 下 Tab)。工具列按鈕與反向連結徽章都是 tabIndex -1,
// 停在卡上按 → / ← 才進工具列,工具列裡 ← → Home End 走動,Esc 回卡。
export function useCardKeyDown(
  cardId: string,
  rootRef: RefObject<HTMLDivElement | null>,
  collapsed: boolean,
  isEditing: boolean,
) {
  return (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const root = rootRef.current
    const target = e.target as HTMLElement
    const onCardItself = e.target === e.currentTarget

    // 焦點在工具列某顆鈕上:左右走、Esc 回卡
    if (!onCardItself && root) {
      const tools = cardTools(root)
      const i = tools.indexOf(target)
      // Ctrl + 方向鍵是「跳到隔壁卡」(useCanvasKeyboard),工具列不攔
      if (i >= 0 && !e.ctrlKey && !e.metaKey) {
        const action = toolbarKeyAction(e.key)
        if (action === null) return
        e.preventDefault()
        e.stopPropagation()
        if (action === 'exit') {
          root.focus({ preventScroll: true })
          return
        }
        const n = tools.length
        const j =
          action === 'next' ? (i + 1) % n : action === 'prev' ? (i - 1 + n) % n : action === 'first' ? 0 : n - 1
        tools[j]?.focus({ preventScroll: true })
      }
      return
    }

    const action = cardKeyAction({
      key: e.key,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      onCardItself,
      collapsed,
      isEditing,
    })
    if (action === null) return
    e.preventDefault()
    e.stopPropagation()
    if (action === 'toolbarFirst' || action === 'toolbarLast') {
      if (!root) return
      const tools = cardTools(root)
      tools[action === 'toolbarFirst' ? 0 : tools.length - 1]?.focus({ preventScroll: true })
    } else if (action === 'expand') {
      useCardStore.getState().setCollapsed(cardId, false)
    } else if (action === 'edit') {
      useCardZOrderStore.getState().bringToFront(cardId)
      useSelectionStore.getState().set([cardId])
      useEditingStore.getState().setEditing(cardId)
    } else {
      useSelectionStore.getState().toggle(cardId)
    }
  }
}
