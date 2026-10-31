import type { Descendant } from 'slate'
import type { CardboxElement } from './types'
import { parse } from './parser'
import { serialize } from './serializer'
import { LRU } from './cache'

// 公開 API:mdToSlate / slateToMd 不變,讓既有 importer 從 './markdown' 拿到一樣的東西
// 拆檔的目的是 §2.1 400 行上限 + 後續批次 B 加 numbered/todo/table/highlight/wikilink 才有空間

export type {
  CustomText,
  HighlightColor,
  ParagraphElement,
  Heading1Element,
  Heading2Element,
  Heading3Element,
  ListItemElement,
  NumberedListItemElement,
  TodoItemElement,
  QuestionItemElement,
  QuestionSetElement,
  TableElement,
  CardRefElement,
  LinkElement,
  BlockQuoteElement,
  CodeBlockElement,
  DividerElement,
  SourceElement,
  ToggleElement,
  ToggleSummaryElement,
  CardboxElement,
  CardboxRange,
  CardboxBlockType,
} from './types'

export { HIGHLIGHT_BG, HIGHLIGHT_MARK_STYLE } from './highlightColors'

export { computeNumberedIndex } from './numbered'
export { parseTable } from './table'
export type { ParsedTable, TableAlign } from './table'
export { extractWikilinkTargets } from './wikilinks'

// LRU 容量:5000 卡視口可能同時瀏覽 200-3000 張,50 太小命中率 < 1%
// 1000 條 Slate 樹估 ~20-40MB,可接受
const cache = new LRU<string, CardboxElement[]>(1000)

// dev-only 深凍結,防止 readonly 路徑誤 mutate;production 不付這個代價
function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj)
    for (const k of Object.keys(obj)) {
      deepFreeze((obj as Record<string, unknown>)[k])
    }
  }
  return obj
}

function getOrParse(md: string): CardboxElement[] {
  const cached = cache.get(md)
  if (cached) return cached
  const nodes = parse(md)
  if (import.meta.env.DEV) deepFreeze(nodes)
  cache.set(md, nodes)
  return nodes
}

// 給 CardEditor / paste / 任何會被 Slate Transforms 動到的路徑用
// Slate 會就地 mutate(normalize、Transforms),共享參考會讓空段落越長越多
export function mdToSlate(md: string): Descendant[] {
  const nodes = getOrParse(md)
  return structuredClone(nodes) as Descendant[]
}

// 給 MarkdownView 等「只讀渲染」路徑用:不 clone,直接共享快取節點
// 5000 卡視口進場時可省 50-70% mdToSlate 時間
// ⚠️ 絕對不要把回傳值傳進任何會 mutate 的 API(Slate editor、Transforms)
export function mdToSlateReadonly(md: string): Descendant[] {
  return getOrParse(md) as Descendant[]
}

export function slateToMd(nodes: Descendant[]): string {
  return serialize(nodes)
}
