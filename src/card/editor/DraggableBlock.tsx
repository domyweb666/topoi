import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Editor, Element as SlateElement, Path, Transforms } from 'slate'
import { ReactEditor } from 'slate-react'
import {
  DRAG_THRESHOLD,
  dropTargetAtPoint,
  isImeComposing,
  useBlockDnd,
} from '../blockDnd'

// 拖曳 wrapper:接收頂層 block 的 pointerdown,過 threshold 才搶 capture 開始拖
// 為什麼包在 DOM 外層而不直接 hook 進 renderElementInner 的 attributes?
// Slate 的 attributes.ref 一定要綁在「同一個 DOM 節點」上,我們在外層加一層 div
// 並把 data-block-path 標在外層,dropTargetAtPoint 用它定位插入點。
export function DraggableBlock({
  editor,
  element,
  children,
}: {
  editor: Editor
  element: SlateElement
  children: React.ReactNode
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    captured: boolean
  } | null>(null)

  // 此 block 的當前路徑(只取頂層 — list-item 透過 indent 縮排,不參與 DnD)
  let path: Path | null = null
  try {
    path = ReactEditor.findPath(editor, element)
  } catch {
    path = null
  }
  // 只有頂層 block(path.length === 1)才當拖曳目標
  const draggable = path !== null && path.length === 1

  const dndState = useBlockDnd()
  const isDragging =
    dndState.draggingPath !== null && path !== null && Path.equals(dndState.draggingPath, path)
  const dropHere =
    dndState.dropTarget !== null && path !== null && Path.equals(dndState.dropTarget.path, path)
      ? dndState.dropTarget.position
      : null

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggable || e.button !== 0) return
    // IME 組字中拒絕進入 dnd
    if (isImeComposing()) return
    // 只記錄起點,不 preventDefault — 讓 Slate 反白與點擊正常運作
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      captured: false,
    }
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    if (!drag.captured) {
      const dx = Math.abs(e.clientX - drag.startX)
      const dy = Math.abs(e.clientY - drag.startY)
      if (dx < DRAG_THRESHOLD && dy < DRAG_THRESHOLD) return
      // 過 threshold:搶 capture、清原生反白、進入 dnd 模式
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // 某些瀏覽器在元素已移出時會丟,忽略
      }
      const sel = window.getSelection()
      if (sel) sel.removeAllRanges()
      drag.captured = true
      if (path) useBlockDnd.getState().start(path)
    }
    // 更新 drop target
    const t = dropTargetAtPoint(e.clientX, e.clientY)
    // 不允許 drop 到自己同一個位置(視覺乾淨)
    if (
      t &&
      path &&
      Path.equals(t.path, path)
    ) {
      useBlockDnd.getState().setDropTarget(null)
    } else {
      useBlockDnd.getState().setDropTarget(t)
    }
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) {
      return
    }
    const wasDragging = drag.captured
    dragRef.current = null
    if (!wasDragging) {
      // 沒過 threshold → Slate 接管,什麼都不做
      return
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    const target = useBlockDnd.getState().dropTarget
    const source = useBlockDnd.getState().draggingPath
    useBlockDnd.getState().end()
    if (!source || !target) return
    if (Path.equals(source, target.path)) return
    // 計算最終插入索引(target before/after → 索引)
    let toIndex = target.path[0]
    if (target.position === 'after') toIndex += 1
    // 如果搬離原位置在前,索引要 -1(移除後後面的 index 退一格)
    if (source[0] < toIndex) toIndex -= 1
    if (source[0] === toIndex) return
    Transforms.moveNodes(editor, {
      at: source,
      to: [toIndex],
    })
  }

  const onPointerCancel = () => {
    if (dragRef.current?.captured) {
      useBlockDnd.getState().end()
    }
    dragRef.current = null
  }

  // inline element(card-ref)不能用 div wrap,會破壞 <p><div> HTML 規則
  // 也沒必要拖曳(只有頂層 block reorder)
  if (!draggable) {
    return <>{children}</>
  }
  return (
    <div
      ref={wrapRef}
      data-block-path={path ? JSON.stringify(path) : undefined}
      className={[
        'cardbox-block-wrap',
        isDragging ? 'is-dragging' : '',
        dropHere === 'before' ? 'drop-before' : '',
        dropHere === 'after' ? 'drop-after' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      {children}
    </div>
  )
}
