// 卡片層的鍵盤路(2026-10-31 Windows UIUX 審查第 9 條):
// 卡片本身可聚焦,Tab 停在卡上時 Enter 進編輯、Space 切選取。
// 決策抽成純函式,DOM 端在 useCardKeyboard.ts,方便在 happy-dom 鎖行為。
//
// 第三次審查第 8 條:一張卡只佔一個 Tab 停點。工具列按鈕與反向連結徽章都是
// tabIndex -1,停在卡上按 → / ← 才進工具列;工具列裡 ← → Home End 走動,Esc 回卡。
//
// 不接上下方向鍵(↑ ↓ 是微移)。卡片之間移動是 Ctrl + 方向鍵,在 canvas/jumpToNeighbor.ts(2026-11-01)。

export type CardKeyAction =
  | 'edit'
  | 'expand'
  | 'toggleSelect'
  | 'toolbarFirst'
  | 'toolbarLast'
  | null

type Ctx = {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  // 事件是不是直接落在卡片根元素上(工具列按鈕、badge 自己處理,不在這裡搶)
  onCardItself: boolean
  collapsed: boolean
  isEditing: boolean
}

export function cardKeyAction(c: Ctx): CardKeyAction {
  if (!c.onCardItself || c.isEditing) return null
  // Ctrl+Enter / Ctrl+Shift+Enter 是全螢幕與摺疊的全域快捷鍵(appHotkeys),讓給它們
  if (c.ctrlKey || c.metaKey || c.altKey) return null
  if (c.key === 'Enter') return c.collapsed ? 'expand' : 'edit'
  if (c.key === ' ' && !c.shiftKey) return 'toggleSelect'
  if (c.key === 'ArrowRight') return 'toolbarFirst'
  if (c.key === 'ArrowLeft') return 'toolbarLast'
  return null
}

// 焦點已經在工具列某顆鈕上時的走法
export type ToolbarKeyAction = 'next' | 'prev' | 'first' | 'last' | 'exit' | null

export function toolbarKeyAction(key: string): ToolbarKeyAction {
  switch (key) {
    case 'ArrowRight':
      return 'next'
    case 'ArrowLeft':
      return 'prev'
    case 'Home':
      return 'first'
    case 'End':
      return 'last'
    case 'Escape':
      return 'exit'
    default:
      return null
  }
}

// 一張卡上「用方向鍵走」的那組鈕:工具列按鈕(停用的跳過)+ 頁腳的連進來 / 連出去(CardFooter),照 DOM 順序
export const CARD_TOOL_SELECTOR = '.cardbox-card-toolbar-btn:not([disabled]), .cardbox-card-foot-count'

export function cardTools(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(CARD_TOOL_SELECTOR))
}
