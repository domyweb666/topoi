// 問題集卡(2026-10-31 多米)
//
// 問題集是卡片盒的主軸:先把自己對一個領域的疑問列出來,再看哪些問題已經有卡片
// 回答了。它是「我腦中長出來的結構」,不是被動收集來的資料 —— 其它卡片是支鏈,
// 問題集是主要單元。
//
// 落地格式刻意用既有語法,不發明新的容器:
//   # 主題
//   - [?] 還沒答的問題
//   - [?] 答過的問題 [[卡片id]]
// `- [?]` 是 todo 語法的一個狀態,Obsidian 認得、GitHub 當純文字,兩邊都不會爛。
// 「答了沒」從內容算(行內有沒有指向卡片的 wikilink),不存狀態 —— 跟 noteStatus
// 同一個規矩:狀態存兩份就會有一份是錯的。

const QUESTION_LINE_RE = /^\s*-\s\[\?\]\s?(.*)$/
// card-ref 的 id 形狀跟 parser 的 wikilink 規則一致
const WIKILINK_RE = /\[\[([a-zA-Z0-9_-]{6,})\]\]/

export type QuestionStats = {
  total: number
  answered: number
}

export function questionStats(md: string): QuestionStats {
  let total = 0
  let answered = 0
  for (const line of md.split('\n')) {
    const m = QUESTION_LINE_RE.exec(line)
    if (!m) continue
    total++
    if (WIKILINK_RE.test(m[1])) answered++
  }
  return { total, answered }
}

// 一張卡只要有問題就算問題集卡:不另外標記、不存 metadata,
// 刪光問題它就自動退回普通卡
export function isQuestionSet(md: string): boolean {
  for (const line of md.split('\n')) {
    if (QUESTION_LINE_RE.test(line)) return true
  }
  return false
}

// 新問題集卡的模板:標題 + 一條空問題。只給一條是因為每條空問題都會顯示一次
// 提示字,三條就是三行一樣的灰字;按 Enter 自己會長下一條
export const QUESTION_SET_TEMPLATE = ['# ', '- [?] '].join('\n')

export function newQuestionSetMd(): string {
  return QUESTION_SET_TEMPLATE
}
