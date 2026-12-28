import { isTauri } from '../../persistence/tauriEnv'
import { APP_SLUG, SUPPORT_BASE } from './supportConfig'

// 跟官網的五支 API 講話。這一層只管請求與錯誤,不碰狀態、不管代碼從哪來。

export type SupportMessage = {
  id: string
  sender: 'user' | 'admin'
  body: string
  attachment_url: string | null
  // 時間當不透明字串:要當 after 帶回去時原樣帶,重新格式化會截掉微秒
  created_at: string
  client_id?: string | null
}
export type TicketHead = { id: string; ticket_no: number; status: string }
export type Ticket = TicketHead & {
  summary: string
  created_at: string
  last_message_at: string
  unread: number
}
export type DeviceInfo = {
  app_version?: string
  os_version?: string
  device_model?: string
  locale?: string
}

export class SupportError extends Error {
  status: number
  code: string
  constructor(message: string, status = 0, code = '') {
    super(message)
    this.name = 'SupportError'
    this.status = status
    this.code = code
  }
}

const ATTACHMENT_PREFIX = '/api/support/attachment/'
const JSON_TIMEOUT = 20_000
const UPLOAD_TIMEOUT = 60_000

// 官網沒開 CORS,桌面版走 plugin-http(Rust 端發請求)。瀏覽器的 fetch 只在開發時用,
// 對著有開 CORS 的假伺服器試畫面
async function supportFetch(): Promise<typeof fetch> {
  if (isTauri()) return (await import('@tauri-apps/plugin-http')).fetch
  if (import.meta.env.DEV) return window.fetch.bind(window)
  throw new SupportError('支援對話要在桌面版才能用。')
}

type Options = {
  method?: string
  query?: Record<string, string>
  body?: BodyInit
  json?: boolean
  timeout?: number
}

async function call<T>(token: string, path: string, opts: Options, read: (res: Response) => Promise<T>): Promise<T> {
  const url = new URL(path, SUPPORT_BASE)
  // URLSearchParams 會把 + 編成 %2B,after 裡的 +00:00 才不會變成空白
  if (opts.query) url.search = new URLSearchParams(opts.query).toString()
  const doFetch = await supportFetch()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeout ?? JSON_TIMEOUT)
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (opts.json) headers['Content-Type'] = 'application/json'
  try {
    const res = await doFetch(url.toString(), {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body,
      signal: ctrl.signal,
    })
    if (!res.ok) throw await toError(res)
    return await read(res)
  } catch (err) {
    if (err instanceof SupportError) throw err
    throw new SupportError('連不上網站，檢查網路後再試一次。', 0, 'network')
  } finally {
    clearTimeout(timer)
  }
}

// 官網的錯誤帶寫好的中文,直接給人看;Cloudflare 擋下來的頁面不是 JSON,照狀態碼給一句
async function toError(res: Response): Promise<SupportError> {
  const text = await res.text().catch(() => '')
  try {
    const data = JSON.parse(text) as { code?: unknown; message?: unknown }
    if (typeof data.message === 'string' && data.message) {
      return new SupportError(data.message, res.status, typeof data.code === 'string' ? data.code : '')
    }
  } catch {
    // 不是 JSON,往下走
  }
  if (res.status === 429) return new SupportError('傳得太快了，等一分鐘再試。', 429, 'rate_limited')
  return new SupportError(`網站暫時有狀況（${res.status}），等一下再試。`, res.status)
}

async function readJson<T>(res: Response): Promise<T> {
  // 讀到一半斷線會在這裡丟出來,由 call 當成網路問題;讀完了但不是 JSON 才是「讀不懂」
  const text = await res.text()
  let data: (T & { ok?: boolean }) | null = null
  try {
    data = JSON.parse(text) as T & { ok?: boolean }
  } catch {
    // 下面一起處理
  }
  if (!data || data.ok !== true) throw new SupportError('網站的回應讀不懂，等一下再試。', res.status, 'bad_response')
  return data
}

export function fetchTickets(token: string) {
  return call(token, '/api/support/conversations/', { query: { app: APP_SLUG } }, (r) =>
    readJson<{ conversations: Ticket[] }>(r),
  )
}

export function fetchUnread(token: string) {
  return call(token, '/api/support/unread/', { query: { app: APP_SLUG } }, (r) =>
    readJson<{ unread: number; conversations: { conversation_id: string; unread: number }[] }>(r),
  )
}

// 官網把這張標成讀過,所以只在那張對話真的開著時呼叫
export function fetchMessages(token: string, ticketId: string, after: string | null) {
  const query: Record<string, string> = { app: APP_SLUG, conversation_id: ticketId }
  if (after) query.after = after
  return call(token, '/api/support/messages/', { query }, (r) =>
    readJson<{ conversation: TicketHead; messages: SupportMessage[] }>(r),
  )
}

export type SendInput = {
  // null = 開一張新工單
  ticketId: string | null
  body: string
  clientId: string
  image: Blob | null
  device: DeviceInfo
}

export function sendMessage(token: string, input: SendInput) {
  const fields: Record<string, string> = { app: APP_SLUG, body: input.body, client_id: input.clientId }
  if (input.ticketId) fields.conversation_id = input.ticketId
  for (const [k, v] of Object.entries(input.device)) if (v) fields[k] = v
  let body: BodyInit = JSON.stringify(fields)
  if (input.image) {
    const form = new FormData()
    for (const [k, v] of Object.entries(fields)) form.append(k, v)
    form.append('attachment', input.image, 'screenshot.jpg')
    body = form
  }
  return call(
    token,
    '/api/support/messages/',
    { method: 'POST', body, json: !input.image, timeout: input.image ? UPLOAD_TIMEOUT : JSON_TIMEOUT },
    (r) => readJson<{ message: SupportMessage; conversation: TicketHead }>(r),
  )
}

export async function fetchAttachment(token: string, path: string): Promise<Blob> {
  // 只准讀這支 API 的路徑:代碼不能因為一個奇怪的 attachment_url 被帶去別的網址
  const url = new URL(path, SUPPORT_BASE)
  if (url.origin !== new URL(SUPPORT_BASE).origin || !url.pathname.startsWith(ATTACHMENT_PREFIX)) {
    throw new SupportError('圖片的位置不對。', 0, 'bad_attachment')
  }
  return call(token, url.pathname, { timeout: UPLOAD_TIMEOUT }, async (r) => {
    // blob 的型別照回應標頭;不是圖片就不給 <img>
    const type = r.headers.get('content-type')?.split(';')[0].trim() ?? ''
    if (!/^image\/(png|jpeg|webp|gif)$/.test(type)) throw new SupportError('圖片讀不出來。', r.status)
    return new Blob([await r.arrayBuffer()], { type })
  })
}
