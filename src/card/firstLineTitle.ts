// 取卡片 md 的第一行當標題,去掉行首 markdown heading 標記與 list bullet。
// 抽出共用:DOM 摺疊卡(CardView)、Canvas medium tier 摺疊卡(CanvasLayer)都要用,
// 邏輯必須一致 — 在一個地方維護
export function firstLineTitle(md: string): string {
  const line = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  return line.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/^>\s*/, '')
}
