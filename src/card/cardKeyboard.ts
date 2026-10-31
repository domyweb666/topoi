// 卡片層的鍵盤路(2026-10-31 Windows UIUX 審查第 9 條):
// 卡片本身可聚焦,Tab 停在卡上時 Enter 進編輯、Space 切選取。
// 決策抽成純函式,CardView 只負責把結果對應到 store 呼叫,方便在 happy-dom 鎖行為。
//
// 不接方向鍵:卡片之間的空間導覽要照版面排序,那是 src/canvas/ 的事,先不碰。

export type CardKeyAction = 'edit' | 'expand' | 'toggleSelect' | null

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
  return null
}
