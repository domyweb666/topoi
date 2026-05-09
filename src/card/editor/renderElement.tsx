import { Editor, Transforms } from 'slate'
import { ReactEditor, type RenderElementProps } from 'slate-react'
import {
  computeNumberedIndex,
} from '../markdown'
import type {
  CardRefElement,
  CardboxElement,
  ListItemElement,
  NumberedListItemElement,
  TableElement,
  TodoItemElement,
} from '../markdown'
import { CardRefChip } from '../CardRefChip'
import { TableVoid } from './TableVoid'

// 純 element 視覺(不含 DnD wrapper)— heading / list-item / numbered / quote / code / paragraph
// 為什麼要傳 editor:numbered-list-item 序號是「同卡內前面連續同 indent 數第幾個」,
// 必須讀 editor.children 重算,沒法從 element 自己得到。
export function renderElementInner(
  editor: Editor,
  { attributes, children, element }: RenderElementProps,
) {
  switch (element.type) {
    case 'heading-1':
      return <h1 {...attributes}>{children}</h1>
    case 'heading-2':
      return <h2 {...attributes}>{children}</h2>
    case 'heading-3':
      return <h3 {...attributes}>{children}</h3>
    case 'list-item': {
      const indent = (element as ListItemElement).indent ?? 0
      return (
        <div
          className="cardbox-edit-li"
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          {children}
        </div>
      )
    }
    case 'todo-item': {
      const todo = element as TodoItemElement
      const indent = todo.indent ?? 0
      const onCheckboxChange = () => {
        try {
          const path = ReactEditor.findPath(editor, element)
          Transforms.setNodes(editor, { checked: !todo.checked }, { at: path })
        } catch {
          // findPath 偶爾在 unmount 期間失敗,忽略
        }
      }
      return (
        <div
          className={`cardbox-edit-li cardbox-edit-todo${todo.checked ? ' is-checked' : ''}`}
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          <span contentEditable={false} className="cardbox-todo-checkbox">
            <input
              type="checkbox"
              checked={todo.checked}
              onChange={onCheckboxChange}
              // 禁止點擊冒泡到 wrap 觸發拖曳 / 進入編輯
              onMouseDown={(e) => e.preventDefault()}
            />
          </span>
          {children}
        </div>
      )
    }
    case 'numbered-list-item': {
      const indent = (element as NumberedListItemElement).indent ?? 0
      let n = 1
      try {
        const path = ReactEditor.findPath(editor, element)
        if (path.length === 1) {
          n = computeNumberedIndex(editor.children as readonly CardboxElement[], path[0])
        }
      } catch {
        // findPath 在 element unmount 期間偶爾會丟,fallback 到 1
      }
      return (
        <div
          className="cardbox-edit-li cardbox-edit-numbered"
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          <span contentEditable={false} className="cardbox-numbered-marker">
            {n}.
          </span>
          {children}
        </div>
      )
    }
    case 'table':
      return (
        <TableVoid
          editor={editor}
          element={element as TableElement}
          attributes={attributes}
        >
          {children}
        </TableVoid>
      )
    case 'card-ref': {
      // inline void:外層 span 帶 attributes(Slate 要求),
      // 內層 chip 用 contentEditable={false} 避免被當成可編輯文字
      const ref = element as CardRefElement
      return (
        <span {...attributes} className="cardbox-card-ref-wrap">
          <span contentEditable={false}>
            <CardRefChip targetId={ref.targetId} />
          </span>
          {children}
        </span>
      )
    }
    case 'block-quote':
      return <blockquote {...attributes}>{children}</blockquote>
    case 'code-block':
      return (
        <pre {...attributes}>
          <code>{children}</code>
        </pre>
      )
    default:
      return <p {...attributes}>{children}</p>
  }
}
