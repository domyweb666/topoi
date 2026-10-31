import { Suspense, lazy, useEffect } from 'react'
import type { CSSProperties } from 'react'
import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { useEditingStore } from '../store/editingStore'
import { CardInspector } from './CardInspector'
import { firstLineTitle } from './firstLineTitle'

// 全螢幕單卡視圖(對齊 Heptabase「Open in new tab」)
// - 不開新瀏覽器分頁(我們是純前端 SPA),改全視窗 overlay
// - 內部直接掛 CardEditor,使用者可邊看邊編輯
// - Esc 關閉
// - CardView 同步偵測 fullscreenCardId,把該卡的 inline editor 跳過,避免雙 Slate 同源衝突

const CardEditor = lazy(() => import('./CardEditor').then((m) => ({ default: m.CardEditor })))

export function FullscreenCard() {
  const id = useUiStore((s) => s.fullscreenCardId)
  const setId = useUiStore((s) => s.setFullscreenCardId)

  useEffect(() => {
    if (!id) return
    // 進入全螢幕時,把 editingStore 的編輯卡也設成這張(autosave 流程一致)
    useEditingStore.getState().setEditing(id)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      // 退出時讓 editor unmount flush 存檔
      if (useEditingStore.getState().editingCardId === id) {
        useEditingStore.getState().setEditing(null)
      }
    }
  }, [id, setId])

  if (!id) return null
  const card = useCardStore.getState().cards.get(id)
  if (!card) return null

  return (
    <div
      className="cardbox-fullscreen-overlay"
      onMouseDown={(e) => {
        // 點背景關閉(像 Heptabase 卡片預覽);點到 panel 內部會被 stopPropagation
        if (e.target === e.currentTarget) setId(null)
      }}
    >
      <div
        className="cardbox-fullscreen"
        onMouseDown={(e) => e.stopPropagation()}
        // 原文格高度跟白板上那張卡同一份(metadata.sourcePaneH),沒記過就用全域預設
        style={
          typeof card.metadata.sourcePaneH === 'number'
            ? ({ '--cb-source-h': `${card.metadata.sourcePaneH}px` } as CSSProperties)
            : undefined
        }
      >
        <div className="cardbox-fullscreen-main">
          <div className="cardbox-fullscreen-topbar">
            <button
              type="button"
              className="cardbox-fullscreen-close"
              onClick={() => setId(null)}
              title="關閉(Esc)"
              aria-label="關閉"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                <path d="M2 2l6 6M8 2l-6 6" />
              </svg>
            </button>
            <span className="cardbox-fullscreen-crumb">{firstLineTitle(card.md) || '(空白卡片)'}</span>
          </div>
          <div className="cardbox-fullscreen-body">
            <Suspense fallback={<pre style={{ whiteSpace: 'pre-wrap' }}>{card.md}</pre>}>
              {/* key=id:全螢幕中切卡(點 card-ref chip 或右側資訊欄)必須 remount —— 重用同一個
                  CardEditor 實例會讓 value state 停在舊卡內容、saveMd 卻已指向新卡,
                  flush 時把 A 的內文寫進 B(H8 驗證員指出的資料毀損路徑) */}
              <CardEditor key={id} card={card} />
            </Suspense>
          </div>
        </div>
        <CardInspector cardId={id} />
      </div>
    </div>
  )
}
