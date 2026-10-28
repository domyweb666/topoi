import { useEffect } from 'react'
import { useDialogStore } from './dialogStore'
import { useUiStore, type SettingsTab } from '../store/uiStore'
import { AiProviderSettings } from './AiProviderSettings'
import { DataBackupSettings } from './DataSettings'
import { ShortcutsSettings } from './ShortcutsSettings'
import { GettingStartedSettings } from './GettingStartedSettings'
import { IconAi } from '../card/icons'
import { IconBook, IconFolder, IconKeyboard } from './toolbarIcons'

// 統一設定 modal(2026-07-02)。分頁:
//   ai   — AI 供應商(claude CLI / OpenAI 相容 API)
//   data — 資料與備份(原 DataMenu:雲端資料夾 / 備份還原)
// 2026-10-29 改成 macOS「系統設定」版型:左側分類清單 + 右側內容,
// 分頁一多(已經四個)橫排 tab 會擠,直排清單也比較好掃。
// 遮罩沿用 .cardbox-import-overlay(z-index 與點外面關閉的行為一致)。

const TABS: { id: SettingsTab; label: string; Icon: typeof IconBook; tint: string }[] = [
  { id: 'guide', label: '新手上路', Icon: IconBook, tint: '#5e7a6b' },
  { id: 'ai', label: 'AI 供應商', Icon: IconAi, tint: '#8b5a71' },
  { id: 'data', label: '資料與備份', Icon: IconFolder, tint: '#3a6ea5' },
  { id: 'shortcuts', label: '快捷鍵', Icon: IconKeyboard, tint: '#636366' },
]

export function SettingsModal() {
  const tab = useUiStore((s) => s.settingsTab)
  if (!tab) return null
  return <SettingsModalInner tab={tab} />
}

function SettingsModalInner({ tab }: { tab: SettingsTab }) {
  const setTab = useUiStore((s) => s.setSettingsTab)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // confirm 對話框開著時 Esc 只該關 confirm(M25)。AppDialogs 的監聽
        // 在 confirm 推入時才註冊,一定排在這個監聽之後,所以這裡讀得到
        // 「還沒被 resolve」的 confirms
        if (useDialogStore.getState().confirms.length > 0) return
        e.preventDefault()
        setTab(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setTab])

  return (
    <div
      className="cardbox-import-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setTab(null)
      }}
    >
      <div
        className="cardbox-settings"
        role="dialog"
        aria-modal="true"
        aria-label="設定"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <nav className="cardbox-settings-nav" aria-label="設定分類">
          <h2 className="cardbox-settings-nav-title">設定</h2>
          {TABS.map(({ id, label, Icon, tint }) => (
            <button
              key={id}
              type="button"
              className={'cardbox-settings-nav-item' + (tab === id ? ' is-active' : '')}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
            >
              <span className="cardbox-settings-nav-icon" style={{ background: tint }}>
                <Icon width={14} height={14} />
              </span>
              {label}
            </button>
          ))}
        </nav>

        <section className="cardbox-settings-pane">
          <header className="cardbox-settings-pane-header">
            <h1>{TABS.find((t) => t.id === tab)?.label}</h1>
            <button
              type="button"
              className="cardbox-settings-close"
              aria-label="關閉設定"
              title="關閉(Esc)"
              onClick={() => setTab(null)}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                <path d="M2 2l6 6M8 2l-6 6" />
              </svg>
            </button>
          </header>
          <div className="cardbox-settings-content">
            {tab === 'guide' ? (
              <GettingStartedSettings />
            ) : tab === 'ai' ? (
              <AiProviderSettings />
            ) : tab === 'data' ? (
              <DataBackupSettings />
            ) : (
              <ShortcutsSettings />
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
