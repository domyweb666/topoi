import type { ChatMessage } from './chatStore'
import type { RagResult } from './rag'

// Prompt 組裝 — 因為 `claude -p` 沒 session,history 必須序列化進 prompt
// (借鑑 AI NOTE claude_code_client.py 的 transcript prefix)

const DEFAULT_SYSTEM = `你是卡片盒筆記助理。使用者把所有想法存成一張張 markdown 卡片,你的任務是基於使用者提供的「相關卡片」回答問題。

規則:
- 一律用繁體中文台灣用語回答
- 優先依據相關卡片的內容回答,不要憑空編造
- 引用某張卡時用 [[卡片標籤]] 標註,例如 [[ab12cd]]
- 如果相關卡片不足以回答,直接說「目前卡片資訊不足以回答這個問題」,不要硬掰
- 回答精簡,先給結論再展開`

const HISTORY_MAX_TURNS = 10

export type BuildPromptArgs = {
  systemHint?: string
  history?: readonly ChatMessage[]
  context?: RagResult
  question: string
  // 給 'card' scope 用:把源卡內容當主要參考(也算引用)
  sourceCardMd?: { id: string; md: string }
}

export function buildChatPrompt(args: BuildPromptArgs): string {
  const sys = args.systemHint ?? DEFAULT_SYSTEM
  const parts: string[] = [sys.trim(), '']

  if (args.sourceCardMd) {
    parts.push('[源卡片(問題的主體)]')
    parts.push(args.sourceCardMd.md.slice(0, 2000))
    parts.push('')
  }

  if (args.context && args.context.contextText.trim()) {
    parts.push('[相關卡片]')
    parts.push(args.context.contextText)
    parts.push('')
  }

  const recentHistory = (args.history ?? []).slice(-HISTORY_MAX_TURNS)
  // 過濾掉空的 / streaming 中的 / 錯誤的訊息,避免注入垃圾
  const cleanHistory = recentHistory.filter(
    (m) => m.content.trim().length > 0 && !m.error,
  )
  if (cleanHistory.length > 0) {
    parts.push('[對話歷史]')
    for (const m of cleanHistory) {
      parts.push(`${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    }
    parts.push('')
  }

  parts.push(`User: ${args.question}`)
  parts.push('Assistant:')

  return parts.join('\n')
}
