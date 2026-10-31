import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { SOURCE_PANE_MAX_H, SOURCE_PANE_MIN_H } from '../../store/uiStore'
import { useCardStore } from '../../store/cardStore'
import { useEditingStore } from '../../store/editingStore'
import { sourcePaneHeightOf } from './useEditorAutoFit'

// 第三格的拖桿(2026-11-01 從 SourcePaneHead 抽出來,問題模組的標頭也要當拖桿):
// 按著上下拖,調整第二格與第三格的比例。
//
// 高度是每張卡自己的(metadata.sourcePaneH,原文格與問題模組共用這一個旋鈕 —— 一張卡
// 只會有一種第三格):拖的過程只改這張卡(或放大編輯容器)身上的 CSS 變數 --cb-source-h,
// 放開才寫進 metadata,不然每一格 pointermove 都在改 store。
//
// 「點」跟「拖」擠在同一塊(原文標題列點一下是收合)靠位移門檻來分:指標移動超過 DRAG_SLOP
// 才算拖曳;放開時把 moved 回報給呼叫端,讓它決定要不要吞掉緊跟著的 click。

const DRAG_SLOP = 4

type DragState = {
  y: number
  h: number
  host: HTMLElement | null
  cardId: string | null
  moved: boolean
}

export function usePaneDrag(enabled: boolean, onRelease?: (moved: boolean) => void) {
  const drag = useRef<DragState | null>(null)
  // 拖曳中標題列保持「滑過」的樣子(線與握把亮著),指標離開列也不閃掉
  const [resizing, setResizing] = useState(false)

  const clamp = (n: number) =>
    Math.round(Math.min(SOURCE_PANE_MAX_H, Math.max(SOURCE_PANE_MIN_H, n)))

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!enabled || e.button !== 0) return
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
    // 往上拖 = 第三格變高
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
    onRelease?.(d.moved)
    if (!d.moved) return
    if (d.cardId) {
      const h = clamp(d.h + (d.y - e.clientY))
      if (h !== d.h) useCardStore.getState().setMetadata(d.cardId, { sourcePaneH: h })
    }
  }

  return {
    resizing,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  }
}
