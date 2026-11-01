import { useEffect, useState } from 'react'
import { ILLUSTRATIONS } from '../assets/illustrations'
import { returnFromTimeMachine, useTimeMachineNotice } from './timeMachine'
import { jumpToCard } from './canvasNav'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { useLinkSelection } from '../link/linkSelection'

// 按「時光機」後在工具列下方浮出的提示卡:插圖 + 哪張卡 + 多久沒動過
// (2026-11-01 多米:要看得出是哪張卡)。點卡片那塊再跳回那張卡(給已經滑走的人用)。
//
// 「回到剛剛的位置」(2026-11-01 第三次審查第 1 條):跳走前的鏡頭存在 timeMachine 的 back,
// 6 秒後提示卡縮成只剩這顆鈕和 ×,一直留到退完或按 × 為止 —— 返回的路不能自己消失。
// Esc 也能退一層,但只在 Esc 沒別的事做時(沒在編輯、沒選卡、沒選連線、沒開選單 / 對話框)

const SHOW_MS = 6000

// 開著選單或對話框時 Esc 是要關它們
const OVERLAY_SELECTOR = '[role="dialog"], [aria-modal="true"], .cardbox-canvas-menu, .cardbox-context-menu'

export function TimeMachineHud() {
  const notice = useTimeMachineNotice((s) => s.notice)
  const backCount = useTimeMachineNotice((s) => s.back.length)
  const clear = useTimeMachineNotice((s) => s.clear)
  // 縮成小鈕的那顆提示卡是哪一次抽的(nonce);換一次抽卡就重新完整顯示
  const [compactNonce, setCompactNonce] = useState<number | null>(null)

  useEffect(() => {
    if (!notice) return
    const t = window.setTimeout(() => setCompactNonce(notice.nonce), SHOW_MS)
    return () => window.clearTimeout(t)
  }, [notice])

  useEffect(() => {
    if (backCount === 0) return
    // capture:要在白板的 Esc(清選取)之前看狀態,不然選取剛被清掉就會連退一層
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      if (useEditingStore.getState().editingCardId !== null) return
      if (useSelectionStore.getState().selectedIds.size > 0) return
      if (useLinkSelection.getState().selectedLinkId !== null) return
      if (document.querySelector(OVERLAY_SELECTOR)) return
      returnFromTimeMachine()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [backCount])

  if (!notice) return null
  const compact = compactNonce === notice.nonce
  return (
    <div key={notice.nonce} className={'cardbox-timemachine-hud' + (compact ? ' is-compact' : '')} role="status">
      {!compact && (
        <button
          type="button"
          className="cardbox-timemachine-main"
          title="點一下回到這張卡"
          onClick={() => jumpToCard(notice.cardId, true)}
        >
          <img src={ILLUSTRATIONS.timeMachine} alt="" width={56} height={56} />
          <span className="cardbox-timemachine-text">
            <strong>{notice.title}</strong>
            <span>{notice.days !== null ? `這張卡 ${notice.days} 天沒動過了` : '翻到一張比較舊的卡'}</span>
          </span>
        </button>
      )}
      {backCount > 0 && (
        <button
          type="button"
          className="cardbox-timemachine-back"
          title="回到按時光機之前看的地方(Esc)"
          onClick={returnFromTimeMachine}
        >
          ↩ 回到剛剛的位置
        </button>
      )}
      <button type="button" className="cardbox-timemachine-close" aria-label="關閉" title="關閉" onClick={clear}>
        ×
      </button>
    </div>
  )
}
