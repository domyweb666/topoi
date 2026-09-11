import { useEffect } from 'react'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useDialogStore, appToast } from '../app/dialogStore'
import { firstLineTitle } from '../card/firstLineTitle'
import { applyLinkSuggestions, suggestLinks, useLinkSuggest } from './linkSuggest'

// 「分析連結」的結果面板(多米 2026-09-12):AI 挑出的候選卡,每筆一個勾、對方標題、
// 一句理由、強度;按「建立」就把勾選的以 @ 引用寫進筆記末尾。
// 外觀借卡片資訊面板的 overlay + modal,點外面或 Esc 關掉;等待期間關掉,結果作廢。

export function LinkSuggestPanel() {
  const cardId = useLinkSuggest((s) => s.cardId)
  const status = useLinkSuggest((s) => s.status)
  const items = useLinkSuggest((s) => s.items)
  const error = useLinkSuggest((s) => s.error)
  const close = useLinkSuggest((s) => s.close)
  const toggle = useLinkSuggest((s) => s.toggle)
  const card = useCardStore((s) => (cardId ? s.cards.get(cardId) : undefined))

  useEffect(() => {
    if (!cardId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (useDialogStore.getState().confirms.length > 0) return
      e.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cardId, close])

  if (!cardId) return null
  const picked = items.filter((it) => it.checked).length

  const onApply = async () => {
    const n = await applyLinkSuggestions()
    if (n > 0) appToast(`已在筆記裡加上 ${n} 個 @ 引用`, 'success')
  }
  // 點標題:畫布平移到那張卡,面板留著,看完再回來勾
  const peek = (id: string) => {
    const p = useCardStore.getState().placements.get(id)
    if (!p) return
    useCameraStore.getState().panToWorld(p.x + p.width / 2, p.y + p.height / 2)
  }

  return (
    <div
      className="cardbox-info-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <aside
        className="cardbox-info-modal cardbox-link-suggest"
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header className="cardbox-sidebar-header">
          <span>分析連結</span>
          <button type="button" className="cardbox-sidebar-close" onClick={close} title="關閉 (Esc)">
            ×
          </button>
        </header>
        <div className="cardbox-link-suggest-subject">
          {card ? firstLineTitle(card.md) || '(空白卡片)' : ''}
        </div>

        <div className="cardbox-sidebar-body cardbox-link-suggest-body">
          {status === 'loading' && (
            <div className="cardbox-sidebar-empty">
              先在本機撈出相關候選,再請 AI 從裡面挑……<br />
              <span className="cardbox-link-suggest-hint">卡片多的時候要等一下</span>
            </div>
          )}
          {status === 'error' && (
            <div className="cardbox-sidebar-empty cardbox-link-suggest-error">分析失敗:{error}</div>
          )}
          {status === 'done' && items.length === 0 && (
            <div className="cardbox-sidebar-empty">
              AI 在候選裡沒找到夠有關的卡。
              <br />
              <span className="cardbox-link-suggest-hint">
                筆記還太短、或卡片盒裡還沒有同主題的卡時會這樣;先多寫幾張再試
              </span>
            </div>
          )}
          {status === 'done' &&
            items.map((it) => (
              <label key={it.cardId} className="cardbox-link-suggest-item">
                <input type="checkbox" checked={it.checked} onChange={() => toggle(it.cardId)} />
                <div className="cardbox-link-suggest-text">
                  <div className="cardbox-link-suggest-title">
                    <button type="button" className="cardbox-link-suggest-peek" onClick={() => peek(it.cardId)} title="平移到這張卡">
                      {it.title}
                    </button>
                    <span className={'cardbox-link-suggest-strength' + (it.strength === '強' ? ' is-strong' : '')}>
                      {it.strength}
                    </span>
                  </div>
                  <div className="cardbox-link-suggest-reason">{it.reason}</div>
                </div>
              </label>
            ))}
        </div>

        <footer className="cardbox-link-suggest-footer">
          <button
            type="button"
            className="cardbox-link-suggest-again"
            disabled={status === 'loading'}
            onClick={() => void suggestLinks(cardId)}
          >
            重新分析
          </button>
          <button
            type="button"
            className="cardbox-link-suggest-apply"
            disabled={status !== 'done' || picked === 0}
            onClick={() => void onApply()}
          >
            建立 {picked} 個 @ 引用
          </button>
        </footer>
      </aside>
    </div>
  )
}
