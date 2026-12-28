import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { installTheme } from './themeStore'
import { installAccent } from './accentStore'
// 設計代號(domy-design 產生)排最前面,後面的 CSS 都讀它
import '../design/domy-desktop.css'
import '../design/domy-desktop-plum.css'
// 共用元件樣式排在 App.css 前面:各處用位置選擇器微調(margin、對齊)時蓋得過去
import '../ui/button.css'
import './App.css'
// 蘋果風樣式層一定要排在 App.css 後面,同權重規則才蓋得過去
import './theme-apple.css'
import './theme-apple-overlays.css'
import './theme-apple-chrome.css'
import './theme-apple-toolbar.css'
import './theme-apple-panels.css'
import './theme-apple-sheets.css'
import './theme-apple-illustrations.css'
import './theme-apple-settings.css'
import './theme-apple-versions.css'
import './support/support-composer.css'
import './support/support.css'
import '../card/info/cardInfoColumn.css'
import '../card/cardToolPill.css'
import '../coach/coach.css'
import '../mascot/mascot.css'
import './theme-forced-colors.css'

// 左下的效能統計列(cards / DOM / canvas / draw)是開發用的,正式版不給使用者看
// (2026-10-29 對照設計稿:主畫面左下不該有一條等寬字的除錯資訊)。
// 用 html 屬性開關,不必改 src/canvas/ 裡渲染它的地方
if (import.meta.env.DEV) document.documentElement.dataset.perfHud = ''

// 第一次 render 前就把 data-theme 寫好,深色模式開 app 不會先閃一下白
installTheme()
installAccent()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
