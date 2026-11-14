import { useEffect, useRef, useState } from 'react'
import { useUiStore } from '../store/uiStore'
import { IconAi, IconGear, IconMore } from '../card/icons'
import { IconPlus, IconTimeMachine } from './toolbarIcons'
import { newCardAtCenter } from './newCardAtCenter'
import { openTimeMachine } from './timeMachine'
import { isMac } from './platform'

// 頂列的「更多」(2026-11-01 第三次審查第 5 條):卡片庫開著、視窗又窄時,頂列只剩三百多 px,
// 時光機、問 AI、設定收進這顆鈕,不跟搜尋擠成一團(W2-4:窄時依序收進「更多」,不重疊)。
// 收不收由 CSS 容器查詢決定(theme-apple-toolbar.css 的 toolbar ≤ 360px),這顆鈕平常是 display:none

export function ToolbarMore() {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const aiOpen = useUiStore((s) => s.aiPanelOpen)

  useEffect(() => {
    if (!pos) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return
      setPos(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setPos(null)
      btnRef.current?.focus()
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    // 開了就把焦點放到第一個看得到的項目(「新卡片」那項平常藏著),鍵盤使用者不用再 Tab 進去
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('button') ?? [])
    items.find((b) => b.offsetParent !== null)?.focus()
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [pos])

  const toggle = () => {
    if (pos) return setPos(null)
    const r = btnRef.current?.getBoundingClientRect()
    if (r) setPos({ top: r.bottom + 6, right: window.innerWidth - r.right })
  }
  const run = (fn: () => void) => () => {
    setPos(null)
    fn()
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="cardbox-toolbar-btn cardbox-toolbar-more"
        aria-label="更多"
        title="更多"
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        onClick={toggle}
      >
        <IconMore width={18} height={18} />
      </button>
      {pos && (
        <div ref={menuRef} className="cardbox-canvas-menu" role="menu" style={{ top: pos.top, right: pos.right }}>
          {/* 頂列窄到連「新卡片」都放不下(≤ 200px)才出現,其餘時候頂列上那顆還在 */}
          <button
            type="button"
            role="menuitem"
            className="cardbox-canvas-menu-item cardbox-toolbar-more-new"
            onClick={run(newCardAtCenter)}
          >
            <IconPlus width={16} height={16} />
            <span className="label">新卡片</span>
          </button>
          <button type="button" role="menuitem" className="cardbox-canvas-menu-item" onClick={run(openTimeMachine)}>
            <IconTimeMachine width={16} height={16} />
            <span className="label">時光機</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="cardbox-canvas-menu-item"
            onClick={run(() => useUiStore.getState().toggleAiPanel())}
          >
            <IconAi width={16} height={16} />
            <span className="label">{aiOpen ? '關閉 AI 助理' : '問 AI'}</span>
            <span className="hint">{isMac ? '⌘' : 'Ctrl'}+Shift+L</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="cardbox-canvas-menu-item"
            onClick={run(() => useUiStore.getState().setSettingsTab('ai'))}
          >
            <IconGear width={16} height={16} />
            <span className="label">設定</span>
          </button>
        </div>
      )}
    </>
  )
}
