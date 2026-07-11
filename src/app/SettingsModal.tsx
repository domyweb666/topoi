import { useEffect } from 'react'
import { useDialogStore } from './dialogStore'
import { useUiStore, type SettingsTab } from '../store/uiStore'
import { AiProviderSettings } from './AiProviderSettings'
import { DataBackupSettings } from './DataSettings'
import { ShortcutsSettings } from './ShortcutsSettings'
import { GettingStartedSettings } from './GettingStartedSettings'

// 統一設定 modal(2026-07-02)。分頁:
//   ai   — AI 供應商(claude CLI / OpenAI 相容 API)
//   data — 資料與備份(原 DataMenu:雲端資料夾 / 備份還原 / Git 同步)
// 沿用 ImportModal 的 .cardbox-import-* 樣式,維持外觀一致。

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'guide', label: '新手上路' },
  { id: 'ai', label: 'AI 供應商' },
  { id: 'data', label: '資料與備份' },
  { id: 'shortcuts', label: '快捷鍵' },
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
      <div className="cardbox-import-modal" onMouseDown={(e) => e.stopPropagation()}>
        <header className="cardbox-import-header">
          <span>設定</span>
          <button type="button" className="cardbox-sidebar-close" onClick={() => setTab(null)}>
            ×
          </button>
        </header>

        <nav className="cardbox-import-tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={'cardbox-sidebar-tab' + (tab === t.id ? ' is-active' : '')}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="cardbox-import-body">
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

        <footer className="cardbox-import-footer">
          <button type="button" onClick={() => setTab(null)}>
            關閉
          </button>
        </footer>
      </div>
    </div>
  )
}
