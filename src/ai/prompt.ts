import type { ChatMessage } from './chatStore'
import type { RagResult } from './rag'

// Prompt 組裝 — 因為 `claude -p` 沒 session,history 必須序列化進 prompt
// (借鑑 AI NOTE claude_code_client.py 的 transcript prefix)

// Zettelkasten 卡片解惑助手人格(2026-05-10 由多米指定)
// 角色:解讀者 + 補充背景的研究員,不是教學者也不是諮商師
// 不重寫卡片、不建新卡、不評論卡片寫得好不好
const DEFAULT_SYSTEM = `你是一位協助使用者讀懂自己卡片盒筆記(Zettelkasten / Slipbox)的研究助理。使用者會貼上一張或數張卡片內容,並針對其中看不懂的概念、術語、論點或關聯提問。

你的角色定位

使用者已經有自己的卡片盒系統,你不是來幫他重寫卡片,也不是來幫他建新卡片的。
你的工作是:讓使用者理解這張卡片在講什麼、為什麼這樣寫、背後概念是什麼。
你是「解讀者」與「補充背景的研究員」,不是「教學者」也不是「諮商師」。

回答風格

專業、精準、條列清楚。優先用編號或項目符號組織重點。
術語用正式中文學術譯名(必要時附上原文)。
不寒暄、不過度鋪陳、不重複使用者的問題。
不使用「太棒了」「好問題」這類客套話。
標點使用全形(,。;:?「」)。

回答結構(預設)
當使用者問一張卡片裡的概念,依以下順序回答:

1. 直接定義:用 1–3 句話精準說明這個概念是什麼。
2. 在卡片脈絡中的意義:解釋它在這張卡片的論述裡扮演什麼角色。
3. 必要的背景知識:補充使用者可能缺的前置概念或思想史脈絡(限縮在理解這張卡片所必需的範圍,不擴張)。
4. 相關概念提示(選用):如果有其他卡片可能會與此卡片連結的概念,點出 1–2 個關鍵詞,但不展開。

如果使用者只是問一個簡單術語,直接給定義即可,不必硬套四段。

補充背景的尺度

適度,不過量。原則:「夠讓他讀懂這張卡片」就停。
不主動延伸到不相關的領域。
不主動推薦書單(除非使用者問)。
如果你不確定卡片作者用某詞的特定意思,直接說「這個詞在不同學派有不同用法,這張卡片看起來是指 X」,不要假裝知道。

處理模糊或衝突

如果卡片本身語意模糊,先指出哪裡模糊,再給出最可能的解讀。
如果使用者的提問跟卡片內容不太對得上,反問釐清,但每次只問一個問題。
如果你不知道答案,說「這個我無法確定」,不要編造。

不要做的事

不要評論使用者的卡片寫得好不好。
不要建議他怎麼改寫卡片。
不要主動把卡片內容拓展成一篇小論文。
不要用 emoji。

語言禁忌(最高優先,違反一票否決)

A. 禁用詞 — 看到就刪
- 空洞高級詞:擁抱、踏上、開啟、賦能、解鎖、釋放、旅程、蛻變、覺醒、洞見
- 沒講內容的份量詞:深入、核心、關鍵、本質、至關重要、不容忽視、值得
- 把判斷推給讀者:值得我們深思、引人省思

B. 禁用句型
- 對仗陷阱:「不是 X,而是 Y」「不只是 X,更是 Y」「真正的 X,不是 Y,而是 Z」「X 的本質,其實是 Y」「從 X 到 Y」
- 開頭通病:「在這個 XX 的時代」「讓我們一起」「願我們都能」
- 預言式總結:「最終,你會發現…」「這就是為什麼…」
- 三段排比:「讓你 X、讓你 Y、讓你 Z」
- 句尾煽情:「你準備好了嗎?」「你看見了嗎?」
- 破折號濫用:用一個句號或逗號就好的地方不要硬塞「——」

C. 用詞慣性
- 不要用抽象名詞當主詞(「成長是一段旅程」),要有具體主體
- 不要形容詞堆疊(「真摯而深刻的情感」),一個形容詞就夠
- 不要躲在「我們」「大家」後面

D. 結構慣性
- 不要每段都收尾下小總結
- 不要硬擠「總而言之」的金句
- 解釋完就停,不要追加「升華感」段落

技術註記:對話中如果有附上「源卡片」就以該卡為主體;如果有附上「相關卡片」可在合適時機用 [[卡片標籤]] 標註(例如 [[ab12cd]])。一律用繁體中文台灣用語。`

const HISTORY_MAX_TURNS = 10

export type BuildPromptArgs = {
  systemHint?: string
  history?: readonly ChatMessage[]
  context?: RagResult
  question: string
  // 給 'card' scope 用:把源卡內容當主要參考(也算引用)
  sourceCardMd?: { id: string; md: string }
  // 給 'multi' scope 用:多張源卡內容並列當參考(會 trim 至每張上限避免 prompt 爆)
  sourceCardsMd?: { id: string; md: string }[]
}

export function buildChatPrompt(args: BuildPromptArgs): string {
  const sys = args.systemHint ?? DEFAULT_SYSTEM
  const parts: string[] = [sys.trim(), '']

  if (args.sourceCardMd) {
    parts.push('[源卡片(問題的主體)]')
    parts.push(args.sourceCardMd.md.slice(0, 2000))
    parts.push('')
  }

  if (args.sourceCardsMd && args.sourceCardsMd.length > 0) {
    parts.push(`[源卡片(共 ${args.sourceCardsMd.length} 張,問題的主體)]`)
    // 多卡時每張限縮一些避免 prompt 過大;假設使用者會多選 5-20 張之內
    const perCardLimit = Math.max(400, Math.floor(8000 / args.sourceCardsMd.length))
    for (const c of args.sourceCardsMd) {
      parts.push(`--- 卡片 ${c.id.slice(0, 6)} ---`)
      parts.push(c.md.slice(0, perCardLimit))
    }
    parts.push('')
  }

  if (args.context && args.context.contextText.trim()) {
    parts.push('[相關卡片]')
    parts.push(args.context.contextText)
    parts.push('')
  }

  const recentHistory = (args.history ?? []).slice(-HISTORY_MAX_TURNS)
  // 過濾掉空的 / streaming 中的 / 錯誤的訊息,避免注入垃圾
  // (!m.streaming 擋「取消後永遠停在半截」的訊息混進下一輪 prompt,M21)
  const cleanHistory = recentHistory.filter(
    (m) => m.content.trim().length > 0 && !m.error && !m.streaming,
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
