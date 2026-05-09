// 從 markdown 抽出 [[id]] 的 targetId 列表
// 跟 parser 的 INLINE_RE 對齊條件:[a-zA-Z0-9_-]{6,}
const WIKILINK_RE = /\[\[([a-zA-Z0-9_-]{6,})\]\]/g

export function extractWikilinkTargets(md: string): string[] {
  const ids = new Set<string>()
  let m: RegExpExecArray | null
  WIKILINK_RE.lastIndex = 0
  while ((m = WIKILINK_RE.exec(md)) !== null) {
    ids.add(m[1])
  }
  return Array.from(ids)
}
