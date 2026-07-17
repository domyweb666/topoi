import { useCallback, useState } from 'react'
import { Editor, Transforms } from 'slate'
import { ReactEditor, type RenderElementProps } from 'slate-react'
import type { TableElement } from '../markdown'
import { TableView } from '../TableView'

// Slate void block 的編輯介面:雙擊變 textarea,blur 寫回 raw
// 為什麼不用巢狀 cell?Slate 巢狀 + IME + selection 邊界太多坑;
// §5.2 也不准動 ime.ts。退化方案:cell 純文字、整塊一段 raw md。
export function TableVoid({
  editor,
  element,
  attributes,
  children,
}: {
  editor: Editor
  element: TableElement
  attributes: RenderElementProps['attributes']
  children: React.ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(element.raw)

  const commit = useCallback(() => {
    setEditing(false)
    if (draft === element.raw) return
    try {
      const path = ReactEditor.findPath(editor, element)
      Transforms.setNodes(editor, { raw: draft }, { at: path })
    } catch {
      // ignore
    }
  }, [draft, editor, element])

  return (
    <div {...attributes} className="cardbox-table-block">
      <div contentEditable={false} className="cardbox-table-shell">
        {editing ? (
          <textarea
            className="cardbox-table-edit"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              // Ctrl/Cmd+Enter 收工;Tab 直接讓 textarea 接管(輸入 \t)
              if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key === 'Enter') {
                e.preventDefault()
                commit()
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                setDraft(element.raw)
                setEditing(false)
              }
            }}
          />
        ) : (
          <div onDoubleClick={() => setEditing(true)} title="雙擊編輯表格">
            <TableView raw={element.raw} />
          </div>
        )}
      </div>
      {children}
    </div>
  )
}
