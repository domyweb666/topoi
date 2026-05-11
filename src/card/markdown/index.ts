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
  TableElement,
  CardRefElement,
  LinkElement,
  BlockQuoteElement,
  CodeBlockElement,
  ToggleElement,
  ToggleSummaryElement,
  CardboxElement,
  CardboxRange,
  CardboxBlockType,
} from './types'

export { HIGHLIGHT_BG } from './highlightColors'

export { computeNumberedIndex } from './numbered'
export { parseTable } from './table'
export type { ParsedTable, TableAlign } from './table'
export { extractWikilinkTargets } from './wikilinks'

const cache = new LRU<string, CardboxElement[]>(50)

export function mdToSlate(md: string): Descendant[] {
  // 必須 clone — Slate 會就地 mutate 傳入的節點(normalize、Transforms),
  // 共享參考會讓不同卡片或重新 mount 時拿到被改過的結構,空段落會越長越多
  const cached = cache.get(md)
  if (cached) return structuredClone(cached) as Descendant[]
  const nodes = parse(md)
  cache.set(md, nodes)
  return structuredClone(nodes) as Descendant[]
}

export function slateToMd(nodes: Descendant[]): string {
  return serialize(nodes)
}
