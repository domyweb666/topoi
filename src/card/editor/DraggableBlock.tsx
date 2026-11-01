import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Editor, Element as SlateElement, Path, Transforms } from 'slate'
import type { Descendant } from 'slate'
import { ReactEditor } from 'slate-react'
import {
  DRAG_THRESHOLD,
  dropTargetAtPoint,
  isImeComposing,
  topLevelWraps,
  useBlockDnd,
} from './blockDnd'
import { useBlockMenu } from './blockMenuStore'
import { IconGrip } from '../icons'

// 只有清單類 block 有 indent(視覺縮排的平行 sibling,不是真巢狀);
// 拖父項時要連同後面 indent 更大的子項一起搬。回傳該 block 的 indent,非清單類回傳 null。
function indentOf(node: Descendant): number | null {
  if (!SlateElement.isElement(node)) return null
  if (
    node.type === 'list-item' ||
    node.type === 'todo-item' ||
    node.type === 'numbered-list-item'
  ) {
    return node.indent ?? 0
  }
  return null
}

// 從 startIndex 這個頂層 block 起算,群組 = 它本身 + 後面「連續且 indent 更大」的子項。
// 非清單類(段落 / 標題 / toggle / 表格…)沒有子項概念 → 群組就是它自己(count 1)。
// findPath 在節點剛被移除的瞬間會丟例外,吞掉當作「不可拖」
function findPathSafe(editor: Editor, element: SlateElement): Path | null {
  try {
    return ReactEditor.findPath(editor, element)
  } catch {
    return null
  }
}

function computeGroupCount(editor: Editor, startIndex: number): number {
  const children = editor.children
  const baseIndent = indentOf(children[startIndex])
  if (baseIndent === null) return 1
  let count = 1
  for (let j = startIndex + 1; j < children.length; j++) {
    const ind = indentOf(children[j])
    if (ind !== null && ind > baseIndent) count++
    else break
  }
  return count
}

// 拖曳 wrapper:hover 浮出左側 ⠿ 把手,只有把手能啟動拖曳。
// 為什麼包在 DOM 外層而不直接 hook 進 ElementRenderer 的 attributes?
// Slate 的 attributes.ref 一定要綁在「同一個 DOM 節點」上,我們在外層加一層 div
// (.cardbox-block-wrap);拖放定位靠這些 wrap 的即時 DOM 順序,不靠會過期的 slate path。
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
  // 這個 block 的 wrap DOM 節點 —— 拖曳識別一律用「元素本身 + 即時 DOM 順序」,
  // 不用 slate path(path 會因 memo 沒重繪而過期,造成「拖 X 放開變 Y」)。
  // 用 callback ref + state 而不是 useRef:render 期間要拿它跟 dnd store 比對
  // (算 is-dragging / drop 指示線 className),ref 在 render 讀是被禁的
  const [wrapEl, setWrapEl] = useState<HTMLDivElement | null>(null)

  // path 只拿來判斷「是不是可拖的頂層 block」—— 頂層性(length 1 / 非 inline)不會因重排改變,
  // 就算索引過期也不影響這個布林。實際搬移 / 群組 / 選單全部改用 wrap 的即時 DOM 索引。
  const path = findPathSafe(editor, element)
  const draggable = path !== null && path.length === 1 && !editor.isInline(element)
  // 第一塊的 H1 是固定區塊(跟原文區一樣),不給把手(多米 2026-10-31 第七輪)。
  // 原本只限筆記卡與問題集卡;2026-11-01 起第一行是 H1 的卡都套標題帶(cardLayout.ts),一律固定
  const fixedTitle =
    path !== null && path.length === 1 && path[0] === 0 && element.type === 'heading-1'

  // 訂閱 groupEls / dropTarget(元素識別);不訂閱 cursorX/Y(每幀變,會害每個 block 重繪)
  const groupEls = useBlockDnd((s) => s.groupEls)
  const dropTarget = useBlockDnd((s) => s.dropTarget)
  const inGroup = wrapEl !== null && groupEls.includes(wrapEl)
  // 整片(父 + 子)一起變淡
  const isDragging = inGroup
  // 指示線:目標就是這個 wrap,且這個 wrap 不在拖曳群組內(不能丟進自己)
  const dropHere =
    !inGroup && dropTarget !== null && dropTarget.el === wrapEl
      ? dropTarget.position
      : null

  const onHandlePointerDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0 || !draggable) return
    // IME 組字中拒絕進入 dnd
    if (isImeComposing()) return
    // 把手不是文字,preventDefault 擋掉原生 selection / 游標移動;
    // stopPropagation 擋掉冒泡到卡片層的 pointer 處理(避免卡片誤判成點擊 / 拖曳)
    e.preventDefault()
    e.stopPropagation()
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
      const wrap = e.currentTarget.closest<HTMLElement>('.cardbox-block-wrap')
      const startIndex = wrap ? topLevelWraps().indexOf(wrap) : -1
      if (wrap && startIndex >= 0) {
        // 群組:清單父項連同後面 indent 更大的子項一起搬(用即時 DOM 索引對 editor.children)
        const count = computeGroupCount(editor, startIndex)
        const allWraps = topLevelWraps()
        const groupWraps = allWraps.slice(startIndex, startIndex + count)
        // 擷取群組全部 block 的 HTML 當浮動預覽(排除把手自己),連同原寬度
        const width = Math.round(wrap.getBoundingClientRect().width)
        const html = groupWraps
          .map((w) => {
            const clone = w.cloneNode(true) as HTMLElement
            clone.querySelector('.cardbox-block-handle')?.remove()
            return clone.innerHTML
          })
          .join('')
        useBlockDnd.getState().start(groupWraps, html, width)
      }
    }
    // 游標位置 → 浮動預覽跟隨 + 更新 drop target(純 Y 軸,永遠有目標)
    useBlockDnd.getState().setCursor(e.clientX, e.clientY)
    useBlockDnd.getState().setDropTarget(dropTargetAtPoint(e.clientY))
  }

  const onHandlePointerUp = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const wasDragging = drag.captured
    dragRef.current = null
    if (!wasDragging) {
      // 純點擊把手(沒拖過 threshold)→ 叫出區塊選單(刪除 / Turn into)。
      // 傳 wrap 元素本身,選單執行動作當下才換算即時索引(L6:數字索引在
      // 選單開著繼續打字時會過期,砍到別的 block)。
      if (wrapEl) {
        const rect = e.currentTarget.getBoundingClientRect()
        useBlockMenu.getState().open(wrapEl, rect.right + 4, rect.top)
      }
      return
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    const target = useBlockDnd.getState().dropTarget
    const gEls = useBlockDnd.getState().groupEls
    useBlockDnd.getState().end()
    if (!target || gEls.length === 0) return
    // 全部用即時 DOM 順序換算索引(DOM 順序 = editor.children 順序,永遠最新)
    const wraps = topLevelWraps()
    const srcStart = wraps.indexOf(gEls[0])
    const count = gEls.length
    const srcEnd = srcStart + count - 1
    const targetIndex = wraps.indexOf(target.el)
    if (srcStart < 0 || targetIndex < 0) return
    // 正規化插入 gap 索引(0..N):before X = X;after X = X+1
    const toIndex = targetIndex + (target.position === 'after' ? 1 : 0)
    // 落在群組自身範圍內(含前後緊鄰邊界)→ 位置沒變,no-op
    if (toIndex >= srcStart && toIndex <= srcEnd + 1) return
    // 整片搬移:先收集群組節點 → 由後往前移除(低索引在移除過程保持有效)→ 插到目標。
    // 目標在群組之後 → 移除 count 個後索引要退 count 格。
    const group: Descendant[] = []
    for (let p = srcStart; p <= srcEnd; p++) group.push(editor.children[p])
    const insertAt = toIndex < srcStart ? toIndex : toIndex - count
    Editor.withoutNormalizing(editor, () => {
      for (let p = srcEnd; p >= srcStart; p--) {
        Transforms.removeNodes(editor, { at: [p] })
      }
      Transforms.insertNodes(editor, group, { at: [insertAt] })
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
  // 原文區是筆記卡的固定區塊,不是一個可以拖走、刪掉、轉換的零件:wrap 保留
  // (三格版位的 CSS 靠 .cardbox-block-wrap:has(> .cardbox-source) 定位),把手不給
  // (2026-10-31 多米:hover 浮出 ⠿ 看起來像可刪的零件)
  if (element.type === 'source' || element.type === 'question-set' || fixedTitle) {
    return (
      <div
        ref={setWrapEl}
        className="cardbox-block-wrap"
        data-fixed-title={fixedTitle ? '' : undefined}
      >
        {children}
      </div>
    )
  }
  return (
    <div
      ref={setWrapEl}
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
