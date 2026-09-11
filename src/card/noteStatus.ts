import {
  DETAILS_CLOSE_RE,
  DETAILS_OPEN_RE,
  SUMMARY_LINE_RE,
  detailsIsSource,
} from './markdown/parser'

// 筆記卡的完成度(多米 2026-09-11 選案 A:草稿看起來像草稿,完成的乾乾淨淨)
//
//   done  → 標題有字 + 至少一條子彈有字 + 原文區有內容
//   draft → 有原文區,但三樣缺任何一樣
//   null  → 根本沒有原文區(匯入的、AI 生的、拖選取生出來的卡)—— 不套這套判定
//
// 完全從內容算出來,不存任何狀態,不用手動打勾;判定也刻意用逐行掃描而不是
// 走完整 parser:遠景 canvas 每一幀都要問幾千張卡,parser 太重。
export type NoteStatus = 'done' | 'draft' | null

const TITLE_RE = /^\s*#\s+(.*\S)/
const NOTE_LINE_RE = /^\s*(?:[-*]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+)(.*\S)/

function computeNoteStatus(md: string): NoteStatus {
  const lines = md.split('\n')
  let hasTitle = false
  let hasNote = false
  let hasSource = false
  let sawSource = false
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const open = DETAILS_OPEN_RE.exec(line)
    if (open) {
      // 找 summary 判斷是不是原文區;一般 toggle 的內容算筆記的一部分,不算原文
      let j = i + 1
      while (j < lines.length && lines[j].trim() === '') j++
      let summary = ''
      if (j < lines.length) {
        const sm = SUMMARY_LINE_RE.exec(lines[j])
        if (sm) {
          summary = sm[1]
          j++
        }
      }
      const isSource = detailsIsSource(open[1] ?? '', summary)
      if (isSource) sawSource = true
      let depth = 1
      while (j < lines.length && depth > 0) {
        if (DETAILS_OPEN_RE.test(lines[j])) depth++
        else if (DETAILS_CLOSE_RE.test(lines[j])) depth--
        else if (isSource && lines[j].trim() !== '') hasSource = true
        else if (!isSource && !hasNote && NOTE_LINE_RE.test(lines[j])) hasNote = true
        j++
      }
      i = j
      continue
    }
    if (!hasTitle && TITLE_RE.test(line)) hasTitle = true
    else if (!hasNote && NOTE_LINE_RE.test(line)) hasNote = true
    i++
  }
  if (!sawSource) return null
  return hasTitle && hasNote && hasSource ? 'done' : 'draft'
}

// 以 md 全文為 key 的快取:同一張卡沒改過,每幀問的都是同一個字串。
// 上限一到就整個清掉重來,比 LRU 簡單,重算一次也只是掃幾十行
const cache = new Map<string, NoteStatus>()
const CACHE_MAX = 8000

export function noteStatus(md: string): NoteStatus {
  const hit = cache.get(md)
  if (hit !== undefined) return hit
  if (cache.size >= CACHE_MAX) cache.clear()
  const v = computeNoteStatus(md)
  cache.set(md, v)
  return v
}
