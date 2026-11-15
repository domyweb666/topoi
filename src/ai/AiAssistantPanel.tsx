import { useEffect, useMemo, useRef, useState } from 'react'
import { RightPanelSwitch } from '../app/RightPanelSwitch'
import { useUiStore } from '../store/uiStore'
import { useCardStore } from '../store/cardStore'
import { newChatMessage, useChatStore, type ChatMessage } from './chatStore'
import { askAi, isAiReady, aiUnavailableHint } from './askAi'
import { spawnAiCard } from './summarize'
import { buildChatPrompt } from './prompt'
import { retrieveContext, type RagResult } from './rag'
import { useResizableWidth } from '../app/useResizableWidth'
import { Bubble } from './ChatBubble'
import { findOrCreateConv, multiKey } from './conversationScope'

// 右側統一 AI 面板 — 取代原本的 AskAiModal(中央彈窗)
// 三種 scope:
//   - multi:多選卡片問 AI(askAiMultiIds 觸發)
//   - card:對單卡問 AI(askAiCardId 觸發,通常從右鍵選單)
//   - global:純全域對話(aiPanelOpen 觸發,沒源卡)
// 任一 scope 都顯示在右側 docked 面板,而不是中央 modal

const MIN_W = 240
const MAX_W = 720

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
  // M21:進行中請求的取消把手(loading 時送出鈕變停止鈕)
  const abortRef = useRef<AbortController | null>(null)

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
  // scope 切換 → 重設輸入。在 render 期間調整 state(官方 adjust-state pattern),
  // 面板關著時只更新 prevScopeKey,重開同一 scope 也算一次切換(跟舊 effect 行為一致)
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKeyDep)
  if (prevScopeKey !== scopeKeyDep) {
    setPrevScopeKey(scopeKeyDep)
    if (isOpen) {
      setQuestion('')
      setError(null)
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!isOpen) return
    if (!conv) {
      if (isMulti && askAiMultiIds) findOrCreateConv({ kind: 'multi', cardIds: askAiMultiIds })
      else if (isCard && askAiCardId) findOrCreateConv({ kind: 'card', cardId: askAiCardId })
      else findOrCreateConv({ kind: 'global' })
    }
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
  const sourceIds = isMulti
    ? multiSourceCards.map((c) => c.id)
    : isCard && askAiCardId
      ? [askAiCardId]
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
    if (!isAiReady()) {
      setError(aiUnavailableHint())
      return
    }
    setLoading(true)
    setError(null)
    setQuestion('')

    const store = useChatStore.getState()
    const userMsg = newChatMessage('user', q)
    store.addMessage(convId, userMsg)
    const asstMsg = newChatMessage('assistant', '', true)
    store.addMessage(convId, asstMsg)

    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      // M19:每輪先做 hybrid 檢索(排除源卡),相關卡片進 prompt 的 [相關卡片] 段,
      // citations 回填 citedCardIds → 引用 chips 復活。檢索失敗不擋提問
      const context: RagResult | undefined = await retrieveContext(q, {
        excludeIds: sourceIds,
      }).catch(() => undefined)
      const updatedConv = useChatStore.getState().conversations.get(convId)
      const history = updatedConv ? updatedConv.messages.slice(0, -2) : []
      const prompt = buildChatPrompt({
        question: q,
        history,
        context,
        ...(isMulti
          ? { sourceCardsMd: multiSourceCards.map((c) => ({ id: c.id, md: c.md })) }
          : isCard && singleSourceCard && askAiCardId
            ? { sourceCardMd: { id: askAiCardId, md: singleSourceCard.md } }
            : {}),
      })
      await askAi(
        prompt,
        (chunk) => {
          useChatStore.getState().appendChunk(convId, asstMsg.id, chunk)
        },
        { signal: ctrl.signal },
      )
      useChatStore.getState().finalizeMessage(convId, asstMsg.id, {
        citedCardIds: context?.citations.map((c) => c.cardId) ?? [],
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
      useChatStore.getState().finalizeMessage(convId, asstMsg.id, { error: msg })
    } finally {
      abortRef.current = null
      setLoading(false)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === 'Enter') {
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
        <RightPanelSwitch active="ai" />
        {/* 「AI 助理」四個字在左邊的切換鈕上了,這裡只留現在在問哪張卡 */}
        <span className="cardbox-ai-panel-scope">
          {isMulti
            ? `${multiSourceCards.length} 張卡`
            : isCard && singleSourceCard
              ? (singleSourceCard.md.split('\n')[0] || '(空白卡)').slice(0, 16)
              : ''}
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
              ? '問 AI 關於這 ' + multiSourceCards.length + ' 張卡片的任何問題。'
              : isCard
                ? '問 AI 關於這張卡的任何問題,這張卡的內容會一起當參考。'
                : '問 AI 任何問題。'}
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
          className="cardbox-ai-panel-input" data-coach="ai.privacy"
          placeholder="輸入問題…"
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
            onClick={() => (loading ? abortRef.current?.abort() : void submit())}
            disabled={!loading && question.trim().length === 0}
            title={loading ? '停止生成' : '送出 (Ctrl+Enter)'}
          >
            {loading ? '◼' : '↑'}
          </button>
        </div>
      </div>
    </aside>
  )
}
