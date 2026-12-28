import { useEffect, useRef } from 'react'
import { agreeAndSend, declineConsent } from './supportActions'
import { SupportViewer } from './SupportImage'
import { useSupportStore } from './supportStore'

// 疊在設定視窗上面的兩層:第一次傳送前的同意框、放大看圖。
// 開著時 SettingsModal 把設定視窗設成 inert,Tab 跑不到後面去;Esc 由 SupportPane 處理。
export function SupportLayers() {
  const asking = useSupportStore((s) => s.consentFor !== null)
  const viewer = useSupportStore((s) => s.viewer)
  if (viewer) return <SupportViewer blob={viewer} />
  return asking ? <SupportConsent /> : null
}

function SupportConsent() {
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    // 焦點放在框上、不放在「同意並傳送」:剛按完 Ctrl+Enter,手還在 Enter 上,
    // 不能讓那一下順便變成同意
    box.current?.focus()
    return () => document.querySelector<HTMLElement>('.cardbox-support textarea')?.focus()
  }, [])
  return (
    <div className="cardbox-support-layer">
      <section
        ref={box}
        tabIndex={-1}
        className="cardbox-support-consent"
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-consent-title"
        aria-describedby="support-consent-body"
      >
        <h2 id="support-consent-title">傳送前先跟你說</h2>
        <p id="support-consent-body">
          訊息和圖會送到多米的網站 domyweb.org。文字再交給 Anthropic 的 Claude（AI）自動分類，圖不會拿去分類。多米找問題時，可能把對話和圖交給寫程式用的
          AI 工具。傳過之後，打開或切回藕記時，會連網看有沒有新回覆。
        </p>
        <p className="cardbox-support-promise">
          <strong>你的卡片留在這台電腦，不會跟著送出。</strong>
        </p>
        <div className="cardbox-support-consent-actions">
          <span>只問這一次</span>
          <button type="button" className="ui-action" onClick={declineConsent}>
            先不要
          </button>
          <button type="button" className="ui-action is-primary" onClick={agreeAndSend}>
            同意並傳送
          </button>
        </div>
      </section>
    </div>
  )
}
