import { useEffect, useRef, useState } from 'react'
import type { ComponentType, SVGProps } from 'react'
import { useUiStore } from '../store/uiStore'
import { useHistoryStore } from '../history/historyStore'
import { useVoiceStore, voiceCardNow } from '../voice/voiceStore'
import { IconBlank, IconGear, IconMore } from '../card/icons'
import { IconKeyboard, IconMic } from './toolbarIcons'
import { fitAllCardsAnimated } from './canvasNav'
import { newBlankCardAtCenter } from './newCardAtCenter'
import { isMac } from './platform'
import { totalUnread, unreadLabel, useSupportStore } from './support/supportStore'

// 右上角的「更多」(2026-11-15 版面重排,方向 C 浮島)
//
// 以前是頂列太窄時才出現的溢出選單。現在常駐:放「只有快捷鍵、沒有看得見入口」的指令
// (整板塞進畫面、復原、重做、語音輸入),和不值得佔一顆按鈕的(空白卡片、快捷鍵表、設定)。
// 規矩是每個指令至少一個看得見的入口(.uiux-win/02-流程-暫定.md 的「缺什麼」那欄),
// 快捷鍵寫在項目右邊,用滑鼠點的人順路學到。

type Item = {
  label: string
  Icon?: ComponentType<SVGProps<SVGSVGElement>>
  hint?: string
  disabled?: boolean
  // 支援對話有幾則新回覆
  unread?: number
  run: () => void
}

function toggleVoice() {
  const voice = useVoiceStore.getState()
  if (voice.phase === 'recording') void voice.stopAndTranscribe()
  else if (voice.phase === 'idle') void voice.start(voiceCardNow())
}

export function ToolbarMore() {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // 訂閱長度就好:選單開著時做了別的事,復原 / 重做的可不可按要跟著變
  const canUndo = useHistoryStore((s) => s.past.length > 0)
  const canRedo = useHistoryStore((s) => s.future.length > 0)
  const unread = useSupportStore(totalUnread)
  const recording = useVoiceStore((s) => s.phase === 'recording')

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
    // 開了就把焦點放到第一個能按的項目,鍵盤使用者不用再 Tab 進去
    menuRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [pos])

  const toggle = () => {
    if (pos) return setPos(null)
    const r = btnRef.current?.getBoundingClientRect()
    if (r) setPos({ top: r.bottom + 10, right: window.innerWidth - r.right - 6 })
  }

  const mod = isMac ? '⌘' : 'Ctrl'
  const groups: Item[][] = [
    [
      { label: '整板塞進畫面', hint: 'Shift+1', run: fitAllCardsAnimated },
      { label: '復原', hint: `${mod}+Z`, disabled: !canUndo, run: () => useHistoryStore.getState().undo() },
      { label: '重做', hint: `${mod}+Shift+Z`, disabled: !canRedo, run: () => useHistoryStore.getState().redo() },
    ],
    [
      { label: '空白卡片', Icon: IconBlank, run: newBlankCardAtCenter },
      { label: recording ? '停止語音輸入' : '語音輸入', Icon: IconMic, hint: `${mod}+Shift+M`, run: toggleVoice },
    ],
    [
      { label: '快捷鍵', Icon: IconKeyboard, hint: '?', run: () => useUiStore.getState().setSettingsTab('shortcuts') },
      { label: '設定', Icon: IconGear, unread, run: () => useUiStore.getState().setSettingsTab(unread > 0 ? 'support' : 'ai') },
    ],
  ]

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={'ui-btn cardbox-toolbar-btn cardbox-unread-host' + (pos ? ' is-on' : '')}
        aria-label={unread > 0 ? `更多，有 ${unreadLabel(unread)}` : '更多'}
        title="更多:復原、語音輸入、設定…"
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        onClick={toggle}
      >
        <IconMore width={18} height={18} />
        {unread > 0 && <span className="cardbox-unread-dot" aria-hidden />}
      </button>
      {pos && (
        <div ref={menuRef} className="cardbox-canvas-menu cardbox-more-menu" role="menu" style={{ top: pos.top, right: pos.right }}>
          {groups.map((items, gi) => (
            <div key={gi} role="none">
              {gi > 0 && <div className="cardbox-canvas-menu-divider" />}
              {items.map(({ label, Icon, hint, disabled, unread: count = 0, run }) => (
                <button
                  key={label}
                  type="button"
                  role="menuitem"
                  className="cardbox-canvas-menu-item"
                  disabled={disabled}
                  onClick={() => {
                    setPos(null)
                    run()
                  }}
                >
                  {Icon ? <Icon width={16} height={16} /> : <span className="cardbox-menu-noicon" />}
                  <span className="label">{label}</span>
                  {count > 0 && (
                    <span className="cardbox-unread-count" aria-label={unreadLabel(count)}>
                      {count}
                    </span>
                  )}
                  {hint && <span className="hint">{hint}</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
