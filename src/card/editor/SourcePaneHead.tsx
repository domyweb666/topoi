import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { SOURCE_PANE_MAX_H, SOURCE_PANE_MIN_H } from '../../store/uiStore'
import { useCardStore } from '../../store/cardStore'
import { useEditingStore } from '../../store/editingStore'
import { sourcePaneHeightOf } from './useEditorAutoFit'

// 原文區面板的標題列,展開時整條就是拖桿(多米 2026-10-31 第六輪,設計稿方案 A):
//  - 按著上下拖:調整筆記格與原文格的比例。滑過時上緣線變藕荷、正中央浮出藥丸握把
//  - 點一下(沒拖動):收合 / 展開
//  - 收合時只剩「點一下展開」
//
// 之前握把是上緣一條 12px 的灰帶、帶子中間一小條,多米說它跟標題列看起來像兩個
// 斷掉的東西,而且只有中間 46px 抓得到。現在整條 40px 高的列都抓得到。
// 「點」跟「拖」擠在同一塊的老問題(第三輪收合按了沒反應)靠位移門檻來分:
// 指標移動超過 DRAG_SLOP 就是拖曳,放開後緊跟著的那個 click 吞掉;沒超過就讓 click
// 照常走收合。
//
// contentEditable={false}:整列是 chrome 不是內容,使用者改不掉也刪不掉,
// 結構永遠認得出來(2026-09-04 原文區升格時定的)。
//
// 高度是每張卡自己的(metadata.sourcePaneH):拖的過程只改這張卡(或放大編輯容器)
// 身上的 CSS 變數,放開才寫進 metadata,不然每一格 pointermove 都在改 store。

const DRAG_SLOP = 4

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
    moved: boolean
  } | null>(null)
  // 拖曳中標題列保持「滑過」的樣子(線與握把亮著),指標離開列也不閃掉
  const [resizing, setResizing] = useState(false)
  const swallowClick = useRef(false)

  const onClick = () => {
    if (swallowClick.current) {
      swallowClick.current = false
      return
    }
    onToggle()
  }

  const clamp = (n: number) =>
    Math.round(Math.min(SOURCE_PANE_MAX_H, Math.max(SOURCE_PANE_MIN_H, n)))

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (collapsed || e.button !== 0) return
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
      moved: false,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    if (!d.moved) {
      if (Math.abs(e.clientY - d.y) < DRAG_SLOP) return
      d.moved = true
      setResizing(true)
    }
    // 往上拖 = 原文那格變高
    const h = clamp(d.h + (d.y - e.clientY))
    d.host?.style.setProperty('--cb-source-h', `${h}px`)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    drag.current = null
    setResizing(false)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // 指標可能已經放開,忽略
    }
    if (!d) return
    // 拖過了,接著來的那個 click 不算點一下(收合交給 onClick;不能在這裡直接收合,
    // 不然收合後重新 render 出來的 onClick 會把緊跟著的 click 事件再翻回去)
    swallowClick.current = d.moved
    if (!d.moved) return
    if (d.cardId) {
      const h = clamp(d.h + (d.y - e.clientY))
      if (h !== d.h) useCardStore.getState().setMetadata(d.cardId, { sourcePaneH: h })
    }
  }

  return (
    <div
      contentEditable={false}
      className={'cardbox-source-head' + (resizing ? ' is-resizing' : '')}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      title={collapsed ? '展開原文' : '點一下收合;上下拖調整筆記與原文的比例'}
    >
      <span className="cardbox-source-chevron">{collapsed ? '▶' : '▼'}</span>
      <span className="cardbox-source-title">原文</span>
      {!collapsed && <span className="cardbox-source-grip" aria-hidden />}
    </div>
  )
}
