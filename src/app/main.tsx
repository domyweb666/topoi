import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './App.css'
// 蘋果風樣式層一定要排在 App.css 後面,同權重規則才蓋得過去
import './theme-apple.css'
import './theme-apple-overlays.css'
import './theme-apple-chrome.css'
import './theme-apple-sheets.css'
import './theme-apple-illustrations.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
