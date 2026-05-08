import { Node } from 'slate'
import type { BaseEditor, Descendant } from 'slate'
import type { ReactEditor } from 'slate-react'
import type { HistoryEditor } from 'slate-history'

// Slate 自訂型別宣告(整個專案共用一份,放這裡因為這個檔案是轉換的中心)
type ParagraphElement = { type: 'paragraph'; children: CustomText[] }
type CustomText = { text: string }

declare module 'slate' {
  interface CustomTypes {
    Editor: BaseEditor & ReactEditor & HistoryEditor
    Element: ParagraphElement
    Text: CustomText
  }
}

// 階段 2 chunk C 最小版:每行 = 一段 paragraph,沒有粗體/標題/清單
// 階段 5 拋光時補完整 markdown parser + 寫 round-trip 測試
// (見 DECISIONS.md「Markdown 是 source of truth」「複雜結構掉資訊要寫測試」)

function parse(md: string): ParagraphElement[] {
  const lines = md.length === 0 ? [''] : md.split('\n')
  return lines.map((line) => ({
    type: 'paragraph',
    children: [{ text: line }],
  }))
}

function serialize(nodes: Descendant[]): string {
  return nodes.map((n) => Node.string(n)).join('\n')
}

// 簡易 LRU(CLAUDE.md §2.3 提到「LRU 快取緩解 round-trip」)
// 容量 50 — 已足夠涵蓋使用者一次 session 編輯過的卡片
class LRU<K, V> {
  private map = new Map<K, V>()
  private cap: number
  constructor(cap: number) {
    this.cap = cap
  }
  get(k: K): V | undefined {
    const v = this.map.get(k)
    if (v === undefined) return undefined
    // 觸碰 = 提升新鮮度
    this.map.delete(k)
    this.map.set(k, v)
    return v
  }
  set(k: K, v: V): void {
    if (this.map.has(k)) {
      this.map.delete(k)
    } else if (this.map.size >= this.cap) {
      const oldest = this.map.keys().next().value
      if (oldest !== undefined) this.map.delete(oldest)
    }
    this.map.set(k, v)
  }
}

const cache = new LRU<string, ParagraphElement[]>(50)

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
