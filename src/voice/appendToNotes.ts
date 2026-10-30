import { DETAILS_OPEN_RE, SUMMARY_LINE_RE, detailsIsSource } from '../card/markdown/parser'

// 把一段文字接在卡片「筆記區」的最後(語音輸入,卡片沒在編輯時用)。
// 筆記卡的文件最末是原文區,直接 append 會把話塞進原文裡 —— 所以要找到原文區的
// 開頭(<details data-topoi="source"> 或 summary 是「原文」的 toggle),插在它前面。
// 認原文區的規則跟 parser / noteStatus 共用同一組 regex,不另寫一套。
export function appendToNotes(md: string, text: string): string {
  const lines = md.split('\n')
  let sourceAt = -1
  for (let i = 0; i < lines.length; i++) {
    const open = DETAILS_OPEN_RE.exec(lines[i])
    if (!open) continue
    let j = i + 1
    while (j < lines.length && lines[j].trim() === '') j++
    const summary = j < lines.length ? (SUMMARY_LINE_RE.exec(lines[j])?.[1] ?? '') : ''
    if (detailsIsSource(open[1] ?? '', summary)) {
      sourceAt = i
      break
    }
  }
  if (sourceAt < 0) {
    const trimmed = md.replace(/\s+$/, '')
    return trimmed ? `${trimmed}\n${text}` : text
  }
  // 筆記卡的筆記是子彈,接上去也用子彈,跟前面長一樣
  const before = lines.slice(0, sourceAt)
  while (before.length > 0 && before[before.length - 1].trim() === '') before.pop()
  return [...before, `- ${text}`, ...lines.slice(sourceAt)].join('\n')
}
