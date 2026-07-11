import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useBlockDnd } from './blockDnd'

// 拖曳 block 時,portal 到 body 的浮動預覽,跟著游標移動(對齊 Heptabase:一眼看出在拖什麼)。
// 只在拖曳中(draggingPath != null 且有 ghostHtml)才 render;平常回傳 null,零成本。
//
// 為什麼掛 .cardbox-card-body:ghost 內容是從編輯器 clone 出來的 block HTML,
// portal 到 body 後就脫離 .cardbox-card-body 作用域,h1 / li / 粗體等排版樣式全都定義在
// .cardbox-card-body 底下 → 補上這個 class 才能還原原本長相。
export function DragGhostPortal() {
  const dragging = useBlockDnd((s) => s.groupEls.length > 0)
  const ghostHtml = useBlockDnd((s) => s.ghostHtml)
  const ghostWidth = useBlockDnd((s) => s.ghostWidth)
  const cursorX = useBlockDnd((s) => s.cursorX)
  const cursorY = useBlockDnd((s) => s.cursorY)

  // 拖曳期間鎖全域游標為系統 grabbing(保證看得見)。
  // 區塊拖曳原本沒有游標鎖,pointer capture 下游標交給各元素自己的 cursor,
  // 在編輯區白底上糊掉「看不到鼠標在哪」;這裡強制蓋成 grabbing 手勢。
  useEffect(() => {
    if (!dragging) return
    document.body.classList.add('cardbox-block-dragging')
    return () => document.body.classList.remove('cardbox-block-dragging')
  }, [dragging])

  if (!dragging || !ghostHtml || typeof document === 'undefined') return null

  return createPortal(
    <>
      {/* 自畫的游標標記:綠底白框圓點,畫在游標精確位置。
          不依賴系統游標——使用者的 Windows 游標配色若是白色,在白底卡片上會看不見,
          CSS cursor 也蓋不掉 OS 配色;自己畫一顆點才保證任何情況都看得到「現在拖到哪」。
          這顆點的 y 就是拖放判定的基準,對齊下面那條綠色插入線就會放在那。 */}
      <div className="cardbox-drag-cursor-dot" style={{ left: cursorX, top: cursorY }} />
      <div
        className="cardbox-drag-ghost cardbox-card-body"
        style={{ left: cursorX + 16, top: cursorY + 10, width: ghostWidth }}
        dangerouslySetInnerHTML={{ __html: ghostHtml }}
      />
    </>,
    document.body,
  )
}
