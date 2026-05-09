import { useEffect, useMemo, useRef, useState } from 'react'
import { useUiStore } from '../store/uiStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { askClaude, isAiAvailable, AI_UNAVAILABLE_HINT } from './claudeBridge'
import { spawnAiCard } from './summarize'
import { useChatStore, type ChatMessage } from './chatStore'
import { retrieveContext, ragShortId } from './rag'
import { buildChatPrompt } from './prompt'

// D2 多輪版:右鍵 → 問 AI(connect 到 chatStore 的 'card' scope 對話)
// 改造重點:
//  - 多輪:同一張源卡 = 同一個 conversation,可連續追問
//  - RAG:每輪自動帶相關卡片,排除源卡自己(避免重複)
//  - 引用 chips:assistant 回完顯示「引用 N 張卡」,點擊跳卡
//  - 「📌 存為卡片」:把最後一則 assistant reply 落地成新卡 + 連回源卡
//
// scope='card' 的 conversation key 規則:cardId 唯一綁定 — 重開 modal 看到同一段對話

const PANEL_W = 520

function jumpToCard(cardId: string): void {
  const p = useCardStore.getState().placements.get(cardId)
  if (!p) return
  useCameraStore.getState().panToWorld(p.x + p.width / 2, p.y + p.height / 2)
  useEditingStore.getState().setEditing(cardId)
}

function findOrCreateConvForCard(cardId: string): string {
  const { conversations, newConversation } = useChatStore.getState()
  for (const conv of conversations.values()) {
    if (conv.scope.kind === 'card' && conv.scope.cardId === cardId) return conv.id
  }
  return newConversation({ kind: 'card', cardId })
}

export function AskAiModal() {
  const cardId = useUiStore((s) => s.askAiCardId)
  const close = useUiStore((s) => s.setAskAiCardId)
  const conversations = useChatStore((s) => s.conversations)
  const cards = useCardStore((s) => s.cards)

  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)

  // 衍生:該卡的對話。未開 modal 時 cardId 為 null
  const conv = useMemo(() => {
    if (!cardId) return null
    for (const c of conversations.values()) {
      if (c.scope.kind === 'card' && c.scope.cardId === cardId) return c
    }
    return null
  }, [conversations, cardId])

  // 衍生:最後一則可儲存的 assistant reply
  const lastAssistant = useMemo(() => {
    if (!conv) return null
    for (let i = conv.messages.length - 1; i >= 0; i--) {
      const m = conv.messages[i]
      if (m.role === 'assistant' && m.content.trim() && !m.streaming && !m.error) {
        return m
      }
    }
    return null
  }, [conv])

  // 開啟時:沒對話就建一個 + 重設輸入 + autofocus
  // 重設 local state 是 cardId 切換時的合理同步;這個元件 cardId === null 時根本不掛載,
  // 不會疊代渲染。disable 規則
  useEffect(() => {
    if (!cardId) return
    if (!conv) {
      findOrCreateConvForCard(cardId)
    }
    /* eslint-disable react-hooks/set-state-in-effect */
    setQuestion('')
    setError(null)
    setLoading(false)
    /* eslint-enable react-hooks/set-state-in-effect */
    setTimeout(() => taRef.current?.focus(), 0)
    // 只跟 cardId 變化連動;conv 是衍生的,不必當 dep(會多跑)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId])

  // 自動捲到底:訊息數變或最後一則內容變
  const messageCount = conv?.messages.length ?? 0
  const lastContent = conv?.messages[messageCount - 1]?.content ?? ''
  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight })
  }, [messageCount, lastContent])

  // Esc 關閉(loading 中不允許)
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
  const sourceCard = cards.get(cardId)
  if (!sourceCard) return null
  if (!conv) return null
  const convId = conv.id

  const sourceLabel = (sourceCard.md.split('\n')[0] || '(空白卡)').slice(0, 40)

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
      // 把源卡 id 排除在 RAG 之外,源卡內容用 sourceCardMd 另外注入
      const rag = await retrieveContext(q, { excludeIds: [cardId] })
      const updatedConv = useChatStore.getState().conversations.get(convId)
      const history = updatedConv ? updatedConv.messages.slice(0, -2) : []
      const prompt = buildChatPrompt({
        question: q,
        history,
        context: rag,
        sourceCardMd: { id: cardId, md: sourceCard.md },
      })
      await askClaude(prompt, (chunk) => {
        useChatStore.getState().appendChunk(convId, asstMsg.id, chunk)
      })
      useChatStore.getState().finalizeMessage(convId, asstMsg.id, {
        citedCardIds: rag.citations.map((c) => c.cardId),
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
      useChatStore.getState().finalizeMessage(convId, asstMsg.id, { error: msg })
    } finally {
      setLoading(false)
    }
  }

  const onKeyDownTextarea = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      void submit()
    }
  }

  const saveLastAsCard = () => {
    if (!lastAssistant) return
    const placement = useCardStore.getState().placements.get(cardId)
    const baseX = placement ? placement.x + (placement.width ?? 280) + 120 : 0
    const baseY = placement ? placement.y : 0
    spawnAiCard({
      md: lastAssistant.content,
      metadata: {
        aiSourceCardId: cardId,
        aiConvId: convId,
      },
      sourceCardIds: [cardId, ...lastAssistant.citedCardIds],
      placement: { x: baseX, y: baseY },
    })
    close(null)
  }

  const startNewConv = () => {
    // 砍掉舊的(scope=card 一張卡只留一個對話),建新
    useChatStore.getState().deleteConversation(convId)
    useChatStore.getState().newConversation({ kind: 'card', cardId })
    setError(null)
    setTimeout(() => taRef.current?.focus(), 0)
  }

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
          <button
            type="button"
            className="cardbox-askai-newconv"
            onClick={startNewConv}
            disabled={loading}
            title="開新對話(清掉這串)"
          >
            ＋ 新對話
          </button>
        </div>

        <div ref={threadRef} className="cardbox-askai-thread">
          {conv.messages.length === 0 && (
            <div className="cardbox-askai-empty">
              針對這張卡片問點什麼,AI 會自動翻找相關卡片回答。
            </div>
          )}
          {conv.messages.map((m) => (
            <MessageBubble key={m.id} msg={m} />
          ))}
        </div>

        {error && <div className="cardbox-askai-error">{error}</div>}

        <textarea
          ref={taRef}
          className="cardbox-askai-input"
          placeholder="輸入問題(Ctrl+Enter 送出)"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={onKeyDownTextarea}
          disabled={loading}
          rows={3}
        />

        <div className="cardbox-askai-footer">
          <button
            type="button"
            onClick={saveLastAsCard}
            disabled={loading || !lastAssistant}
            title="把最後一則 AI 回答存成新卡片(連回源卡 + 引用卡)"
          >
            📌 存為卡片
          </button>
          <div style={{ flex: 1 }} />
          <button type="button" onClick={() => close(null)} disabled={loading}>
            關閉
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

function MessageBubble({ msg }: { msg: ChatMessage }) {
  const cards = useCardStore((s) => s.cards)
  const isUser = msg.role === 'user'
  return (
    <div className={'cardbox-askai-msg' + (isUser ? ' is-user' : ' is-assistant')}>
      <div className="cardbox-askai-msg-role">{isUser ? '你' : 'AI'}</div>
      <div className="cardbox-askai-msg-body">
        {msg.error ? (
          <span className="cardbox-askai-error-inline">⚠ {msg.error}</span>
        ) : (
          <>
            {msg.content || (msg.streaming ? <em style={{ opacity: 0.6 }}>思考中…</em> : null)}
            {msg.streaming && msg.content && <span className="cardbox-askai-cursor">▍</span>}
          </>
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
