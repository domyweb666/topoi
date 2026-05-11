import { Node as SlateNode, Text } from 'slate'
import type { BaseRange, Descendant, Path } from 'slate'

// 卡內 Find:走遍所有 text leaf,找 query 的位置,輸出對應 Slate Range[]。
// 大小寫不敏感。空 query → 空陣列。
// 為什麼自己走不用 Editor.nodes:不需要 editor 引用,純資料計算,純函式好測。
export function findMatches(nodes: Descendant[], query: string): BaseRange[] {
  if (!query) return []
  const lower = query.toLowerCase()
  const ranges: BaseRange[] = []
  const walk = (node: SlateNode, path: Path) => {
    if (Text.isText(node)) {
      const haystack = node.text.toLowerCase()
      let pos = 0
      while (pos <= haystack.length - lower.length) {
        const idx = haystack.indexOf(lower, pos)
        if (idx === -1) break
        ranges.push({
          anchor: { path, offset: idx },
          focus: { path, offset: idx + lower.length },
        })
        pos = idx + lower.length
      }
      return
    }
    if ('children' in node) {
      node.children.forEach((child, i) => walk(child as SlateNode, [...path, i]))
    }
  }
  nodes.forEach((n, i) => walk(n as SlateNode, [i]))
  return ranges
}

// 給定一組 ranges + 當前 activeIndex,回傳 active 的 range(或 null)
export function activeRangeAt(
  ranges: BaseRange[],
  activeIndex: number,
): BaseRange | null {
  if (ranges.length === 0) return null
  const safe = ((activeIndex % ranges.length) + ranges.length) % ranges.length
  return ranges[safe]
}

// 比較兩個 range 是否完全相等(用於 decorate 內判斷 active)
export function rangeEquals(a: BaseRange, b: BaseRange): boolean {
  return (
    a.anchor.offset === b.anchor.offset &&
    a.focus.offset === b.focus.offset &&
    pathEquals(a.anchor.path, b.anchor.path) &&
    pathEquals(a.focus.path, b.focus.path)
  )
}

function pathEquals(a: Path, b: Path): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
