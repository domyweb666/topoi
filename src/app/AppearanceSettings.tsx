import { useThemeStore, type ThemePref } from './themeStore'

// 「外觀」設定分頁(2026-11-01 深色模式):跟隨系統 / 淺色 / 深色。
// 預設跟隨系統;樣子沿用 AI 供應商那三張選項卡(theme-apple-settings.css)

const OPTIONS: { id: ThemePref; title: string; sub: string }[] = [
  { id: 'system', title: '跟隨系統', sub: 'Windows 設定是深色就深色,是淺色就淺色' },
  { id: 'light', title: '淺色', sub: '一直用淺色' },
  { id: 'dark', title: '深色', sub: '一直用深色' },
]

export function AppearanceSettings() {
  const pref = useThemeStore((s) => s.pref)
  const setPref = useThemeStore((s) => s.setPref)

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
    </>
  )
}
