import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useUiStore } from '../../store/uiStore'

// 原文區面板的標題列。兩個身分:
//  1. 點一下 = 收合 / 展開(原本就有的行為)
//  2. 按著上下拖 = 調整上下兩格的比例(2026-10-31 多米:要像雙螢幕一樣自己分配)
//
// 為什麼兩件事擠在同一條：這條標題列就是兩格之間的那道界線，手會自然往它身上放。
// 拖超過 4px 才算調整，不然每次點收合都會順手動到幾像素。
//
// contentEditable={false}:整列是 chrome 不是內容,使用者改不掉也刪不掉,
// 結構永遠認得出來(2026-09-04 原文區升格時定的)。

const DRAG_SLOP = 4

export function SourcePaneHead({
  collapsed,
  onToggle,
}: {
  collapsed: boolean
  onToggle: () => void
}) {
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null)
  const justDragged = useRef(false)

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // 收合狀態沒有可調的高度,只當按鈕用
    if (collapsed) return
    e.preventDefault()
    e.stopPropagation()
    drag.current = { y: e.clientY, h: useUiStore.getState().sourcePaneH, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dy = d.y - e.clientY // 往上拖 = 原文那格變高
    if (!d.moved && Math.abs(dy) < DRAG_SLOP) return
    d.moved = true
    useUiStore.getState().setSourcePaneH(d.h + dy)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    drag.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // 指標可能已經放開,忽略
    }
    justDragged.current = d !== null && d.moved
  }

  // 收合只在 click 這一處切換。以前放開滑鼠(pointerup)時就切一次,接著瀏覽器
  // 送來的 click 又打在「剛收合好」的標題列上再切回去 —— 結果就是按了收不起來
  // (多米 2026-10-31 回報)
  const onClick = () => {
    if (justDragged.current) {
      justDragged.current = false
      return
    }
    onToggle()
  }

  return (
    <div
      contentEditable={false}
      className={'cardbox-source-head' + (collapsed ? '' : ' is-resizable')}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onClick={onClick}
      title={collapsed ? '展開原文' : '點一下收合原文,上下拖可調兩格比例'}
    >
      <span className="cardbox-source-chevron">{collapsed ? '▶' : '▼'}</span>
      <span className="cardbox-source-title">原文</span>
      {!collapsed && <span className="cardbox-source-grip" aria-hidden />}
    </div>
  )
}
