import { useThemeStore, type ThemePref } from './themeStore'
import { useAccentStore, type AccentPref } from './accentStore'
import { FULL_CARD_ZOOM_DEFAULT, FULL_CARD_ZOOM_OPTIONS, useUiStore } from '../store/uiStore'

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

// 試用(2026-11-02 多米要比對):拉遠時卡片標題放大。比完留一種,這組選項跟 uiStore.titleGrow 一起拿掉
const TITLE_SIZES: { grow: boolean; title: string; sub: string }[] = [
  { grow: false, title: '跟著縮小', sub: '拉遠時標題跟卡片一起縮,最小 10px' },
  { grow: true, title: '放大(試用)', sub: '拉遠時標題慢慢變大,卡片太窄才縮回來' },
]

export function AppearanceSettings() {
  const pref = useThemeStore((s) => s.pref)
  const setPref = useThemeStore((s) => s.setPref)
  const accentPref = useAccentStore((s) => s.pref)
  const setAccentPref = useAccentStore((s) => s.setPref)
  const hasSystemAccent = useAccentStore((s) => s.system !== null)
  // 系統色對比不夠時 pickAccent 會退回藕荷,這裡照實告訴使用者
  const accentFellBack = useAccentStore((s) => s.pref === 'system' && s.system !== null && s.current === null)
  const fullCardZoom = useUiStore((s) => s.fullCardZoom)
  const setFullCardZoom = useUiStore((s) => s.setFullCardZoom)
  const titleGrow = useUiStore((s) => s.titleGrow)
  const setTitleGrow = useUiStore((s) => s.setTitleGrow)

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

      {/* 完整卡片的門檻(2026-11-02 多米):縮放比這個小,卡片只畫標題和灰線 */}
      <h4 style={{ margin: '20px 0 4px' }}>完整卡片</h4>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0 4px' }}>
        縮放到
        <select value={fullCardZoom} onChange={(e) => setFullCardZoom(Number(e.target.value))}>
          {FULL_CARD_ZOOM_OPTIONS.map((z) => (
            <option key={z} value={z}>
              {Math.round(z * 100)}%{z === FULL_CARD_ZOOM_DEFAULT ? '(預設)' : ''}
            </option>
          ))}
        </select>
        以上,卡片顯示完整內容
      </label>
      <p className="cardbox-import-hint">
        比這個比例小的時候,卡片只畫標題和灰線,平移比較順。比例設得越低,同一個畫面裡的完整卡片越多;卡片很多又擠在一起的地方,拖動白板可能會頓。
      </p>

      <h4 style={{ margin: '20px 0 4px' }}>拉遠時的標題</h4>
      <div role="radiogroup" aria-label="拉遠時的標題" style={{ display: 'flex', gap: 10, margin: '8px 0 4px' }}>
        {TITLE_SIZES.map((o) => (
          <label key={o.title} className={'cardbox-settings-option' + (titleGrow === o.grow ? ' is-active' : '')}>
            <input type="radio" name="titleGrow" checked={titleGrow === o.grow} onChange={() => setTitleGrow(o.grow)} />
            <span>
              <span className="cardbox-settings-option-title">{o.title}</span>
              <span className="cardbox-settings-option-sub">{o.sub}</span>
            </span>
          </label>
        ))}
      </div>
    </>
  )
}
