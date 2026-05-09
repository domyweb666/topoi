import type { Descendant } from 'slate'
import type { CardboxElement } from './types'
import { parse } from './parser'
import { serialize } from './serializer'
import { LRU } from './cache'

// 公開 API:mdToSlate / slateToMd 不變,讓既有 importer 從 './markdown' 拿到一樣的東西
// 拆檔的目的是 §2.1 400 行上限 + 後續批次 B 加 numbered/todo/table/highlight/wikilink 才有空間

export type {
  CustomText,
  ParagraphElement,
  Heading1Element,
  Heading2Element,
  Heading3Element,
  ListItemElement,
  NumberedListItemElement,
  TodoItemElement,
  TableElement,
  CardRefElement,
  BlockQuoteElement,
  CodeBlockElement,
  CardboxElement,
  CardboxRange,
  CardboxBlockType,
} from './types'

export { computeNumberedIndex } from './numbered'
export { parseTable } from './table'
export type { ParsedTable, TableAlign } from './table'
export { extractWikilinkTargets } from './wikilinks'

const cache = new LRU<string, CardboxElement[]>(50)

export function mdToSlate(md: string): Descendant[] {
  const cached = cache.get(md)
  if (cached) return cached
  const nodes = parse(md)
  cache.set(md, nodes)
  return nodes
}

export function slateToMd(nodes: Descendant[]): string {
  return serialize(nodes)
}
