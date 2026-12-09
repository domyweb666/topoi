import { firstLineTitle } from '../firstLineTitle'
import { readableMd } from '../markdown/readable'
import { useCardStore } from '../../store/cardStore'

// 卡片資訊側欄各區共用的文字小工具(2026-12-09 第 2 期)

export const EMPTY_TITLE = '(空白卡片)'

export function titleOf(md: string | undefined): string {
  return (md && firstLineTitle(md).trim()) || EMPTY_TITLE
}

function cut(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) + '…' : s
}

const titleById = (id: string): string => titleOf(useCardStore.getState().cards.get(id)?.md)

// 標題下面那一行灰字:第一行是標題,拿第二個有字的行。
// 走 readableMd:引用要顯示成卡名,不能露出一串 id
export function snippetOf(md: string, max = 40): string {
  const lines = readableMd(md, titleById)
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/^>\s*/, '').trim())
    .filter((l) => l.length > 0)
  return cut(lines[1] ?? '', max)
}

// 「哪一段連過來的」:找來源卡裡寫著 [[這張卡]] 的那一行。
// 手動拉的線沒有段落可指,回空字串,呼叫端就不顯示第二行
export function linkingLine(fromMd: string, toId: string, max = 24): string {
  const line = fromMd.split('\n').find((l) => l.includes(`[[${toId}`))
  if (!line) return ''
  // 引用的就是這張卡自己,換成卡名只會在側欄重複一次標題,直接拿掉。id 只有英數 _ -,不用跳脫
  const own = new RegExp(String.raw`\[\[${toId}(?:\|[^\]]*)?\]\]`, 'g')
  const text = readableMd(line.replace(own, ''), titleById)
    .replace(/^#+\s*/, '')
    .replace(/^[-*]\s+/, '')
    .replace(/^>\s*/, '')
    .trim()
  return text ? cut(text, max) : ''
}

// 例:7 月 12 日。跨年才帶年份,側欄窄,能省就省
export function shortDate(ts: number, now = Date.now()): string {
  const d = new Date(ts)
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  const md = `${d.getMonth() + 1} 月 ${d.getDate()} 日`
  return sameYear ? md : `${d.getFullYear()} 年 ${md}`
}

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts)
  if (diff < MIN) return '剛剛'
  if (diff < HOUR) return `${Math.floor(diff / MIN)} 分鐘前`
  if (diff < DAY) return `${Math.floor(diff / HOUR)} 小時前`
  if (diff < 30 * DAY) return `${Math.floor(diff / DAY)} 天前`
  return shortDate(ts, now)
}

// 附近的卡在這張卡的哪一邊。螢幕座標 y 往下是正
export function directionLabel(dx: number, dy: number): string {
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  // 斜角:兩軸差不到兩倍就算斜的,不然「右邊偏一點點下」會被叫成右下
  if (ax > ay * 2) return dx > 0 ? '右邊' : '左邊'
  if (ay > ax * 2) return dy > 0 ? '下面' : '上面'
  return (dx > 0 ? '右' : '左') + (dy > 0 ? '下' : '上')
}
