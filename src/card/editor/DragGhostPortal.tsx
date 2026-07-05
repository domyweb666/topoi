import { createPortal } from 'react-dom'
import { useBlockDnd } from './blockDnd'

// 拖曳 block 時,portal 到 body 的浮動預覽,跟著游標移動(對齊 Heptabase:一眼看出在拖什麼)。
// 只在拖曳中(draggingPath != null 且有 ghostHtml)才 render;平常回傳 null,零成本。
//
// 為什麼掛 .cardbox-card-body:ghost 內容是從編輯器 clone 出來的 block HTML,
// portal 到 body 後就脫離 .cardbox-card-body 作用域,h1 / li / 粗體等排版樣式全都定義在
// .cardbox-card-body 底下 → 補上這個 class 才能還原原本長相。
export function DragGhostPortal() {
  const draggingPath = useBlockDnd((s) => s.draggingPath)
  const ghostHtml = useBlockDnd((s) => s.ghostHtml)
  const ghostWidth = useBlockDnd((s) => s.ghostWidth)
  const cursorX = useBlockDnd((s) => s.cursorX)
  const cursorY = useBlockDnd((s) => s.cursorY)

  if (draggingPath === null || !ghostHtml || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="cardbox-drag-ghost cardbox-card-body"
      style={{ left: cursorX + 12, top: cursorY + 8, width: ghostWidth }}
      dangerouslySetInnerHTML={{ __html: ghostHtml }}
    />,
    document.body,
  )
}
