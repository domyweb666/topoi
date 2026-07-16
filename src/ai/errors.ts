// AI 供應商共用的錯誤型別與額度偵測。
//
// 為什麼需要:claude CLI 撞到訂閱上限時不會好好回錯 —— 有時無聲重試像卡死
// (最後被 180 秒看門狗砍掉,錯誤訊息誤導使用者以為 app 壞了),有時把
// "Claude AI usage limit reached|<unix ts>" 印在 stdout 就退出。codex 與
// OpenAI 相容端點各有自己的講法(429 / quota / rate limit)。這裡把三種後端的
// 「額度用完」統一成 AiUsageLimitError 一種,UI 只要認一種就能顯示友善訊息
// (借鑑 llm-gateway 模組的 UsageLimitError 家族,2026-07-16)。

export class AiUsageLimitError extends Error {
  readonly resetsAt: Date | null

  constructor(message: string, resetsAt: Date | null = null) {
    super(message)
    this.name = 'AiUsageLimitError'
    this.resetsAt = resetsAt
  }
}

// 錯誤輸出裡的撞牆字樣(對錯誤文字比對,不會對正常回答比對,誤判空間小)
const LIMIT_MARKERS = [
  'usage limit',
  'rate limit',
  'limit reached',
  'quota',
  'credits exhausted',
  'out of credits',
  '用量已達上限',
]

function formatResetTime(d: Date): string {
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`
}

export function buildUsageLimitError(resetsAt: Date | null = null): AiUsageLimitError {
  const when = resetsAt ? `,約 ${formatResetTime(resetsAt)} 重置` : ',稍後會自動重置'
  return new AiUsageLimitError(
    `AI 額度已達上限${when}。這是訂閱或 API 的用量限制,不是故障,晚點再問即可。`,
    resetsAt,
  )
}

// 掃錯誤文字找撞牆字樣;找到就回統一錯誤(順便解析 claude 的
// "…usage limit reached|1712345678" 重置時間戳),沒找到回 null。
export function detectUsageLimit(text: string): AiUsageLimitError | null {
  const low = text.toLowerCase()
  if (!LIMIT_MARKERS.some((m) => low.includes(m))) return null

  let resetsAt: Date | null = null
  const ts = /\|\s*(\d{10,13})/.exec(text)
  if (ts) {
    const n = Number(ts[1])
    const d = new Date(n < 1e12 ? n * 1000 : n)
    if (!Number.isNaN(d.getTime()) && d.getTime() > Date.now()) resetsAt = d
  }
  return buildUsageLimitError(resetsAt)
}
