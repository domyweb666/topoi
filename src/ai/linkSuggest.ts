import { create } from 'zustand'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useLinkStore } from '../link/linkStore'
import { pushHistory } from '../history/historyStore'
import { writeAndSyncWikilinks } from '../card/editor/wikilinkSync'
import { stripSourceSections } from '../card/markdown/stripSource'
import { DETAILS_CLOSE_RE, DETAILS_OPEN_RE, SUMMARY_LINE_RE, detailsIsSource } from '../card/markdown/parser'
import { askAi } from './askAi'
import { retrieveContext } from './rag'

// 分析連結(多米 2026-09-12):替一張卡找「跟哪些卡有關」,人腦想不到的靠 AI。
//
// 流程:本機檢索(語意 + 全文,不上雲)撈候選 → 連同這張卡的筆記交給 AI 挑最多 6 張、
// 每張一句理由 → 使用者勾選 → 以 @ 引用寫進筆記末尾(原文區上方),一條一個:
//   - ⤷ [[id]]:理由
// 理由留在筆記裡是刻意的:盧曼的連結要寫「為什麼連」,回頭看才有用。
// AI 只看候選不看全庫,幾千張卡也撐得住。

export type LinkSuggestion = {
  cardId: string
  title: string
  reason: string
  strength: '強' | '中'
  checked: boolean
}

type Status = 'idle' | 'loading' | 'done' | 'error'

type LinkSuggestState = {
  cardId: string | null
  status: Status
  items: LinkSuggestion[]
  error: string | null
  open: (cardId: string) => void
  close: () => void
  toggle: (cardId: string) => void
}

export const useLinkSuggest = create<LinkSuggestState>((set) => ({
  cardId: null,
  status: 'idle',
  items: [],
  error: null,
  open: (cardId) => set({ cardId, status: 'loading', items: [], error: null }),
  close: () => set({ cardId: null, status: 'idle', items: [], error: null }),
  toggle: (cardId) =>
    set((s) => ({
      items: s.items.map((it) => (it.cardId === cardId ? { ...it, checked: !it.checked } : it)),
    })),
}))

// 這張卡已經 @ 過的卡,不再推薦
function alreadyLinked(cardId: string): string[] {
  const out = new Set<string>()
  useLinkStore.getState().links.forEach((l) => {
    if (l.fromId === cardId) out.add(l.toId)
    if (l.toId === cardId) out.add(l.fromId)
  })
  return Array.from(out)
}

// 原文區裡的文字(去掉 <details> / <summary> 外殼),給檢索 query 用
export function sourceText(md: string): string {
  const lines = md.split('\n')
  const out: string[] = []
  let depth = 0
  let isSource = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const open = DETAILS_OPEN_RE.exec(line)
    if (open && depth === 0) {
      let j = i + 1
      while (j < lines.length && lines[j].trim() === '') j++
      const sm = j < lines.length ? SUMMARY_LINE_RE.exec(lines[j]) : null
      isSource = detailsIsSource(open[1] ?? '', sm?.[1] ?? '')
      depth = 1
      if (sm) i = j
      continue
    }
    if (depth > 0) {
      if (DETAILS_OPEN_RE.test(line)) depth++
      else if (DETAILS_CLOSE_RE.test(line)) depth--
      else if (isSource && line.trim()) out.push(line.trim())
    }
  }
  return out.join('\n')
}

function buildPrompt(noteMd: string, candidates: string): string {
  return `你在協助一位卡片盒筆記(Zettelkasten)的使用者找出「這張卡跟哪些卡有關」。
下面是他正在看的卡片,以及系統從卡片盒裡撈出來的候選卡片。請從候選裡挑出真的有關聯的,
最多 6 張,寧缺勿濫;沒有就回空陣列。

關聯的標準:兩張卡在講同一個概念、互為因果、一張是另一張的例子或反例、或用不同詞講同一件事。
只是同一個領域、只是都提到某個常見詞,不算。

每張卡給一句理由,用具體的話說「這兩張卡在哪個點上接得起來」。理由要平實,像自己寫給
自己看的筆記,不要「深入」「核心」「關鍵」「本質」這類沒內容的詞,不要「不是 X 而是 Y」的句型。

只輸出 JSON 陣列,不要任何其他文字、不要 markdown 圍欄。格式:
[{"id":"候選卡的 6 碼代號","reason":"一句理由","strength":"強"}]
strength 只能是「強」或「中」。

=== 正在看的卡片 ===
${noteMd}

=== 候選卡片(代號在方括號裡)===
${candidates}`
}

export function parseSuggestions(raw: string): { id: string; reason: string; strength: '強' | '中' }[] {
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw.slice(start, end + 1))
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const out: { id: string; reason: string; strength: '強' | '中' }[] = []
  for (const row of parsed) {
    if (typeof row !== 'object' || row === null) continue
    const r = row as Record<string, unknown>
    if (typeof r.id !== 'string' || typeof r.reason !== 'string') continue
    out.push({
      id: r.id.trim(),
      reason: r.reason.trim(),
      strength: r.strength === '強' ? '強' : '中',
    })
  }
  return out
}

export async function suggestLinks(cardId: string): Promise<void> {
  const store = useLinkSuggest.getState()
  store.open(cardId)
  const card = useCardStore.getState().cards.get(cardId)
  if (!card) {
    useLinkSuggest.setState({ status: 'error', error: '找不到這張卡' })
    return
  }
  try {
    // 檢索與交給 AI 的,筆記和原文區都算(多米 2026-09-12:原文也要參考進去)。
    // 筆記擺前面:embedding 模型只吃前幾百個 token,自己寫的話先進去、原文接在後面補脈絡
    const notes = stripSourceSections(card.md).trim()
    const query = `${notes}\n${sourceText(card.md)}`.trim().slice(0, 1600)
    const rag = await retrieveContext(query, {
      topKSemantic: 15,
      topKFulltext: 6,
      minSemanticScore: 0.35,
      perCardChars: 700,
      charBudget: 12000,
      excludeIds: [cardId, ...alreadyLinked(cardId)],
    })
    if (rag.citations.length === 0) {
      useLinkSuggest.setState({ status: 'done', items: [] })
      return
    }
    const raw = await askAi(buildPrompt(card.md.slice(0, 4000), rag.contextText))
    // 回填:AI 回的是 6 碼代號,對回 citations 的完整 id
    const byShort = new Map(rag.citations.map((c) => [c.cardId.replace(/-/g, '').slice(0, 6), c]))
    const items: LinkSuggestion[] = []
    for (const s of parseSuggestions(raw)) {
      const hit = byShort.get(s.id.replace(/[[\]]/g, ''))
      if (!hit || items.some((it) => it.cardId === hit.cardId)) continue
      items.push({ cardId: hit.cardId, title: hit.title, reason: s.reason, strength: s.strength, checked: true })
    }
    // 使用者在等的期間關掉面板或換了另一張卡 → 結果作廢
    if (useLinkSuggest.getState().cardId !== cardId) return
    useLinkSuggest.setState({ status: 'done', items })
  } catch (err) {
    if (useLinkSuggest.getState().cardId !== cardId) return
    useLinkSuggest.setState({
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
    })
  }
}

// 把勾選的建議寫進筆記:插在原文區上方;筆記尾端若是空子彈就拿它來用
export function appendLinkBullets(md: string, picked: readonly LinkSuggestion[]): string {
  if (picked.length === 0) return md
  const lines = md.split('\n')
  let at = lines.length
  for (let i = 0; i < lines.length; i++) {
    const open = DETAILS_OPEN_RE.exec(lines[i])
    if (!open) continue
    let j = i + 1
    while (j < lines.length && lines[j].trim() === '') j++
    const sm = j < lines.length ? SUMMARY_LINE_RE.exec(lines[j]) : null
    if (detailsIsSource(open[1] ?? '', sm?.[1] ?? '')) {
      at = i
      break
    }
  }
  // 原文區上方的空行與空子彈一起收掉,新子彈直接接在最後一條筆記後面
  let from = at
  while (from > 0 && /^\s*(-\s*)?$/.test(lines[from - 1])) from--
  const bullets = picked.map((p) => `- ⤷ [[${p.cardId}]]:${p.reason}`)
  lines.splice(from, at - from, ...bullets)
  return lines.join('\n')
}

export async function applyLinkSuggestions(): Promise<number> {
  const { cardId, items } = useLinkSuggest.getState()
  if (!cardId) return 0
  const picked = items.filter((it) => it.checked)
  if (picked.length === 0) return 0
  // 編輯中的卡:編輯器是 uncontrolled,直接改 store 會被它的 flush 蓋回去。
  // 先退出編輯讓它 flush 完,再改
  if (useEditingStore.getState().editingCardId === cardId) {
    useEditingStore.getState().setEditing(null)
    await new Promise((r) => setTimeout(r, 120))
  }
  const card = useCardStore.getState().cards.get(cardId)
  if (!card) return 0
  const afterMd = appendLinkBullets(card.md, picked)
  pushHistory({ kind: 'setMd', id: cardId, beforeMd: card.md, afterMd })
  writeAndSyncWikilinks(cardId, afterMd)
  useLinkSuggest.getState().close()
  return picked.length
}
