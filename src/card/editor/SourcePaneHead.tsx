import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { SOURCE_PANE_MAX_H, SOURCE_PANE_MIN_H } from '../../store/uiStore'
import { useCardStore } from '../../store/cardStore'
import { useEditingStore } from '../../store/editingStore'
import { sourcePaneHeightOf } from './useEditorAutoFit'

// 原文區面板的標題列。兩個動作分在兩個地方:
//  - 整條標題列:點一下收合 / 展開(一般手指鼠標)
//  - 中間那條短握把:按著上下拖,調整筆記格與原文格的比例(上下箭頭鼠標)
//
// 第一版整條都能拖,展開時整條都是上下箭頭,多米說鼠標怪(2026-10-31 第三輪);
// 而且「點」跟「拖」擠在同一塊,還鬧出收合按了沒反應的 bug。拆開就都沒了。
//
// contentEditable={false}:整列是 chrome 不是內容,使用者改不掉也刪不掉,
// 結構永遠認得出來(2026-09-04 原文區升格時定的)。
//
// 高度是每張卡自己的(metadata.sourcePaneH):第一版是全域旋鈕,拖這張卡旁邊那張
// 也跟著動,多米當 bug 回報(2026-10-31 第五輪)。拖的過程只改這張卡(或放大編輯
// 容器)身上的 CSS 變數,放開才寫進 metadata,不然每一格 pointermove 都在改 store。

export function SourcePaneHead({
  collapsed,
  onToggle,
}: {
  collapsed: boolean
  onToggle: () => void
}) {
  const drag = useRef<{
    y: number
    h: number
    host: HTMLElement | null
    cardId: string | null
  } | null>(null)

  const onGripDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    e.preventDefault()
    e.stopPropagation()
    // 白板上是這張卡的根節點;放大編輯是 overlay 的容器(兩邊都從 metadata 吃同一個變數)
    const host = e.currentTarget.closest<HTMLElement>('[data-card], .cardbox-fullscreen')
    const cardId = host?.dataset.card ?? useEditingStore.getState().editingCardId
    drag.current = {
      y: e.clientY,
      h: cardId ? sourcePaneHeightOf(cardId) : SOURCE_PANE_MIN_H,
      host,
      cardId,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const clamp = (n: number) =>
    Math.round(Math.min(SOURCE_PANE_MAX_H, Math.max(SOURCE_PANE_MIN_H, n)))

  const onGripMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const d = drag.current
    if (!d) return
    // 往上拖 = 原文那格變高
    const h = clamp(d.h + (d.y - e.clientY))
    d.host?.style.setProperty('--cb-source-h', `${h}px`)
  }

  const onGripUp = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const d = drag.current
    drag.current = null
    if (d?.cardId) {
      const h = clamp(d.h + (d.y - e.clientY))
      if (h !== d.h) useCardStore.getState().setMetadata(d.cardId, { sourcePaneH: h })
    }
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
