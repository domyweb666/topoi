// 時間的寫法照設計稿:「下午 3:20」「昨天」「12 月 26 日」
const pad = (n: number) => String(n).padStart(2, '0')
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

export function clockLabel(d: Date): string {
  const h = d.getHours()
  return `${h < 12 ? '上午' : '下午'} ${h % 12 || 12}:${pad(d.getMinutes())}`
}

export function dayLabel(d: Date, now = new Date()): string {
  // 用四捨五入:有日光節約的地方一天可能是 23 或 25 小時
  const days = Math.round((dayStart(now) - dayStart(d)) / 86_400_000)
  if (days === 0) return '今天'
  if (days === 1) return '昨天'
  const md = `${d.getMonth() + 1} 月 ${d.getDate()} 日`
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()} 年 ${md}`
}

// 清單右邊那格:今天的寫幾點,之前的寫哪天
export function listLabel(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  if (now.getTime() - d.getTime() < 60_000) return '剛剛'
  const day = dayLabel(d, now)
  return day === '今天' ? clockLabel(d) : day
}
