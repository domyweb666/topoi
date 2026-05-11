import { useEffect, useMemo, useRef, useState } from 'react'
import { useUiStore } from '../store/uiStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useChatStore, type ChatMessage } from './chatStore'
import { askClaude, isAiAvailable, AI_UNAVAILABLE_HINT } from './claudeBridge'
import { spawnAiCard } from './summarize'
import { buildChatPrompt } from './prompt'
import { ragShortId } from './rag'
import { useResizableWidth } from '../app/useResizableWidth'
import { MarkdownView } from '../card/MarkdownView'

// 右側統一 AI 面板 — 取代原本的 AskAiModal(中央彈窗)
// 三種 scope:
//   - multi:多選卡片問 AI(askAiMultiIds 觸發)
//   - card:對單卡問 AI(askAiCardId 觸發,通常從右鍵選單)
//   - global:純全域對話(aiPanelOpen 觸發,沒源卡)
// 任一 scope 都顯示在右側 docked 面板,而不是中央 modal

const MIN_W = 240
const MAX_W = 720

function jumpToCard(cardId: string): void {
  const p = useCardStore.getState().placements.get(cardId)
  if (!p) return
  useCameraStore.getState().panToWorld(p.x + p.width / 2, p.y + p.height / 2)
  useEditingStore.getState().setEditing(cardId)
}

function multiKey(ids: string[]): string {
  return [...ids].sort().join('|')
}

function findOrCreateConv(scope:
  | { kind: 'global' }
  | { kind: 'card'; cardId: string }
  | { kind: 'multi'; cardIds: string[] }
): string {
  const { conversations, newConversation } = useChatStore.getState()
  for (const conv of conversations.values()) {
    if (scope.kind === 'global' && conv.scope.kind === 'global') return conv.id
    if (scope.kind === 'card' && conv.scope.kind === 'card' && conv.scope.cardId === scope.cardId) return conv.id
    if (
      scope.kind === 'multi'
      && conv.scope.kind === 'multi'
      && multiKey(conv.scope.cardIds) === multiKey(scope.cardIds)
    ) return conv.id
  }
  return newConversation(scope)
}

export function AiAssistantPanel() {
  const aiPanelOpen = useUiStore((s) => s.aiPanelOpen)
  const setAiPanelOpen = useUiStore((s) => s.setAiPanelOpen)
  const askAiCardId = useUiStore((s) => s.askAiCardId)
  const setAskAiCardId = useUiStore((s) => s.setAskAiCardId)
  const askAiMultiIds = useUiStore((s) => s.askAiMultiIds)
  const setAskAiMultiIds = useUiStore((s) => s.setAskAiMultiIds)
  const conversations = useChatStore((s) => s.conversations)
  const cards = useCardStore((s) => s.cards)

  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)

  const width = useUiStore((s) => s.aiPanelWidth)
  const setWidth = useUiStore((s) => s.setAiPanelWidth)
  const { onPointerDown } = useResizableWidth({
    initial: width,
    min: MIN_W,
    max: MAX_W,
    side: 'right',
    onChange: setWidth,
  })

  // 判斷 scope 優先級:multi > card > global
  const isMulti = askAiMultiIds !== null && askAiMultiIds.length >= 2
  const isCard = !isMulti && askAiCardId !== null
  const isOpen = isMulti || isCard || aiPanelOpen

  // 當設定了 askAiCardId / askAiMultiIds 時,順便確保面板打開
  useEffect(() => {
    if ((isMulti || isCard) && !aiPanelOpen) setAiPanelOpen(true)
  }, [isMulti, isCard, aiPanelOpen, setAiPanelOpen])

  const conv = useMemo(() => {
    if (isMulti && askAiMultiIds) {
      const k = multiKey(askAiMultiIds)
      for (const c of conversations.values()) {
        if (c.scope.kind === 'multi' && multiKey(c.scope.cardIds) === k) return c
      }
      return null
    }
    if (isCard && askAiCardId) {
      for (const c of conversations.values()) {
        if (c.scope.kind === 'card' && c.scope.cardId === askAiCardId) return c
      }
      return null
    }
    for (const c of conversations.values()) {
      if (c.scope.kind === 'global') return c
    }
    return null
  }, [conversations, isMulti, isCard, askAiCardId, askAiMultiIds])

  // 開啟或 scope 切換:沒對話就建一個 + 重設輸入
  const scopeKeyDep = isMulti && askAiMultiIds
    ? `multi:${multiKey(askAiMultiIds)}`
    : isCard && askAiCardId
      ? `card:${askAiCardId}`
      : aiPanelOpen
        ? 'global'
        : ''
  useEffect(() => {
    if (!isOpen) return
    if (!conv) {
      if (isMulti && askAiMultiIds) findOrCreateConv({ kind: 'multi', cardIds: askAiMultiIds })
      else if (isCard && askAiCardId) findOrCreateConv({ kind: 'card', cardId: askAiCardId })
      else findOrCreateConv({ kind: 'global' })
    }
    setQuestion('')
    setError(null)
    setLoading(false)
    setTimeout(() => taRef.current?.focus(), 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKeyDep])

  const messageCount = conv?.messages.length ?? 0
  const lastContent = conv?.messages[messageCount - 1]?.content ?? ''
  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight })
  }, [messageCount, lastContent])

  if (!isOpen) return null
  if (!conv) return null
  const convId = conv.id

  const singleSourceCard = isCard && askAiCardId ? cards.get(askAiCardId) ?? null : null
  const multiSourceCards = isMulti && askAiMultiIds
    ? askAiMultiIds.map((id) => cards.get(id)).filter((c): c is NonNullable<typeof c> => !!c)
    : []

  const closeAll = () => {
    setAskAiCardId(null)
    setAskAiMultiIds(null)
    setAiPanelOpen(false)
  }

  // 收回到 global 模式(從 card / multi 退回純對話,不關面板)
  const backToGlobal = () => {
    setAskAiCardId(null)
    setAskAiMultiIds(null)
  }

  const submit = async () => {
    const q = question.trim()
    if (!q || loading) return
    if (!isAiAvailable()) {
      setError(AI_UNAVAILABLE_HINT)
      return
    }
    setLoading(true)
    setError(null)
    setQuestion('')

    const store = useChatStore.getState()
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: q,
      citedCardIds: [],
      createdAt: Date.now(),
    }
    store.addMessage(convId, userMsg)
    const asstMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      citedCardIds: [],
      createdAt: Date.now(),
      streaming: true,
    }
    store.addMessage(convId, asstMsg)

    try {
      const updatedConv = useChatStore.getState().conversations.get(convId)
      const history = updatedConv ? updatedConv.messages.slice(0, -2) : []
      const prompt = buildChatPrompt({
        question: q,
        history,
        ...(isMulti
          ? { sourceCardsMd: multiSourceCards.map((c) => ({ id: c.id, md: c.md })) }
          : isCard && singleSourceCard && askAiCardId
            ? { sourceCardMd: { id: askAiCardId, md: singleSourceCard.md } }
            : {}),
      })
      await askClaude(prompt, (chunk) => {
        useChatStore.getState().appendChunk(convId, asstMsg.id, chunk)
      })
      useChatStore.getState().finalizeMessage(convId, asstMsg.id, { citedCardIds: [] })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
      useChatStore.getState().finalizeMessage(convId, asstMsg.id, { error: msg })
    } finally {
      setLoading(false)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      void submit()
    }
  }

  // 存任一 AI 訊息成新卡片(Bubble 上的「存成卡片」按鈕用)
  // 不同訊息會在同一基準點向下堆疊(每張往下 +40 避免完全重疊)
  const saveMsgAsCard = (msg: ChatMessage, indexOffset = 0) => {
    let baseX = 0
    let baseY = 0
    const placements = useCardStore.getState().placements
    if (isMulti && multiSourceCards.length > 0) {
      let maxRight = -Infinity
      let minTop = Infinity
      for (const c of multiSourceCards) {
        const p = placements.get(c.id)
        if (!p) continue
        if (p.x + p.width > maxRight) maxRight = p.x + p.width
        if (p.y < minTop) minTop = p.y
      }
      baseX = Number.isFinite(maxRight) ? maxRight + 120 : 0
      baseY = Number.isFinite(minTop) ? minTop : 0
    } else if (isCard && askAiCardId) {
      const p = placements.get(askAiCardId)
      baseX = p ? p.x + (p.width ?? 280) + 120 : 0
      baseY = p ? p.y : 0
    }
    const sourceIds = isMulti
      ? multiSourceCards.map((c) => c.id)
      : isCard && askAiCardId
        ? [askAiCardId]
        : []
    spawnAiCard({
      md: msg.content,
      metadata: {
        ...(isMulti
          ? { aiSourceCardIds: sourceIds }
          : isCard && askAiCardId
            ? { aiSourceCardId: askAiCardId }
            : {}),
        aiConvId: convId,
        aiMsgId: msg.id,
      },
      sourceCardIds: [...sourceIds, ...msg.citedCardIds],
      placement: { x: baseX, y: baseY + indexOffset * 40 },
    })
  }

  const startNewConv = () => {
    useChatStore.getState().deleteConversation(convId)
    if (isMulti && askAiMultiIds) {
      useChatStore.getState().newConversation({ kind: 'multi', cardIds: askAiMultiIds })
    } else if (isCard && askAiCardId) {
      useChatStore.getState().newConversation({ kind: 'card', cardId: askAiCardId })
    } else {
      useChatStore.getState().newConversation({ kind: 'global' })
    }
    setError(null)
    setTimeout(() => taRef.current?.focus(), 0)
  }

  return (
    <aside className="cardbox-ai-panel" style={{ width }}>
      <div
        className="cardbox-side-resize-handle cardbox-side-resize-handle-left"
        onPointerDown={onPointerDown}
        title="拖曳調整寬度"
      />
      <header className="cardbox-ai-panel-header">
        <button
          type="button"
          className="cardbox-ai-panel-collapse"
          onClick={closeAll}
          title="收合 (Ctrl+Shift+L)"
        >
          »
        </button>
        <span style={{ flex: 1, fontSize: 13 }}>
          {isMulti
            ? `AI 助理 · ${multiSourceCards.length} 張卡`
            : isCard && singleSourceCard
              ? `AI 助理 · ${(singleSourceCard.md.split('\n')[0] || '(空白卡)').slice(0, 16)}`
              : 'AI 助理'}
        </span>
        <button
          type="button"
          className="cardbox-ai-panel-newconv"
          onClick={startNewConv}
          disabled={loading}
          title="開新對話"
        >
          ＋
        </button>
      </header>

      <div ref={threadRef} className="cardbox-ai-panel-thread">
        {conv.messages.length === 0 && (
          <div className="cardbox-askai-empty">
            {isMulti
              ? '問 Claude 關於這 ' + multiSourceCards.length + ' 張卡片的任何問題。'
              : isCard
                ? '問 Claude 關於這張卡的任何問題,源卡內容會一起當參考。'
                : '問 Claude 任何問題。'}
          </div>
        )}
        {conv.messages.map((m, i) => {
          // 算這是第幾則 AI 訊息(只計算 AI 訊息中的 index,讓存卡片堆疊偏移用)
          const aiIndex = conv.messages
            .slice(0, i + 1)
            .filter((x) => x.role === 'assistant').length - 1
          return (
            <Bubble
              key={m.id}
              msg={m}
              onSaveAsCard={
                m.role === 'assistant' && (isCard || isMulti)
                  ? () => saveMsgAsCard(m, aiIndex)
                  : undefined
              }
            />
          )
        })}
      </div>

      {error && <div className="cardbox-askai-error">{error}</div>}

      <div className="cardbox-ai-panel-composer">
        <textarea
          ref={taRef}
          className="cardbox-ai-panel-input"
          placeholder="Message AI…"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={loading}
          rows={2}
        />
        {/* 引用卡片 chips — 對應 Heptabase 那個輸入框下方的「來源卡」標籤條
            每張卡片獨立顯示、獨立移除;空白時顯示提示 */}
        {(isCard || isMulti) && (
          <div className="cardbox-ai-panel-refs">
            {isMulti
              ? multiSourceCards.map((c) => {
                  const title = (c.md.split('\n')[0] || '(空白)').replace(/^#+\s*/, '').slice(0, 12)
                  return (
                    <span key={c.id} className="cardbox-ai-panel-ref-chip">
                      <span className="cardbox-ai-panel-ref-icon">📄</span>
                      <span>{title}</span>
                      <button
                        type="button"
                        className="cardbox-ai-panel-ref-remove"
                        title="移除引用"
                        onClick={() => {
                          if (!askAiMultiIds) return
                          const next = askAiMultiIds.filter((id) => id !== c.id)
                          if (next.length < 2) backToGlobal()
                          else setAskAiMultiIds(next)
                        }}
                      >
                        ×
                      </button>
                    </span>
                  )
                })
              : singleSourceCard && (
                  <span className="cardbox-ai-panel-ref-chip">
                    <span className="cardbox-ai-panel-ref-icon">📄</span>
                    <span>
                      {(singleSourceCard.md.split('\n')[0] || '(空白)').replace(/^#+\s*/, '').slice(0, 12)}
                    </span>
                    <button
                      type="button"
                      className="cardbox-ai-panel-ref-remove"
                      title="移除引用"
                      onClick={backToGlobal}
                    >
                      ×
                    </button>
                  </span>
                )}
          </div>
        )}
        <div className="cardbox-ai-panel-footer">
          <div style={{ flex: 1 }} />
          <button
            type="button"
            className="primary cardbox-ai-panel-send"
            onClick={() => void submit()}
            disabled={loading || question.trim().length === 0}
            title="送出 (Ctrl+Enter)"
          >
            {loading ? '…' : '↑'}
          </button>
        </div>
      </div>
    </aside>
  )
}

function Bubble({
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
