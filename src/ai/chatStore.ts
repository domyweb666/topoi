import { create } from 'zustand'

// 對話狀態 — 先放 in-memory(尚未持久化)
//
// 為什麼 scope 要拆 'global' / 'card' / 'multi':
// - 'card':AiAssistantPanel 對單卡問 AI 用,綁定特定源卡,RAG 排除自己
// - 'multi':多選卡片問 AI,cardIds 排序後當身份
// - 'global':純全域對話,跨整個 cardbox

export type ChatScope =
  | { kind: 'global' }
  | { kind: 'card'; cardId: string }
  // 多選對話:cardIds 排序後 join 起來當「身份」,同一組多選 = 同一個 conversation
  | { kind: 'multi'; cardIds: string[] }

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  // RAG 引用的卡片 id;assistant 訊息有,user 訊息空陣列
  citedCardIds: string[]
  createdAt: number
  // streaming 中:assistant 訊息暫時為 true,完成後設 false
  streaming?: boolean
  // 失敗時填錯誤訊息(取代 content 顯示)
  error?: string
}

// 訊息工廠放這裡而不是元件內:Date.now 是 impure,擺在元件 body 會被
// react-hooks/purity 盯上;訊息建構本來就跟 store 同一層
export function newChatMessage(
  role: ChatMessage['role'],
  content: string,
  streaming?: boolean,
): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    citedCardIds: [],
    createdAt: Date.now(),
    ...(streaming ? { streaming: true } : {}),
  }
}

export type Conversation = {
  id: string
  title: string
  scope: ChatScope
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
}

type ChatState = {
  conversations: Map<string, Conversation>
  activeId: string | null

  newConversation: (scope: ChatScope) => string
  setActive: (id: string | null) => void
  deleteConversation: (id: string) => void

  addMessage: (convId: string, msg: ChatMessage) => void
  appendChunk: (convId: string, msgId: string, chunk: string) => void
  finalizeMessage: (
    convId: string,
    msgId: string,
    patch: { citedCardIds?: string[]; error?: string },
  ) => void
}

function titleFromFirst(content: string): string {
  const line = (content.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  return line.length > 30 ? line.slice(0, 30) + '…' : line || '新對話'
}

export const useChatStore = create<ChatState>((set) => ({
  conversations: new Map(),
  activeId: null,

  newConversation: (scope) => {
    const id = crypto.randomUUID()
    const now = Date.now()
    const conv: Conversation = {
      id,
      title: '新對話',
      scope,
      messages: [],
      createdAt: now,
      updatedAt: now,
    }
    set((s) => {
      const conversations = new Map(s.conversations)
      conversations.set(id, conv)
      return { conversations, activeId: id }
    })
    return id
  },

  setActive: (id) => set({ activeId: id }),

  deleteConversation: (id) =>
    set((s) => {
      if (!s.conversations.has(id)) return s
      const conversations = new Map(s.conversations)
      conversations.delete(id)
      const activeId = s.activeId === id ? null : s.activeId
      return { conversations, activeId }
    }),

  addMessage: (convId, msg) =>
    set((s) => {
      const conv = s.conversations.get(convId)
      if (!conv) return s
      const conversations = new Map(s.conversations)
      const messages = [...conv.messages, msg]
      const title =
        conv.messages.length === 0 && msg.role === 'user'
          ? titleFromFirst(msg.content)
          : conv.title
      conversations.set(convId, {
        ...conv,
        messages,
        title,
        updatedAt: Date.now(),
      })
      return { conversations }
    }),

  appendChunk: (convId, msgId, chunk) =>
    set((s) => {
      const conv = s.conversations.get(convId)
      if (!conv) return s
      const idx = conv.messages.findIndex((m) => m.id === msgId)
      if (idx < 0) return s
      const conversations = new Map(s.conversations)
      const messages = conv.messages.slice()
      const m = messages[idx]
      messages[idx] = { ...m, content: m.content + chunk }
      conversations.set(convId, { ...conv, messages, updatedAt: Date.now() })
      return { conversations }
    }),

  finalizeMessage: (convId, msgId, patch) =>
    set((s) => {
      const conv = s.conversations.get(convId)
      if (!conv) return s
      const idx = conv.messages.findIndex((m) => m.id === msgId)
      if (idx < 0) return s
      const conversations = new Map(s.conversations)
      const messages = conv.messages.slice()
      const m = messages[idx]
      messages[idx] = {
        ...m,
        streaming: false,
        ...(patch.citedCardIds !== undefined ? { citedCardIds: patch.citedCardIds } : {}),
        ...(patch.error !== undefined ? { error: patch.error } : {}),
      }
      conversations.set(convId, { ...conv, messages, updatedAt: Date.now() })
      return { conversations }
    }),
}))

// helper:取目前對話(可能 null)
export function getActiveConversation(): Conversation | null {
  const { conversations, activeId } = useChatStore.getState()
  return activeId ? (conversations.get(activeId) ?? null) : null
}
