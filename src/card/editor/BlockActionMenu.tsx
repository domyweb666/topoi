import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Editor, Transforms } from 'slate'
import type { Path } from 'slate'
import { useBlockMenu } from './blockMenuStore'
import { SLASH_ITEMS, type SlashItem } from '../SlashMenu'

// 點 block 把手(非拖曳)叫出的小選單。只有兩類功能:刪除 + Turn into(轉換型別)。
// Turn into 重用 slash 的區塊型別,濾掉 table / toggle(那兩種是結構型 void,
// 直接 setNodes 會壞掉,不適合當「就地轉換」)。

const TURN_INTO: SlashItem[] = SLASH_ITEMS.filter(
  (i) => i.type !== 'table' && i.type !== 'toggle',
)

function turnInto(editor: Editor, path: Path, type: SlashItem['type']) {
  if (type === 'todo-item') {
    Transforms.setNodes(editor, { type: 'todo-item', checked: false }, { at: path })
  } else {
    Transforms.setNodes(editor, { type }, { at: path })
    // 從 todo 切走時清掉殘留 checked,避免型別污染
    Transforms.unsetNodes(editor, 'checked', { at: path })
  }
}

function deleteBlock(editor: Editor, path: Path) {
  const isLast = editor.children.length <= 1
  Transforms.removeNodes(editor, { at: path })
  // 刪掉唯一一個 block 會讓編輯器沒有任何節點 → 補一個空段落
  if (isLast) {
    Transforms.insertNodes(editor, { type: 'paragraph', children: [{ text: '' }] }, { at: [0] })
  }
}

export function BlockActionMenu({ editor }: { editor: Editor }) {
  const path = useBlockMenu((s) => s.path)
  const x = useBlockMenu((s) => s.x)
  const y = useBlockMenu((s) => s.y)
  const close = useBlockMenu((s) => s.close)

  useEffect(() => {
    if (!path) return
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null
      if (!el || !el.closest('.cardbox-block-menu')) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
      }
    }
    // setTimeout 0:避開觸發本次 open 的那個 mouseup / pointerup 立刻又關掉
    const t = window.setTimeout(() => window.addEventListener('mousedown', onDown), 0)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [path, close])

  if (!path) return null

  const MENU_W = 200
  const px = Math.min(x, window.innerWidth - MENU_W - 8)
  const py = Math.min(Math.max(8, y), window.innerHeight - 420)

  return createPortal(
    <div className="cardbox-block-menu" style={{ left: px, top: Math.max(8, py) }}>
      <button
        type="button"
        className="cardbox-block-menu-item danger"
        onMouseDown={(e) => {
          e.preventDefault()
          deleteBlock(editor, path)
          close()
        }}
      >
        <span className="ic">🗑</span>
        <span>刪除</span>
      </button>
      <div className="cardbox-block-menu-divider" />
      <div className="cardbox-block-menu-label">轉換為</div>
      {TURN_INTO.map((item) => (
        <button
          key={item.id}
          type="button"
          className="cardbox-block-menu-item"
          onMouseDown={(e) => {
            e.preventDefault()
            turnInto(editor, path, item.type)
            close()
          }}
        >
          <span className="ic">{item.icon}</span>
          <span>{item.label}</span>
        </button>
      ))}
    </div>,
    document.body,
  )
}
