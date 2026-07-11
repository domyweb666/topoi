import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Editor, Transforms } from 'slate'
import { useBlockMenu } from './blockMenuStore'
import { topLevelWraps } from './blockDnd'
import { SLASH_ITEMS, type SlashItem } from '../slashItems'

// 點 block 把手(非拖曳)叫出的小選單。只有兩類功能:刪除 + Turn into(轉換型別)。
// Turn into 重用 slash 的區塊型別,濾掉 table / toggle(那兩種是結構型 void,
// 直接 setNodes 會壞掉,不適合當「就地轉換」)。
// L6:選單只記 wrap 元素,執行動作當下才用 topLevelWraps().indexOf(el) 換算
// 即時索引(= editor.children 索引);元素已不在 DOM 就靜默關閉。

const TURN_INTO: SlashItem[] = SLASH_ITEMS.filter(
  (i) => i.type !== 'table' && i.type !== 'toggle',
)

function turnInto(editor: Editor, index: number, type: SlashItem['type']) {
  if (type === 'todo-item') {
    Transforms.setNodes(editor, { type: 'todo-item', checked: false }, { at: [index] })
  } else {
    Transforms.setNodes(editor, { type }, { at: [index] })
    // 從 todo 切走時清掉殘留 checked,避免型別污染
    Transforms.unsetNodes(editor, 'checked', { at: [index] })
  }
}

function deleteBlock(editor: Editor, index: number) {
  const isLast = editor.children.length <= 1
  Transforms.removeNodes(editor, { at: [index] })
  // 刪掉唯一一個 block 會讓編輯器沒有任何節點 → 補一個空段落
  if (isLast) {
    Transforms.insertNodes(editor, { type: 'paragraph', children: [{ text: '' }] }, { at: [0] })
  }
}

export function BlockActionMenu({ editor }: { editor: Editor }) {
  const el = useBlockMenu((s) => s.el)
  const x = useBlockMenu((s) => s.x)
  const y = useBlockMenu((s) => s.y)
  const close = useBlockMenu((s) => s.close)

  useEffect(() => {
    if (!el) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (!t || !t.closest('.cardbox-block-menu')) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close()
        return
      }
      // 選單開著編輯器仍有 focus,繼續打字會讓 block 位移(L6)——
      // 任何按鍵直接關選單,行為對齊 Notion / Heptabase
      close()
    }
    // setTimeout 0:避開觸發本次 open 的那個 mouseup / pointerup 立刻又關掉
    const t = window.setTimeout(() => window.addEventListener('mousedown', onDown), 0)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [el, close])

  if (!el) return null

  // 動作執行的共用前置:換算即時索引;wrap 已不在 DOM(block 被打字合併/刪掉)→ 靜默關閉
  const withLiveIndex = (fn: (index: number) => void) => {
    const i = topLevelWraps().indexOf(el)
    if (i >= 0) fn(i)
    close()
  }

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
          withLiveIndex((i) => deleteBlock(editor, i))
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
            withLiveIndex((i) => turnInto(editor, i, item.type))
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
