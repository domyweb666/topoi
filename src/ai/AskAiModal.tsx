import { useEffect, useRef, useState } from 'react'
import { useUiStore } from '../store/uiStore'
import { useCardStore } from '../store/cardStore'
import { askClaude } from './claudeBridge'
import { spawnAiCard } from './summarize'

// D2:右鍵 → 問 AI。輸入問題 → claude 回答 → 變新卡 → 連回原卡 → 進編輯
// 「思考中…」期間 disable submit 與 textarea,避免重複呼叫(claude CLI 並行成本高)

const PANEL_W = 480

export function AskAiModal() {
  const cardId = useUiStore((s) => s.askAiCardId)
  const close = useUiStore((s) => s.setAskAiCardId)
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [streaming, setStreaming] = useState('')
  const taRef = useRef<HTMLTextAreaElement>(null)

  // 開啟時 reset state + autofocus
  useEffect(() => {
    if (cardId) {
      setQuestion('')
      setError(null)
      setStreaming('')
      setLoading(false)
      // 下一輪 tick autofocus
      setTimeout(() => taRef.current?.focus(), 0)
    }
  }, [cardId])

  // Esc 關閉(但跑中不讓關,避免使用者誤以為被取消實際還在背景跑)
  useEffect(() => {
    if (!cardId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        e.preventDefault()
        close(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cardId, loading, close])

  if (!cardId) return null
  const sourceCard = useCardStore.getState().cards.get(cardId)
  if (!sourceCard) return null

  const submit = async () => {
    const q = question.trim()
    if (!q || loading) return
    setLoading(true)
    setError(null)
    setStreaming('')
    try {
      const reply = await askClaude(q, (chunk) => {
        setStreaming((prev) => prev + chunk)
      })
      // 計算新卡 placement:源卡右側 +400(空間記憶 — 答案在問題右邊)
      const placement = useCardStore.getState().placements.get(cardId)
      const baseX = placement ? placement.x + (placement.width ?? 280) + 120 : 0
      const baseY = placement ? placement.y : 0
      spawnAiCard({
        md: reply,
        metadata: {
          aiSourceCardId: cardId,
          aiQuestion: q,
        },
        sourceCardIds: [cardId],
        placement: { x: baseX, y: baseY },
      })
      close(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  const onKeyDownTextarea = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Ctrl/Cmd + Enter 提交
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      void submit()
    }
  }

  // 預覽源卡第一行(不超過 40 字)
  const sourceLabel = (sourceCard.md.split('\n')[0] || '(空白卡)').slice(0, 40)

  return (
    <div
      className="cardbox-askai-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) close(null)
      }}
    >
      <div
        className="cardbox-askai-panel"
        style={{ width: PANEL_W }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="cardbox-askai-header">
          <span>問 AI</span>
          <span className="cardbox-askai-source">關於:{sourceLabel}</span>
        </div>
        <textarea
          ref={taRef}
          className="cardbox-askai-input"
          placeholder="輸入問題(Ctrl+Enter 送出)"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={onKeyDownTextarea}
          disabled={loading}
          rows={4}
        />
        {loading && (
          <div className="cardbox-askai-thinking">
            思考中…
            {streaming && <pre className="cardbox-askai-stream">{streaming}</pre>}
          </div>
        )}
        {error && <div className="cardbox-askai-error">{error}</div>}
        <div className="cardbox-askai-footer">
          <button type="button" onClick={() => close(null)} disabled={loading}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => void submit()}
            disabled={loading || question.trim().length === 0}
          >
            {loading ? '思考中…' : '送出'}
          </button>
        </div>
      </div>
    </div>
  )
}
