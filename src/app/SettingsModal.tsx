import { useEffect, useRef } from 'react'
import { useDialogStore } from './dialogStore'
import { useUiStore, type SettingsTab } from '../store/uiStore'
import { AiProviderSettings } from './AiProviderSettings'
import { DataBackupSettings } from './DataSettings'
import { ShortcutsSettings } from './ShortcutsSettings'
import { GettingStartedSettings } from './GettingStartedSettings'
import { AppearanceSettings } from './AppearanceSettings'
import { IconAi } from '../card/icons'
import { IconAppearance, IconBook, IconChat, IconFolder, IconKeyboard } from './toolbarIcons'
import { SupportPane } from './support/SupportPane'
import { SupportLayers } from './support/SupportConsent'
import { totalUnread, unreadLabel, useSupportStore } from './support/supportStore'

// 統一設定 modal(2026-07-02)。分頁:
//   ai   — AI 供應商(claude CLI / OpenAI 相容 API)
//   appearance — 外觀(跟隨系統 / 淺色 / 深色,2026-11-01)
//   support — 支援對話(2026-12-28):標題列會變,右半邊整塊交給 SupportPane
//   data — 資料與備份(原 DataMenu:雲端資料夾 / 備份還原)
// 2026-10-29 改成 macOS「系統設定」版型:左側分類清單 + 右側內容,
// 分頁一多(已經四個)橫排 tab 會擠,直排清單也比較好掃。
// 遮罩沿用 .cardbox-import-overlay(z-index 與點外面關閉的行為一致)。

// 圖示方塊統一用品牌藕荷(CSS 裡),不再一個分頁一種色相 —— 四個不相干的顏色
// 擺在一起只是雜訊,而且「現在在哪一頁」已經由整列底色講完了
const TABS: { id: SettingsTab; label: string; Icon: typeof IconBook }[] = [
  { id: 'guide', label: '新手上路', Icon: IconBook },
  { id: 'appearance', label: '外觀', Icon: IconAppearance },
  { id: 'ai', label: 'AI 供應商', Icon: IconAi },
  { id: 'data', label: '資料與備份', Icon: IconFolder },
  { id: 'shortcuts', label: '快捷鍵', Icon: IconKeyboard },
  { id: 'support', label: '支援對話', Icon: IconChat },
]

export function SettingsModal() {
  const tab = useUiStore((s) => s.settingsTab)
  if (!tab) return null
  return <SettingsModalInner tab={tab} />
}

function SettingsModalInner({ tab }: { tab: SettingsTab }) {
  const setTab = useUiStore((s) => s.setSettingsTab)
  const unread = useSupportStore(totalUnread)
  // 同意框或放大的圖疊在上面時,後面整個設定視窗不能互動
  const covered = useSupportStore((s) => s.consentFor !== null || s.viewer !== null)
  const overlayRef = useRef<HTMLDivElement>(null)

  // 對話框要「進得去、出得來、回得去」(Windows UIUX 第三次審查第 12 條):
  // 開啟時焦點移進第一個分頁鈕、對話框以外的一切設 inert(Tab 與讀屏都跳不出去),
  // 關閉時焦點回到開它的那顆鈕。分頁切換不重跑(只掛一次)。
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const overlay = overlayRef.current
    const siblings = Array.from(overlay?.parentElement?.children ?? []).filter(
      (el): el is HTMLElement => el !== overlay && el instanceof HTMLElement,
    )
    for (const el of siblings) el.inert = true
    overlay?.querySelector<HTMLElement>('.cardbox-settings-nav-item')?.focus()
    return () => {
      for (const el of siblings) el.inert = false
      opener?.focus?.({ preventScroll: true })
    }
  }, [])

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

  const closeButton = (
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
  )

  return (
    <div
      ref={overlayRef}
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
        inert={covered}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <nav className="cardbox-settings-nav" aria-label="設定分類">
          <h2 className="cardbox-settings-nav-title">設定</h2>
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={'cardbox-settings-nav-item' + (tab === id ? ' is-active' : '')}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
            >
              <span className="cardbox-settings-nav-icon">
                <Icon width={14} height={14} />
              </span>
              {label}
              {id === 'support' && unread > 0 && (
                <span className="cardbox-unread-count" aria-label={unreadLabel(unread)}>
                  {unread}
                </span>
              )}
            </button>
          ))}
        </nav>

        {tab === 'support' ? (
          <SupportPane closeButton={closeButton} />
        ) : (
          <section className="cardbox-settings-pane">
            <header className="cardbox-settings-pane-header">
              <h1>{TABS.find((t) => t.id === tab)?.label}</h1>
              {closeButton}
            </header>
            <div className="cardbox-settings-content">
              {tab === 'guide' ? (
                <GettingStartedSettings />
              ) : tab === 'appearance' ? (
                <AppearanceSettings />
              ) : tab === 'ai' ? (
                <AiProviderSettings />
              ) : tab === 'data' ? (
                <DataBackupSettings />
              ) : (
                <ShortcutsSettings />
              )}
            </div>
          </section>
        )}
      </div>
      <SupportLayers />
    </div>
  )
}
