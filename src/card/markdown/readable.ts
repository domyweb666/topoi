import { stripSourceSections } from './stripSource'

// 把卡片 md 整理成「給人看的預覽文字」:搜尋結果、卡片庫磚塊共用。
// 這些地方顯示的是純文字,不經過 MarkdownView,原文區的 <details> 標籤和
// [[卡片id]] 不處理就會原樣露出來,引用顯示成一串 UUID。
// 長度條件跟 parser 的 wikilink 對齊:{6,} 以下 MarkdownView 也不當引用
const WIKILINK_RE = /\[\[([a-zA-Z0-9_-]{6,})(?:\|[^\]]*)?\]\]/g
const SUMMARY_RE = /<summary\b[^>]*>[\s\S]*?<\/summary>/gi
const DETAILS_TAG_RE = /<\/?details\b[^>]*>/gi
// 除了 markdown 行首記號之外還有沒有字。範本的空標題和空子彈(`# ` `- `)不算有內容
const HAS_WORDS_RE = /[^\s#>*+\-\d.]/

export function readableMd(md: string, titleOf: (id: string) => string): string {
  const notes = stripSourceSections(md)
  // 筆記區沒寫字、只貼了原文的卡:預覽總要有東西,才認得出是哪張,改拿原文內容
  const base = HAS_WORDS_RE.test(notes) ? notes : md.replace(SUMMARY_RE, '').replace(DETAILS_TAG_RE, '')
  return base.replace(WIKILINK_RE, (_, id: string) => titleOf(id)).trim()
}
