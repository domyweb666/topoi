import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Path, Transforms } from 'slate'
import type { Editor, Element as SlateElement } from 'slate'
import { ReactEditor } from 'slate-react'
import {
  DRAG_THRESHOLD,
  dropTargetAtPoint,
  isImeComposing,
  useBlockDnd,
} from './blockDnd'
import { useBlockMenu } from './blockMenuStore'
import { IconGrip } from '../icons'

// 拖曳 wrapper:hover 浮出左側 ⠿ 把手,只有把手能啟動拖曳。
// 為什麼包在 DOM 外層而不直接 hook 進 ElementRenderer 的 attributes?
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
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    captured: boolean
  } | null>(null)

  // 此 block 的當前路徑(只取頂層 — toggle body / inline 都不參與 DnD)
  let path: Path | null = null
  try {
    path = ReactEditor.findPath(editor, element)
  } catch {
    path = null
  }
  const draggable = path !== null && path.length === 1 && !editor.isInline(element)

  // 只訂閱 draggingPath / dropTarget — 不訂閱 cursorX/Y(那個每次 pointermove 都變,
  // 若整包訂閱會害卡內每個 block 每幀重繪)。ghost 位置由 DragGhostPortal 獨立訂閱。
  const draggingPath = useBlockDnd((s) => s.draggingPath)
  const dropTarget = useBlockDnd((s) => s.dropTarget)
  const isDragging =
    draggingPath !== null && path !== null && Path.equals(draggingPath, path)
  const dropHere =
    dropTarget !== null && path !== null && Path.equals(dropTarget.path, path)
      ? dropTarget.position
      : null

  const onHandlePointerDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0 || path === null) return
    // IME 組字中拒絕進入 dnd
    if (isImeComposing()) return
    // 把手不是文字,preventDefault 擋掉原生 selection / 游標移動
    e.preventDefault()
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      captured: false,
    }
  }

  const onHandlePointerMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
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
      if (path) {
        // 擷取被拖 block 的 HTML 當浮動預覽(排除把手自己),連同原寬度
        const wrap = e.currentTarget.closest<HTMLElement>('.cardbox-block-wrap')
        let html = ''
        let width = 320
        if (wrap) {
          width = Math.round(wrap.getBoundingClientRect().width)
          const clone = wrap.cloneNode(true) as HTMLElement
          clone.querySelector('.cardbox-block-handle')?.remove()
          html = clone.innerHTML
        }
        useBlockDnd.getState().start(path, html, width)
      }
    }
    // 游標位置 → 浮動預覽跟隨
    useBlockDnd.getState().setCursor(e.clientX, e.clientY)
    // 更新 drop target(指到自己時不畫 indicator,視覺乾淨)
    const t = dropTargetAtPoint(e.clientX, e.clientY)
    if (t && path && Path.equals(t.path, path)) {
      useBlockDnd.getState().setDropTarget(null)
    } else {
      useBlockDnd.getState().setDropTarget(t)
    }
  }

  const onHandlePointerUp = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const wasDragging = drag.captured
    dragRef.current = null
    if (!wasDragging) {
      // 純點擊把手(沒拖過 threshold)→ 叫出區塊選單(刪除 / Turn into)
      if (path) {
        const rect = e.currentTarget.getBoundingClientRect()
        useBlockMenu.getState().open(path, rect.right + 4, rect.top)
      }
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

  const onHandlePointerCancel = () => {
    if (dragRef.current?.captured) {
      useBlockDnd.getState().end()
    }
    dragRef.current = null
  }

  // inline element(card-ref / link)不能用 div wrap,會破壞 <p><div> HTML 規則;
  // 非頂層 block(toggle body)也不參與拖曳
  if (!draggable) {
    return <>{children}</>
  }
  return (
    <div
      data-block-path={path ? JSON.stringify(path) : undefined}
      className={[
        'cardbox-block-wrap',
        isDragging ? 'is-dragging' : '',
        dropHere === 'before' ? 'drop-before' : '',
        dropHere === 'after' ? 'drop-after' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span
        contentEditable={false}
        className="cardbox-block-handle"
        title="拖曳排序 · 點擊選單(刪除 / 轉換)"
        onPointerDown={onHandlePointerDown}
        onPointerMove={onHandlePointerMove}
        onPointerUp={onHandlePointerUp}
        onPointerCancel={onHandlePointerCancel}
      >
        <IconGrip />
      </span>
      {children}
    </div>
  )
}
