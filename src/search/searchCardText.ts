import { useCardStore } from '../store/cardStore'
import { useSectionStore } from '../section/sectionStore'
import { readableMd } from '../card/markdown/readable'
import { previewLabel } from '../card/previewLabel'
import { firstLineTitle } from '../card/firstLineTitle'

// 搜尋面板顯示卡片用的文字:標題、攤平的內文、所在群組。
// 讀 store 的部分放這裡,searchGroups.ts 才能維持純函式

// 第一個非空行當標題,跟白板上摺疊卡的標題同一套(firstLineTitle)
export function cardTitle(md: string): string {
  return firstLineTitle(md) || '(空白卡)'
}

// 去掉第一行(已經當標題顯示)後的 md,預覽欄的 MarkdownView 用
export function mdWithoutTitle(md: string): string {
  const lines = md.split('\n')
  const i = lines.findIndex((l) => l.trim().length > 0)
  return i < 0 ? '' : lines.slice(i + 1).join('\n').replace(/^\s*\n/, '')
}

// 內文攤成一行純文字:去掉行首 markdown 記號,引用轉成對方標題。
// `|$`:readableMd 會 trim,範本的空子彈變成行尾一個 `-`,後面已經沒有空白
export function cardBodyFlat(md: string): string {
  const cards = useCardStore.getState().cards
  return readableMd(mdWithoutTitle(md), (id) => previewLabel(cards.get(id)?.md))
    .replace(/^\s*(#{1,6}|[-*+]|>|\d+\.)(\s+|$)/gm, '')
    // 行內記號(粗體、刪除線、螢光、行內程式碼)在一行摘要裡只是雜訊
    .replace(/\*\*|__|~~|==|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// 卡片中心落在哪個群組框裡(跟 sectionGeometry 的「屬於」同一條規則)。
// 多個框疊在一起時取面積最小的,那通常是使用者最在意的那一層
export function sectionLabelOf(cardId: string): string | null {
  const p = useCardStore.getState().placements.get(cardId)
  if (!p) return null
  const cx = p.x + p.width / 2
  const cy = p.y + p.height / 2
  let best: { label: string; area: number } | null = null
  for (const s of useSectionStore.getState().sections.values()) {
    if (cx < s.x || cx > s.x + s.width || cy < s.y || cy > s.y + s.height) continue
    const area = s.width * s.height
    if (!best || area < best.area) best = { label: s.label, area }
  }
  return best ? best.label || '未命名群組' : null
}

// 「3 天前改過」:預覽欄 meta 用,粗略到天 / 週 / 月就夠
export function editedAgo(ts: number, now = Date.now()): string {
  const day = 86_400_000
  const d = Math.floor((now - ts) / day)
  if (d < 1) return '今天改過'
  if (d < 7) return `${d} 天前改過`
  if (d < 30) return `${Math.floor(d / 7)} 週前改過`
  if (d < 365) return `${Math.floor(d / 30)} 個月前改過`
  return `${Math.floor(d / 365)} 年前改過`
}
