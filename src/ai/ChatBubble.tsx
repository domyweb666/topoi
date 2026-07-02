import { useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { type ChatMessage } from './chatStore'
import { ragShortId } from './rag'
import { MarkdownView } from '../card/MarkdownView'

function jumpToCard(cardId: string): void {
  const p = useCardStore.getState().placements.get(cardId)
  if (!p) return
  useCameraStore.getState().panToWorld(p.x + p.width / 2, p.y + p.height / 2)
  useEditingStore.getState().setEditing(cardId)
}

export function Bubble({
  msg,
  onSaveAsCard,
}: {
  msg: ChatMessage
  onSaveAsCard?: () => void
}) {
  const cards = useCardStore((s) => s.cards)
  const isUser = msg.role === 'user'
  const [copied, setCopied] = useState(false)
  // 對 AI 訊息且非錯誤、非 streaming 中、有內容時才顯示動作列
  const showActions =
    !isUser && !msg.error && !msg.streaming && msg.content.trim().length > 0
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(msg.content)
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    } catch {
      /* 多數情況下 Tauri webview 有 clipboard 權限,失敗就靜默 */
    }
  }
  return (
    <div className={'cardbox-askai-msg' + (isUser ? ' is-user' : ' is-assistant')}>
      <div className="cardbox-askai-msg-role">{isUser ? '你' : 'AI'}</div>
      <div className="cardbox-askai-msg-body">
        {msg.error ? (
          <span className="cardbox-askai-error-inline">⚠ {msg.error}</span>
        ) : (
          <>
            {msg.content ? (
              isUser ? (
                // 使用者訊息保留原樣(換行用 white-space pre-wrap),不渲染 markdown
                <div style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</div>
              ) : (
                // AI 回答用 MarkdownView 渲染:**粗體**、- 子彈、## 標題、`code` 等
                <MarkdownView md={msg.content} />
              )
            ) : msg.streaming ? (
              <em style={{ opacity: 0.6 }}>思考中…</em>
            ) : null}
            {msg.streaming && msg.content && <span className="cardbox-askai-cursor">▍</span>}
          </>
        )}
        {showActions && (
          <div className="cardbox-askai-msg-actions">
            {onSaveAsCard && (
              <button
                type="button"
                className="cardbox-askai-msg-action-btn"
                onClick={onSaveAsCard}
                title="把這則回答存成新卡片"
              >
                📌 存成卡片
              </button>
            )}
            <button
              type="button"
              className="cardbox-askai-msg-action-btn"
              onClick={() => void onCopy()}
              title="複製到剪貼簿"
            >
              {copied ? '✓ 已複製' : '📋 複製'}
            </button>
          </div>
        )}
        {!isUser && msg.citedCardIds.length > 0 && !msg.streaming && (
          <div className="cardbox-askai-citations">
            <span className="cardbox-askai-citations-label">引用:</span>
            {msg.citedCardIds.map((id) => {
              const c = cards.get(id)
              if (!c) return null
              const title = (c.md.split('\n')[0] || '').replace(/^#+\s*/, '').slice(0, 24)
              return (
                <button
                  key={id}
                  type="button"
                  className="cardbox-askai-cite-chip"
                  onClick={() => jumpToCard(id)}
                  title={c.md.slice(0, 200)}
                >
                  [{ragShortId(id)}] {title || '(空白)'}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
