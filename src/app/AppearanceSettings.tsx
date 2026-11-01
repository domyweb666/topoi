import { useThemeStore, type ThemePref } from './themeStore'
import { useAccentStore, type AccentPref } from './accentStore'

// 「外觀」設定分頁(2026-11-01 深色模式):跟隨系統 / 淺色 / 深色。
// 預設跟隨系統;樣子沿用 AI 供應商那三張選項卡(theme-apple-settings.css)

const OPTIONS: { id: ThemePref; title: string; sub: string }[] = [
  { id: 'system', title: '跟隨系統', sub: 'Windows 設定是深色就深色,是淺色就淺色' },
  { id: 'light', title: '淺色', sub: '一直用淺色' },
  { id: 'dark', title: '深色', sub: '一直用深色' },
]

// 強調色(2026-11-01 多米):只在讀得到 Windows 強調色時出現(mac、瀏覽器版固定藕荷)
const ACCENTS: { id: AccentPref; title: string; sub: string }[] = [
  { id: 'brand', title: '藕荷', sub: '整個 app 都用藕記的藕荷色' },
  { id: 'system', title: '跟隨 Windows', sub: '按鈕、勾選、選取框改用 Windows 的強調色' },
]

export function AppearanceSettings() {
  const pref = useThemeStore((s) => s.pref)
  const setPref = useThemeStore((s) => s.setPref)
  const accentPref = useAccentStore((s) => s.pref)
  const setAccentPref = useAccentStore((s) => s.setPref)
  const hasSystemAccent = useAccentStore((s) => s.system !== null)
  // 系統色對比不夠時 pickAccent 會退回藕荷,這裡照實告訴使用者
  const accentFellBack = useAccentStore((s) => s.pref === 'system' && s.system !== null && s.current === null)

  return (
    <>
      <h4 style={{ margin: '4px 0 4px' }}>主題</h4>
      <div role="radiogroup" aria-label="主題" style={{ display: 'flex', gap: 10, margin: '8px 0 4px' }}>
        {OPTIONS.map((o) => (
          <label key={o.id} className={'cardbox-settings-option' + (pref === o.id ? ' is-active' : '')}>
            <input type="radio" name="theme" checked={pref === o.id} onChange={() => setPref(o.id)} />
            <span>
              <span className="cardbox-settings-option-title">{o.title}</span>
              <span className="cardbox-settings-option-sub">{o.sub}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="cardbox-import-hint">
        Windows 的深淺色在「設定 → 個人化 → 色彩 → 選擇您的模式」。卡片的顏色在深色下會跟著換成深底的淡染。
      </p>

      {hasSystemAccent && (
        <>
          <h4 style={{ margin: '20px 0 4px' }}>強調色</h4>
          <div role="radiogroup" aria-label="強調色" style={{ display: 'flex', gap: 10, margin: '8px 0 4px' }}>
            {ACCENTS.map((o) => (
              <label key={o.id} className={'cardbox-settings-option' + (accentPref === o.id ? ' is-active' : '')}>
                <input
                  type="radio"
                  name="accent"
                  checked={accentPref === o.id}
                  onChange={() => setAccentPref(o.id)}
                />
                <span>
                  <span className="cardbox-settings-option-title">{o.title}</span>
                  <span className="cardbox-settings-option-sub">{o.sub}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="cardbox-import-hint">
            {accentFellBack
              ? '你在 Windows 選的強調色在這個主題下字會看不清楚,先用藕荷代替。'
              : 'Windows 的強調色在「設定 → 個人化 → 色彩 → 輔色」。卡片裡的顏色、標題帶、logo 一直是藕荷。'}
          </p>
        </>
      )}
    </>
  )
}
