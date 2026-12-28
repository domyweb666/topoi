// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDialogStore } from '../dialogStore'
import { useUiStore } from '../../store/uiStore'
import { agreeAndSend, declineConsent, enterSupport, loadThread, loadTickets, retry, send, startThreadPolling, takeBack } from './supportActions'
import { SUPPORT_BASE } from './supportConfig'
import { fetchAttachment, fetchMessages, sendMessage } from './supportApi'
import { existingToken, forgetCachedToken, newToken, obtainToken } from './supportIdentity'
import { saveConsent } from './supportLocal'
import { NEW, resetSupportStore, setDraft, supportState, totalUnread, useSupportStore } from './supportStore'
import { checkUnread, installSupportWatcher, resetWatcher } from './supportWatcher'

const TOKEN = 'T'.repeat(43)
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const fail = (status: number, code: string, message: string) => json({ ok: false, code, message }, status)
const msg = (id: string, sender: 'user' | 'admin', body: string, at: string, client_id: string | null = null) => ({
  id, sender, body, attachment_url: null, created_at: at, client_id,
})
const ticket = (id: string, status = 'open') => ({ id, ticket_no: 1, status })
const settle = () => vi.waitFor(() => {
  if (Object.values(supportState().outgoing).flat().some((o) => o.status === 'sending')) throw new Error('還在送')
})
const useToken = () => localStorage.setItem('cardbox.support.token', TOKEN)

let net: ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>
const bodyOf = (n: number) => JSON.parse(net.mock.calls[n][1].body as string) as Record<string, string>

beforeEach(() => {
  localStorage.clear()
  forgetCachedToken()
  resetWatcher()
  resetSupportStore()
  useDialogStore.setState({ toasts: [] })
  useUiStore.setState({ settingsTab: null })
  net = vi.fn()
  vi.stubGlobal('fetch', net)
  window.fetch = net as unknown as typeof fetch
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('沒傳過訊息就不連網', () => {
  it('啟動、回到前景、打開分頁、看清單、打字、按先不要,都沒有請求,也不產生代碼', async () => {
    const stop = installSupportWatcher()
    window.dispatchEvent(new Event('focus'))
    await enterSupport()
    expect(supportState().view).toBe(NEW)
    await loadTickets()
    await loadThread('x')
    setDraft(NEW, { text: '打到一半' })
    send(NEW)
    expect(supportState().consentFor).toBe(NEW)
    declineConsent()
    await new Promise((r) => setTimeout(r, 20))
    stop()
    expect(net).not.toHaveBeenCalled()
    expect(localStorage.getItem('cardbox.support.token')).toBeNull()
    expect(supportState().drafts[NEW].text).toBe('打到一半')
  })
})

describe('裝置代碼', () => {
  it('43 個字的 base64url,每次不同', () => {
    expect(newToken()).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newToken()).not.toBe(newToken())
  })
  it('同時要兩次只產生一個,重開還是同一個', async () => {
    const [a, b] = await Promise.all([obtainToken(), obtainToken()])
    expect(a).toBe(b)
    forgetCachedToken()
    expect(await existingToken()).toBe(a)
  })
})

describe('API 層', () => {
  it('正式網域、斜線結尾、after 有編碼、帶代碼', async () => {
    net.mockResolvedValue(json({ ok: true, conversation: ticket('a'), messages: [] }))
    await fetchMessages(TOKEN, 'a', '2026-12-16T11:36:27.425123+00:00')
    const [url, init] = net.mock.calls[0]
    expect(SUPPORT_BASE).toBe('https://domyweb.org')
    expect(url).toBe(
      'https://domyweb.org/api/support/messages/?app=ouji&conversation_id=a&after=2026-12-16T11%3A36%3A27.425123%2B00%3A00',
    )
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${TOKEN}` })
  })
  it('帶圖用 multipart,不自己寫 Content-Type;沒有的裝置欄位不送', async () => {
    net.mockResolvedValue(json({ ok: true, message: msg('m', 'user', '', '2026-01-01T00:00:00Z'), conversation: ticket('a') }))
    await sendMessage(TOKEN, { ticketId: null, body: '', clientId: 'c', image: new Blob(['x'], { type: 'image/jpeg' }), device: { app_version: '1' } })
    const { body, headers } = net.mock.calls[0][1]
    const form = body as FormData
    expect(form.get('app')).toBe('ouji')
    expect(form.get('attachment')).toBeInstanceOf(Blob)
    expect(form.has('conversation_id')).toBe(false)
    expect(form.has('os_version')).toBe(false)
    expect(headers).not.toHaveProperty('Content-Type')
  })
  it('429:官網的話照用;Cloudflare 的網頁換成看得懂的', async () => {
    net.mockResolvedValueOnce(fail(429, 'rate_limited', '今天開太多張了。'))
    await expect(fetchMessages(TOKEN, 'a', null)).rejects.toMatchObject({ message: '今天開太多張了。', code: 'rate_limited' })
    net.mockResolvedValueOnce(new Response('<html>', { status: 429 }))
    await expect(fetchMessages(TOKEN, 'a', null)).rejects.toMatchObject({ message: '傳得太快了，等一分鐘再試。' })
    net.mockResolvedValueOnce(new Response('<html>', { status: 200 }))
    await expect(fetchMessages(TOKEN, 'a', null)).rejects.toMatchObject({ code: 'bad_response' })
    net.mockRejectedValueOnce(new TypeError('x'))
    await expect(fetchMessages(TOKEN, 'a', null)).rejects.toMatchObject({ code: 'network' })
  })
  it('附圖網址指到別處時不帶代碼出去', async () => {
    for (const p of ['https://evil.test/api/support/attachment/a/', '//evil.test/api/support/attachment/a/', '/api/support/attachment/../../x/']) {
      await expect(fetchAttachment(TOKEN, p)).rejects.toMatchObject({ code: 'bad_attachment' })
    }
    expect(net).not.toHaveBeenCalled()
  })
})

describe('傳送', () => {
  it('同意只問一次;失敗留著,重試用同一個 client_id,成功後轉到那張', async () => {
    supportStateView(NEW)
    setDraft(NEW, { text: ' 壞了 ' })
    send(NEW)
    net.mockRejectedValueOnce(new TypeError('斷線'))
    agreeAndSend()
    await settle()
    const [item] = supportState().outgoing[NEW]
    expect(item).toMatchObject({ status: 'failed', body: '壞了' })
    // 第一張還沒開成,不能再送出第二則(會多開一張)
    setDraft(NEW, { text: '補充' })
    send(NEW)
    expect(net).toHaveBeenCalledTimes(1)

    net.mockResolvedValueOnce(json({ ok: true, message: msg('m1', 'user', '壞了', '2026-12-28T00:00:00Z', item.clientId), conversation: ticket('t1') }))
    retry(NEW, item.clientId)
    retry(NEW, item.clientId)
    await settle()
    expect(net).toHaveBeenCalledTimes(2)
    expect(bodyOf(1).client_id).toBe(bodyOf(0).client_id)
    expect(bodyOf(1)).not.toHaveProperty('conversation_id')
    expect(supportState().view).toBe('t1')
    expect(supportState().drafts.t1.text).toBe('補充')
    send('t1')
    expect(supportState().consentFor).toBeNull()
    await settle()
    expect(bodyOf(2).conversation_id).toBe('t1')
  })
  it('官網其實收到了:撈到同一個 client_id 就只剩一則', async () => {
    saveConsent()
    net.mockRejectedValueOnce(new TypeError('斷線'))
    setDraft('t1', { text: '哈囉' })
    send('t1')
    await settle()
    const id = supportState().outgoing.t1[0].clientId
    net.mockResolvedValueOnce(json({ ok: true, conversation: ticket('t1'), messages: [msg('m1', 'user', '哈囉', '2026-12-28T00:00:00Z', id)] }))
    await loadThread('t1')
    expect(supportState().outgoing.t1).toHaveLength(0)
    expect(supportState().threads.t1.messages).toHaveLength(1)
  })
  it('重開 app 後沒送出去的還在,client_id 不變;拿回來改會回到輸入框', async () => {
    saveConsent()
    net.mockRejectedValueOnce(new TypeError('斷線'))
    setDraft(NEW, { text: '第一則' })
    send(NEW)
    await settle()
    const id = supportState().outgoing[NEW][0].clientId
    resetSupportStore()
    expect(supportState().outgoing[NEW][0]).toMatchObject({ clientId: id, status: 'failed' })
    takeBack(NEW, id)
    expect(supportState().drafts[NEW].text).toBe('第一則')
    resetSupportStore()
    expect(supportState().drafts[NEW].text).toBe('第一則')
  })
  it('超過 4000 字、空白都不送', () => {
    saveConsent()
    for (const text of ['  ', '字'.repeat(4001)]) {
      setDraft(NEW, { text })
      send(NEW)
    }
    expect(net).not.toHaveBeenCalled()
  })
  it('工單被刪掉:從清單拿掉、說一聲、還沒送的字搬到新問題', async () => {
    saveConsent()
    useToken()
    useSupportStore.setState({ view: 't1', tickets: [{ ...ticket('t1'), summary: 's', created_at: '', last_message_at: '', unread: 0 }] })
    net.mockResolvedValueOnce(fail(404, 'not_found', '找不到'))
    setDraft('t1', { text: '還有這個' })
    send('t1')
    await vi.waitFor(() => expect(supportState().tickets).toHaveLength(0))
    expect(supportState().view).toBe('list')
    expect(supportState().drafts[NEW].text).toBe('還有這個')
    expect(useDialogStore.getState().toasts[0].message).toContain('刪掉')
  })
})

describe('清單裡已經沒有的工單', () => {
  const row = (id: string) => ({ ...ticket(id), summary: id, created_at: '', last_message_at: '', unread: 0 })
  const list = (...ids: string[]) => json({ ok: true, conversations: ids.map(row) })
  const failed = (clientId: string, body: string, status: 'failed' | 'sending' = 'failed') => ({
    clientId, body, image: null, lostImage: false, createdAt: 0, status, error: '',
  })
  beforeEach(() => {
    saveConsent()
    useToken()
    useSupportStore.setState({ view: 'list' })
  })

  it('還有別張時,草稿和沒送出的搬到新問題,接在原有草稿後面;重開 app 還在,也不會再搬一次', async () => {
    setDraft(NEW, { text: '原本的' })
    setDraft('t1', { text: '打到一半' })
    setDraft('t2', { text: '別動我' })
    useSupportStore.setState({ outgoing: { t1: [failed('c1', '沒送出')], t2: [failed('c2', '也別動')] } })
    net.mockImplementation(async () => list('t2'))
    await loadTickets()
    const text = '原本的\n沒送出\n打到一半'
    expect(supportState().drafts[NEW].text).toBe(text)
    expect(supportState().drafts).not.toHaveProperty('t1')
    expect(supportState().outgoing).not.toHaveProperty('t1')
    expect(supportState().drafts.t2.text).toBe('別動我')
    expect(supportState().outgoing.t2).toHaveLength(1)
    expect(useDialogStore.getState().toasts).toHaveLength(1)
    resetSupportStore()
    await loadTickets()
    expect(supportState().drafts[NEW].text).toBe(text)
    expect(useDialogStore.getState().toasts).toHaveLength(1)
  })
  it('清單變成空的也搬;沒有字要搬就不出聲', async () => {
    setDraft('t1', { text: '' })
    setDraft('t2', { text: '留著' })
    net.mockImplementation(async () => list())
    await loadTickets()
    expect(supportState().drafts[NEW].text).toBe('留著')
    expect(useDialogStore.getState().toasts).toHaveLength(1)
    setDraft('t3', { text: '' })
    await loadTickets()
    expect(useDialogStore.getState().toasts).toHaveLength(1)
  })
  it('載入失敗、回應讀不懂、讀不到代碼,都不搬', async () => {
    setDraft('t1', { text: '別動' })
    net.mockRejectedValueOnce(new TypeError('斷線'))
    await loadTickets()
    net.mockResolvedValueOnce(fail(503, 'unavailable', '等一下'))
    await loadTickets()
    net.mockResolvedValueOnce(json({ ok: true }))
    await loadTickets()
    expect(supportState().listState).toBe('error')
    localStorage.removeItem('cardbox.support.token')
    forgetCachedToken()
    await loadTickets()
    expect(supportState().drafts.t1.text).toBe('別動')
    expect(supportState().drafts).not.toHaveProperty(NEW)
  })
  it('清單出發後才開成的工單:晚到的清單沒有它,字和那一列都留著', async () => {
    let answer: (r: Response) => void = () => {}
    net.mockImplementationOnce(() => new Promise((r) => { answer = r }))
    const loading = loadTickets()
    await vi.waitFor(() => expect(net).toHaveBeenCalledTimes(1))
    useSupportStore.setState({ view: NEW })
    setDraft(NEW, { text: '第一則' })
    net.mockResolvedValueOnce(json({ ok: true, message: msg('m1', 'user', '第一則', '2026-12-28T00:00:00Z'), conversation: ticket('fresh') }))
    send(NEW)
    setDraft(NEW, { text: '補充' })
    await settle()
    expect(supportState().drafts.fresh.text).toBe('補充')
    answer(list('t2'))
    await loading
    expect(supportState().drafts.fresh.text).toBe('補充')
    expect(supportState().tickets.map((t) => t.id)).toEqual(['fresh', 't2'])
    expect(supportState().view).toBe('fresh')
    // 之後才出發的清單也沒有它,就是真的被刪了
    net.mockResolvedValueOnce(list('t2'))
    await loadTickets()
    expect(supportState().drafts[NEW].text).toBe('補充')
  })
  it('正在送的那張先不動,有結果後再搬', async () => {
    setDraft('t1', { text: '草稿' })
    useSupportStore.setState({ outgoing: { t1: [failed('c1', '送出中', 'sending')] } })
    net.mockImplementation(async () => list('t2'))
    await loadTickets()
    expect(supportState().outgoing.t1).toHaveLength(1)
    expect(supportState().drafts.t1.text).toBe('草稿')
    expect(supportState().drafts).not.toHaveProperty(NEW)
    useSupportStore.setState({ outgoing: { t1: [failed('c1', '送出中')] } })
    await loadTickets()
    expect(supportState().drafts[NEW].text).toBe('送出中\n草稿')
  })
})

describe('字數', () => {
  it('換行算一個字:4000 字的多行訊息送得出去,送的是 \\n', async () => {
    saveConsent()
    const text = '字\n'.repeat(1999) + '字字'
    expect(text).toHaveLength(4000)
    net.mockRejectedValueOnce(new TypeError('斷線'))
    setDraft(NEW, { text })
    send(NEW)
    await settle()
    expect(bodyOf(0).body).toBe(text)
  })
})

describe('未讀與輪詢', () => {
  const unread = (n: number) => json({ ok: true, unread: n, conversations: [{ conversation_id: 't1', unread: n }] })
  it('節流;同一批只跳一次,重開 app 也不重跳;讀過後的新回覆會再跳', async () => {
    useToken()
    net.mockImplementation(async (url) =>
      url.includes('/unread/') ? unread(1) : json({ ok: true, conversation: ticket('t1'), messages: [] }))
    await checkUnread(0)
    await checkUnread(59_000)
    expect(net).toHaveBeenCalledTimes(1)
    expect(totalUnread(supportState())).toBe(1)
    await checkUnread(60_000)
    resetWatcher()
    await checkUnread(1)
    expect(useDialogStore.getState().toasts).toHaveLength(1)
    // 查未讀不會碰到會標成已讀的那支
    expect(net.mock.calls.every(([u]) => !u.includes('/messages/'))).toBe(true)

    useDialogStore.getState().toasts[0].action?.onClick()
    expect(useUiStore.getState().settingsTab).toBe('support')
    expect(supportState().view).toBe('t1')
    await loadThread('t1')
    expect(totalUnread(supportState())).toBe(0)
    useUiStore.setState({ settingsTab: null })
    await checkUnread(200_000)
    expect(useDialogStore.getState().toasts).toHaveLength(2)
  })
  it('查失敗安靜略過', async () => {
    useToken()
    net.mockResolvedValue(new Response('x', { status: 503 }))
    await checkUnread(0)
    expect(useDialogStore.getState().toasts).toHaveLength(0)
  })
  it('對話開著每 20 秒拉一次、帶上次撈到的時間,關掉就停', async () => {
    useToken()
    vi.useFakeTimers()
    const at = '2026-12-16T11:36:27.425123+00:00'
    net.mockImplementation(async () => json({ ok: true, conversation: ticket('t1'), messages: [msg('m1', 'admin', '嗨', at)] }))
    const stop = startThreadPolling('t1')
    await vi.advanceTimersByTimeAsync(100)
    expect(net).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(net).toHaveBeenCalledTimes(2)
    expect(new URL(net.mock.calls[1][0]).searchParams.get('after')).toBe(at)
    expect(supportState().threads.t1.messages).toHaveLength(1)
    stop()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(net).toHaveBeenCalledTimes(2)
  })
})

function supportStateView(view: string) {
  useSupportStore.setState({ view })
}
