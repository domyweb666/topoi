import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useUiStore } from '../../store/uiStore'

// 原文區面板的標題列。兩個動作分在兩個地方:
//  - 整條標題列:點一下收合 / 展開(一般手指鼠標)
//  - 中間那條短握把:按著上下拖,調整筆記格與原文格的比例(上下箭頭鼠標)
//
// 第一版整條都能拖,展開時整條都是上下箭頭,多米說鼠標怪(2026-10-31 第三輪);
// 而且「點」跟「拖」擠在同一塊,還鬧出收合按了沒反應的 bug。拆開就都沒了。
//
// contentEditable={false}:整列是 chrome 不是內容,使用者改不掉也刪不掉,
// 結構永遠認得出來(2026-09-04 原文區升格時定的)。

export function SourcePaneHead({
  collapsed,
  onToggle,
}: {
  collapsed: boolean
  onToggle: () => void
}) {
  const drag = useRef<{ y: number; h: number } | null>(null)

  const onGripDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    e.preventDefault()
    e.stopPropagation()
    drag.current = { y: e.clientY, h: useUiStore.getState().sourcePaneH }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onGripMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const d = drag.current
    if (!d) return
    // 往上拖 = 原文那格變高
    useUiStore.getState().setSourcePaneH(d.h + (d.y - e.clientY))
  }

  const onGripUp = (e: ReactPointerEvent<HTMLSpanElement>) => {
    drag.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // 指標可能已經放開,忽略
    }
  }

  return (
    <div
      contentEditable={false}
      className="cardbox-source-head"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onToggle}
      title={collapsed ? '展開原文' : '收合原文'}
    >
      <span className="cardbox-source-chevron">{collapsed ? '▶' : '▼'}</span>
      <span className="cardbox-source-title">原文</span>
      {!collapsed && (
        <span
          className="cardbox-source-grip"
          title="上下拖,調整筆記與原文的比例"
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={onGripUp}
          onPointerCancel={onGripUp}
          // 握把上的點擊不要冒到標題列變成收合
          onClick={(e) => e.stopPropagation()}
        />
      )}
    </div>
  )
}
