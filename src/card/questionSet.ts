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

// ── 問答兩格(2026-10-31 多米選 A 案)─────────────────────────────────────
// 還沒答的問題在上格、答過的在下格。「答過」看行內有沒有 card-ref,跟 questionStats
// 同一個判準。分組是純函式,編輯器(自動把答過的搬下去)跟預覽(畫兩格)共用,
// 兩邊才會對同一份 markdown 得到同一個結果。

type BlockLike = { type: string; indent?: number; children: readonly unknown[] }

const LIST_TYPES = new Set(['list-item', 'todo-item', 'numbered-list-item', 'question-item'])

export function isAnsweredQuestion(block: BlockLike): boolean {
  return block.children.some(
    (c) => typeof c === 'object' && c !== null && 'type' in c && c.type === 'card-ref',
  )
}

function isQuestionHead(block: BlockLike): boolean {
  return block.type === 'question-item' && (block.indent ?? 0) === 0
}

// 一組 = 一條頂層問題 + 緊接在後面、縮排更深的清單項(它的子項,搬家要一起搬)
function isGroupMember(block: BlockLike): boolean {
  return LIST_TYPES.has(block.type) && (block.indent ?? 0) > 0
}

// [start, end) 是這組在頂層 blocks 裡的範圍
export type QuestionGroup = { start: number; end: number; answered: boolean }

// 把頂層 blocks 切成問題組。回傳 null 的情況:沒有問題,或問題之間夾了別的東西
// (段落、標題…)—— 那種卡我們不自動搬,免得把使用者排好的段落搬亂。
export function questionGroups(blocks: readonly BlockLike[]): QuestionGroup[] | null {
  const groups: QuestionGroup[] = []
  let i = 0
  while (i < blocks.length) {
    if (!isQuestionHead(blocks[i])) {
      // 區域裡夾了別的 block → 放棄
      if (groups.length > 0 && blocks.slice(i).some(isQuestionHead)) return null
      i++
      continue
    }
    const start = i
    i++
    while (i < blocks.length && isGroupMember(blocks[i])) i++
    groups.push({ start, end: i, answered: isAnsweredQuestion(blocks[start]) })
  }
  return groups.length > 0 ? groups : null
}

// 第一個「排錯位置」的問題:答過的後面還有沒答的。回傳要搬的那組與目的地索引,
// 沒有錯位回傳 null
export function firstMisplacedQuestion(
  groups: readonly QuestionGroup[],
): { from: QuestionGroup; toStart: number } | null {
  const firstAnswered = groups.findIndex((g) => g.answered)
  if (firstAnswered < 0) return null
  const from = groups.slice(firstAnswered + 1).find((g) => !g.answered)
  if (!from) return null
  return { from, toStart: groups[firstAnswered].start }
}

// 預覽用的分區:標題(第一個 H1)、問題前的開場段落、還沒答的組、答過的組、其餘。
// 這裡不要求順序正確(編輯中那一瞬間可能還沒搬完),各組照自己的狀態歸位
export type QuestionPartition = {
  title: number | null
  intro: number[]
  open: number[]
  answered: number[]
  rest: number[]
}

export function partitionQuestionCard(blocks: readonly BlockLike[]): QuestionPartition {
  const out: QuestionPartition = { title: null, intro: [], open: [], answered: [], rest: [] }
  let i = 0
  if (blocks[0]?.type === 'heading-1') {
    out.title = 0
    i = 1
  }
  let seenQuestion = false
  while (i < blocks.length) {
    if (isQuestionHead(blocks[i])) {
      seenQuestion = true
      const bucket = isAnsweredQuestion(blocks[i]) ? out.answered : out.open
      bucket.push(i)
      i++
      while (i < blocks.length && isGroupMember(blocks[i])) bucket.push(i++)
      continue
    }
    ;(seenQuestion ? out.rest : out.intro).push(i)
    i++
  }
  return out
}
