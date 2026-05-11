import { useEffect, useMemo, useRef, useState } from 'react'
import { useUiStore } from '../store/uiStore'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { askClaude, isAiAvailable, AI_UNAVAILABLE_HINT } from './claudeBridge'
import { spawnAiCard } from './summarize'
import { useChatStore, type ChatMessage } from './chatStore'
import { buildChatPrompt } from './prompt'
import { ragShortId } from './rag'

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

function multiKey(ids: string[]): string {
  return [...ids].sort().join('|')
}

function findOrCreateConvForMulti(ids: string[]): string {
  const { conversations, newConversation } = useChatStore.getState()
  const key = multiKey(ids)
  for (const conv of conversations.values()) {
    if (conv.scope.kind === 'multi' && multiKey(conv.scope.cardIds) === key) return conv.id
  }
  return newConversation({ kind: 'multi', cardIds: ids })
}

export function AskAiModal() {
  const cardId = useUiStore((s) => s.askAiCardId)
  const multiIds = useUiStore((s) => s.askAiMultiIds)
  const setAskAiCardId = useUiStore((s) => s.setAskAiCardId)
  const setAskAiMultiIds = useUiStore((s) => s.setAskAiMultiIds)
  const conversations = useChatStore((s) => s.conversations)
  const cards = useCardStore((s) => s.cards)

  const isMulti = multiIds !== null && multiIds.length >= 2
  const isOpen = cardId !== null || isMulti
  const close = () => {
    if (isMulti) setAskAiMultiIds(null)
    else setAskAiCardId(null)
  }

  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)

  // 衍生:目前對話。單卡 / 多卡分流找
  const conv = useMemo(() => {
    if (isMulti && multiIds) {
      const key = [...multiIds].sort().join('|')
      for (const c of conversations.values()) {
        if (c.scope.kind === 'multi' && [...c.scope.cardIds].sort().join('|') === key) return c
      }
      return null
    }
    if (!cardId) return null
    for (const c of conversations.values()) {
      if (c.scope.kind === 'card' && c.scope.cardId === cardId) return c
    }
    return null
  }, [conversations, cardId, isMulti, multiIds])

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
  // 重設 local state 是 cardId 切換時的合理同步;這個元件未開時根本不掛載,
  // 不會疊代渲染。disable 規則
  const multiKeyDep = isMulti && multiIds ? [...multiIds].sort().join('|') : ''
  useEffect(() => {
    if (!isOpen) return
    if (!conv) {
      if (isMulti && multiIds) findOrCreateConvForMulti(multiIds)
      else if (cardId) findOrCreateConvForCard(cardId)
    }
    /* eslint-disable react-hooks/set-state-in-effect */
    setQuestion('')
    setError(null)
    setLoading(false)
    /* eslint-enable react-hooks/set-state-in-effect */
    setTimeout(() => taRef.current?.focus(), 0)
    // 跟 cardId 或多選 key 變化連動
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, multiKeyDep])

  // 自動捲到底:訊息數變或最後一則內容變
  const messageCount = conv?.messages.length ?? 0
  const lastContent = conv?.messages[messageCount - 1]?.content ?? ''
  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight })
  }, [messageCount, lastContent])

  // Esc 關閉(loading 中不允許)
  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        e.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, loading])

  if (!isOpen) return null
  // 單卡:必須抓得到該卡;多卡:取得內容中至少有一張卡
  const singleSourceCard = cardId ? cards.get(cardId) : null
  const multiSourceCards = isMulti && multiIds
    ? multiIds.map((id) => cards.get(id)).filter((c): c is NonNullable<typeof c> => !!c)
    : []
  if (!isMulti && !singleSourceCard) return null
  if (isMulti && multiSourceCards.length === 0) return null
  if (!conv) return null
  const convId = conv.id

  const sourceLabel = isMulti
    ? `${multiSourceCards.length} 張卡片`
    : singleSourceCard
      ? (singleSourceCard.md.split('\n')[0] || '(空白卡)').slice(0, 40)
      : ''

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
      // 純 Claude chat 模式:把源卡 / 多源卡內容當 context,不做 RAG
      // (RAG 留給 M2 全域助理 / M3 卡片動作)
      const updatedConv = useChatStore.getState().conversations.get(convId)
      const history = updatedConv ? updatedConv.messages.slice(0, -2) : []
      const prompt = buildChatPrompt({
        question: q,
        history,
        ...(isMulti
          ? { sourceCardsMd: multiSourceCards.map((c) => ({ id: c.id, md: c.md })) }
          : singleSourceCard && cardId
            ? { sourceCardMd: { id: cardId, md: singleSourceCard.md } }
            : {}),
      })
      await askClaude(prompt, (chunk) => {
        useChatStore.getState().appendChunk(convId, asstMsg.id, chunk)
      })
      useChatStore.getState().finalizeMessage(convId, asstMsg.id, {
        citedCardIds: [],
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
    // 計算落點:單卡 → 該卡右邊;多卡 → 多卡 bbox 右邊
    let baseX = 0
    let baseY = 0
    const placements = useCardStore.getState().placements
    if (isMulti && multiSourceCards.length > 0) {
      let maxRight = -Infinity
      let minTop = Infinity
      for (const c of multiSourceCards) {
        const p = placements.get(c.id)
        if (!p) continue
        const right = p.x + p.width
        if (right > maxRight) maxRight = right
        if (p.y < minTop) minTop = p.y
      }
      baseX = Number.isFinite(maxRight) ? maxRight + 120 : 0
      baseY = Number.isFinite(minTop) ? minTop : 0
    } else if (cardId) {
      const placement = placements.get(cardId)
      baseX = placement ? placement.x + (placement.width ?? 280) + 120 : 0
      baseY = placement ? placement.y : 0
    }
    const sourceIds = isMulti
      ? multiSourceCards.map((c) => c.id)
      : cardId
        ? [cardId]
        : []
    spawnAiCard({
      md: lastAssistant.content,
      metadata: {
        ...(isMulti ? { aiSourceCardIds: sourceIds } : cardId ? { aiSourceCardId: cardId } : {}),
        aiConvId: convId,
      },
      sourceCardIds: [...sourceIds, ...lastAssistant.citedCardIds],
      placement: { x: baseX, y: baseY },
    })
    close()
  }

  const startNewConv = () => {
    // 砍掉舊的(同 scope 同 key 只留一個對話),建新
    useChatStore.getState().deleteConversation(convId)
    if (isMulti && multiIds) {
      useChatStore.getState().newConversation({ kind: 'multi', cardIds: multiIds })
    } else if (cardId) {
      useChatStore.getState().newConversation({ kind: 'card', cardId })
    }
    setError(null)
    setTimeout(() => taRef.current?.focus(), 0)
  }

  return (
    <div
      className="cardbox-askai-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) close()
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
              問 Claude 任何問題,源卡內容會一起送進去當參考。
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
          <button type="button" onClick={() => close()} disabled={loading}>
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
