import { useEffect, type ReactNode } from 'react'
import { useUiStore } from '../../store/uiStore'
import { declineConsent, enterSupport } from './supportActions'
import { forgetImages } from './supportImages'
import { NEW, setView, useSupportStore } from './supportStore'
import { SupportList } from './SupportList'
import { SupportNew, SupportThread } from './SupportThread'

// 設定視窗的「支援對話」分頁:清單、某張對話、回報新問題,在同一格裡切換。
// 標題列每種畫面不一樣(對話有「全部」返回鈕),所以整個右半邊都由這裡畫,
// 關閉鈕由 SettingsModal 傳進來。

export function SupportPane({ closeButton }: { closeButton: ReactNode }) {
  const view = useSupportStore((s) => s.view)

  useEffect(() => {
    void enterSupport()
    return () => {
      forgetImages()
      useSupportStore.setState({ viewer: null, consentFor: null })
      // 切到別的分頁再回來,停在原本那張;整個設定關掉就回到清單,
      // 免得下次打開直接落在某張對話、被當成讀過
      if (useUiStore.getState().settingsTab === null) setView(null)
    }
  }, [])

  // 這個分頁開著時,按鍵不能傳到白板的全域快捷鍵(刪卡、復原、方向鍵微移…)。
  // 掛在 document 的 bubble 階段:輸入框和 React 都處理完了,window 上的還沒輪到。
  // 焦點掉到 body 時(按過的按鈕被換掉)也擋得住,只在面板上攔就漏了這種。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return e.stopPropagation()
      // 注音選字中的 Esc 是取消選字
      if (e.isComposing || e.keyCode === 229) return e.stopPropagation()
      const s = useSupportStore.getState()
      if (!s.viewer && !s.consentFor) return // 交給 SettingsModal 關視窗
      e.preventDefault()
      e.stopPropagation()
      if (s.viewer) useSupportStore.setState({ viewer: null })
      else declineConsent()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <section className="cardbox-settings-pane cardbox-support">
      {view === 'list' ? (
        <SupportList closeButton={closeButton} />
      ) : view === NEW ? (
        <SupportNew closeButton={closeButton} />
      ) : view ? (
        <SupportThread key={view} id={view} closeButton={closeButton} />
      ) : (
        <header className="cardbox-settings-pane-header">
          <h1>支援對話</h1>
          {closeButton}
        </header>
      )}
    </section>
  )
}
