import { useCardStore } from '../store/cardStore'
import { searchSemantic, useSemanticStatus, type SemanticHit } from '../search/semantic'
import { searchFulltext, type FulltextHit } from '../search/fulltext'

// Hybrid 檢索 — 借鑑 AI NOTE chat_rag.py
// semantic 找語意相近,fulltext 找關鍵字命中,合併去重。
// 呼叫端:AiAssistantPanel 每輪提問前檢索相關卡片當 context(M19 接上),
// citations 回填訊息的 citedCardIds,ChatBubble 的引用 chips 才有東西可render

export type RagOpts = {
  topKSemantic?: number     // 預設 10
  topKFulltext?: number     // 預設 5
  minSemanticScore?: number // 預設 0.5(e5 normalized cosine,0.5 通常已滿相關)
  charBudget?: number       // context 文字總上限,預設 6000
  perCardChars?: number     // 每張卡截斷字數,預設 600
  excludeIds?: readonly string[]
}

export type RagCitation = {
  cardId: string
  score: number
  title: string
}

export type RagResult = {
  contextText: string       // 已格式化、可直接塞 prompt
  citations: RagCitation[]
}

const DEFAULTS: Required<Omit<RagOpts, 'excludeIds'>> = {
  topKSemantic: 10,
  topKFulltext: 5,
  minSemanticScore: 0.5,
  charBudget: 6000,
  perCardChars: 600,
}

function firstLine(md: string): string {
  const line = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  return line.replace(/^#+\s*/, '').slice(0, 80) || '(空白卡)'
}

function shortId(id: string): string {
  // 取前 6 字當引用 tag,避免 prompt 太長
  return id.replace(/-/g, '').slice(0, 6)
}

export async function retrieveContext(
  query: string,
  opts: RagOpts = {},
): Promise<RagResult> {
  const cfg = { ...DEFAULTS, ...opts }
  const exclude = new Set(opts.excludeIds ?? [])

  // 語意側只在模型「已就緒」時參戰:embedding cache 非空但模型檔被瀏覽器清掉時,
  // embedText 會隱性觸發 110MB 模型下載,問 AI 不該背這個成本。
  // 沒 ready 就退化成純全文檢索(使用者在搜尋列開過語意分頁後才會 ready)
  const semanticOk = useSemanticStatus.getState().modelReady
  const [semHits, ftHits] = await Promise.all([
    semanticOk
      ? searchSemantic(query, cfg.topKSemantic).catch(() => [] as SemanticHit[])
      : Promise.resolve([] as SemanticHit[]),
    Promise.resolve(searchFulltext(query, cfg.topKFulltext)).catch(
      () => [] as FulltextHit[],
    ),
  ])

  // 合併:semantic 用實際分數(0-1);fulltext 用 0.4 的 baseline 表示「有命中」
  // 這樣同一張卡同時被兩邊命中時,以 max 分數出線
  const merged = new Map<string, number>()
  for (const h of semHits) {
    if (exclude.has(h.id)) continue
    if (h.score < cfg.minSemanticScore) continue
    merged.set(h.id, Math.max(merged.get(h.id) ?? 0, h.score))
  }
  for (const h of ftHits) {
    if (exclude.has(h.id)) continue
    const cur = merged.get(h.id) ?? 0
    merged.set(h.id, Math.max(cur, 0.4))
  }

  const ranked = Array.from(merged.entries())
    .map(([cardId, score]) => ({ cardId, score }))
    .sort((a, b) => b.score - a.score)

  const cards = useCardStore.getState().cards
  const citations: RagCitation[] = []
  const blocks: string[] = []
  let used = 0

  for (const { cardId, score } of ranked) {
    const card = cards.get(cardId)
    if (!card) continue
    const title = firstLine(card.md)
    const body = card.md.slice(0, cfg.perCardChars)
    const block = `### 卡片 [${shortId(cardId)}] ${title}\n${body}\n`
    if (used + block.length > cfg.charBudget) break
    blocks.push(block)
    used += block.length
    citations.push({ cardId, score, title })
  }

  return {
    contextText: blocks.join('\n'),
    citations,
  }
}

export { shortId as ragShortId }
