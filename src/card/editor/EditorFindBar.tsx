import { useEffect, useRef } from 'react'

// 卡內 Find UI:浮在編輯器右上,小搜尋框 + 計數 + 上下一個 + 關閉
// 鍵盤:Enter / ↓ 下一個,Shift+Enter / ↑ 上一個,Esc 關閉
// 為什麼用 onKeyDown 在這層攔截:這個 input 不在 Slate 內,需要自己處理導航

interface Props {
  query: string
  onQueryChange: (q: string) => void
  matchCount: number
  activeIndex: number // 0-based
  onNext: () => void
  onPrev: () => void
  onClose: () => void
}

export function EditorFindBar({
  query,
  onQueryChange,
  matchCount,
  activeIndex,
  onNext,
  onPrev,
  onClose,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)

  // 開啟時 autofocus + select all
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.focus()
    el.select()
  }, [])

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) onPrev()
      else onNext()
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      onNext()
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      onPrev()
      return
    }
  }

  // 整個 bar 不要冒泡到 Slate 編輯器(避免按 ↑↓ 影響游標)
  const stop = (e: React.PointerEvent | React.MouseEvent) => {
    e.stopPropagation()
  }

  const label = matchCount === 0
    ? (query ? '0 個結果' : '')
    : `${activeIndex + 1} / ${matchCount}`

  return (
    <div
      className="cardbox-find-bar"
      onPointerDown={stop}
      onMouseDown={stop}
      contentEditable={false}
    >
      <input
        ref={inputRef}
        type="text"
        className="cardbox-find-input"
        placeholder="搜尋卡片內…"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={onKeyDown}
        autoComplete="off"
        spellCheck={false}
      />
      <span className="cardbox-find-count">{label}</span>
      <button
        type="button"
        className="ui-btn is-sm cardbox-find-btn"
        onClick={onPrev}
        title="上一個 (Shift+Enter)"
        disabled={matchCount === 0}
        tabIndex={-1}
      >
        ↑
      </button>
      <button
        type="button"
        className="ui-btn is-sm cardbox-find-btn"
        onClick={onNext}
        title="下一個 (Enter)"
        disabled={matchCount === 0}
        tabIndex={-1}
      >
        ↓
      </button>
      <button
        type="button"
        className="ui-btn is-sm cardbox-find-btn"
        onClick={onClose}
        title="關閉 (Esc)"
        tabIndex={-1}
      >
        ×
      </button>
    </div>
  )
}
