// 支援對話的假官網,照 domyweb 的 docs/支援對話-API.md 回應。資料只在記憶體,重開就清空。
// 用法:
//   node scripts/support-mock.mjs              開在 http://localhost:4599
//   VITE_SUPPORT_BASE_URL=http://localhost:4599 npm run dev   (或 npm run tauri:dev)
// 假裝站長做事(網址直接用瀏覽器開也行):
//   /mock/reply?body=收到      在最近那張工單回一則(加 &image=1 帶一張圖)
//   /mock/resolve  /mock/delete   把最近那張標成已處理 / 刪掉
//   /mock/fail?n=1&mode=drop      接下來 n 次傳送出錯:drop=收到了但斷線、cf429、json429、503
//   /mock/log                     看收到過哪些請求
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.SUPPORT_MOCK_PORT ?? 4599)
const owners = new Map() // token → 工單[]
const files = new Map()
const log = []
let failing = { n: 0, mode: '' }
let clock = 0
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

// 正式站的時間帶微秒,照著給,才測得到 after 有沒有原樣帶回來
const stamp = () => new Date().toISOString().replace('Z', String(clock++ % 1000).padStart(3, '0') + '+00:00')
const latest = () => [...owners.values()].flat().sort((a, b) => (a.last < b.last ? 1 : -1))[0]
const head = (t) => ({ id: t.id, ticket_no: t.no, status: t.status })
const unreadOf = (t) => t.messages.filter((m) => m.sender === 'admin' && m.created_at > t.read).length

function add(t, sender, body, clientId, image) {
  const m = { id: randomUUID(), sender, body, attachment_url: null, created_at: stamp(), client_id: clientId }
  if (image) {
    m.attachment_url = `/api/support/attachment/${t.id}/${m.id}.${image.type.split('/')[1]}/`
    files.set(m.attachment_url, { ...image, ticket: t })
  }
  t.messages.push(m)
  t.last = m.created_at
  t.status = sender === 'admin' ? 'answered' : 'open'
  return m
}

async function readFields(req) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks)
  const type = req.headers['content-type'] ?? ''
  if (type.includes('application/json')) return { fields: JSON.parse(raw.toString('utf8')), image: null }
  const form = await new Response(raw, { headers: { 'content-type': type } }).formData()
  const fields = Object.fromEntries([...form].filter(([, v]) => typeof v === 'string'))
  const f = form.get('attachment')
  return { fields, image: f ? { type: f.type, data: Buffer.from(await f.arrayBuffer()) } : null }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`)
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  const json = (data, status = 200) => {
    res.writeHead(status, { ...cors, 'content-type': 'application/json' })
    res.end(JSON.stringify(data))
  }
  const fail = (status, code, message) => json({ ok: false, code, message }, status)
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()

  if (url.pathname.startsWith('/mock/')) {
    const t = latest()
    const q = url.searchParams
    switch (url.pathname.slice(6)) {
      case 'log': return json(log)
      case 'clear': log.length = 0; return json({ ok: true })
      case 'fail': failing = { n: Number(q.get('n') ?? 1), mode: q.get('mode') ?? '503' }; return json(failing)
      case 'reply': return t ? json(add(t, 'admin', q.get('body') ?? '收到，我看一下', null, q.has('image') ? { type: 'image/png', data: PIXEL } : null)) : fail(404, 'none', '還沒有工單')
      case 'resolve': if (t) t.status = 'resolved'; return json({ ok: !!t })
      case 'delete': for (const list of owners.values()) if (list.includes(t)) list.splice(list.indexOf(t), 1); return json({ ok: !!t })
      case 'upload': { const f = [...files.values()].filter((x) => x.type === 'image/jpeg').at(-1); res.writeHead(f ? 200 : 404, cors); return res.end(f?.data) }
    }
    return fail(404, 'none', '沒有這個')
  }

  const token = (req.headers.authorization ?? '').replace(/^Bearer /, '')
  const entry = { method: req.method, path: url.pathname + url.search, token, ua: req.headers['user-agent'], origin: req.headers.origin }
  log.push(entry)
  if (!url.pathname.endsWith('/')) return fail(404, 'no_slash', '少了結尾斜線')
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return fail(401, 'invalid_token', '代碼格式不對。')
  const mine = owners.get(token) ?? []

  if (url.pathname.startsWith('/api/support/attachment/')) {
    const f = files.get(url.pathname)
    if (!f || !mine.includes(f.ticket)) return res.writeHead(404, cors).end('not found')
    return res.writeHead(200, { ...cors, 'content-type': f.type }).end(f.data)
  }
  if (req.method === 'POST' && url.pathname === '/api/support/messages/') {
    const { fields, image } = await readFields(req)
    entry.fields = fields
    if (image) entry.image = { type: image.type, bytes: image.data.length }
    if (fields.app !== 'ouji') return fail(422, 'unknown_app', '不認得的 app。')
    const mode = failing.n > 0 ? (failing.n--, failing.mode) : ''
    if (mode === 'cf429') return res.writeHead(429, { ...cors, 'content-type': 'text/html' }).end('<html>rate limited</html>')
    if (mode === 'json429') return fail(429, 'rate_limited', '訊息傳得太快了，等一分鐘再傳。')
    if (mode === '503') return fail(503, 'unavailable', '網站暫時有狀況，等一下再傳。')
    for (const t of mine) {
      const dup = t.messages.find((m) => m.client_id && m.client_id === fields.client_id)
      if (dup) return json({ ok: true, message: dup, conversation: head(t) })
    }
    let t = mine.find((x) => x.id === fields.conversation_id)
    if (fields.conversation_id && !t) return fail(404, 'not_found', '找不到這張回報。')
    if (!t) {
      t = { id: randomUUID(), no: mine.length + 1, status: 'open', messages: [], read: '', created: stamp(), last: '' }
      owners.set(token, [...mine, t])
    }
    const message = add(t, 'user', String(fields.body ?? '').trim(), fields.client_id ?? null, image)
    if (mode === 'drop') {
      // 回到一半才斷:連標頭都沒回就斷的話,瀏覽器會自己重送,測不到 app 的重試
      res.writeHead(200, { ...cors, 'content-type': 'application/json', 'content-length': 999 })
      res.write('{')
      return setTimeout(() => req.socket.destroy(), 50)
    }
    return json({ ok: true, message, conversation: head(t) })
  }
  if (url.pathname === '/api/support/messages/') {
    const t = mine.find((x) => x.id === url.searchParams.get('conversation_id'))
    if (!t) return fail(404, 'not_found', '找不到這張回報。')
    const after = url.searchParams.get('after') ?? ''
    t.read = stamp()
    return json({ ok: true, conversation: head(t), messages: t.messages.filter((m) => m.created_at > after) })
  }
  const sorted = [...mine].sort((a, b) => (a.last < b.last ? 1 : -1))
  if (url.pathname === '/api/support/conversations/') {
    return json({ ok: true, conversations: sorted.map((t) => ({ ...head(t), summary: t.messages[0].body || '［圖片］', created_at: t.created, last_message_at: t.last, unread: unreadOf(t) })) })
  }
  if (url.pathname === '/api/support/unread/') {
    const list = sorted.map((t) => ({ conversation_id: t.id, unread: unreadOf(t) }))
    return json({ ok: true, unread: list.reduce((n, c) => n + c.unread, 0), conversations: list })
  }
  return fail(404, 'none', '沒有這支')
}).listen(PORT, '127.0.0.1', () => console.log(`[support-mock] http://localhost:${PORT}`))
