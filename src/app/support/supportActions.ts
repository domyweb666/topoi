import { appToast } from '../dialogStore'
import { useUiStore } from '../../store/uiStore'
import { fetchMessages, fetchTickets, sendMessage, SupportError, type SupportMessage } from './supportApi'
import { MAX_BODY, POLL_MS } from './supportConfig'
import { deviceInfo } from './supportDevice'
import { existingToken, obtainToken } from './supportIdentity'
import { rememberImage } from './supportImages'
import { hasConsent, loadNotified, saveConsent, saveNotified } from './supportLocal'
import {
  EMPTY_DRAFT,
  EMPTY_THREAD,
  isBlocked,
  mergeMessages,
  NEW,
  patchThread,
  setDraft,
  setOutgoing,
  setView,
  supportState as get,
  useSupportStore,
  type Outgoing,
} from './supportStore'

const set = useSupportStore.setState

// 每次「讀過某張」就加一。查未讀的請求出發後才讀過的話,晚到的數字是舊的,要丟掉
let readEpoch = 0
export const currentReadEpoch = () => readEpoch

// 工單 id → 第幾次送成功。清單的請求出發後才開成的工單,那份清單裡不會有,不能當成被刪掉
let sentSeq = 0
const sentAt = new Map<string, number>()

const messageOf = (err: unknown) => (err instanceof Error ? err.message : '沒有完成，再試一次。')
const isGone = (err: unknown) => err instanceof SupportError && err.code === 'not_found'

// 分頁打開:沒傳過訊息的人直接看到「回報新問題」(設計稿的第一次使用),傳過的看清單
export async function enterSupport(): Promise<void> {
  if (get().view !== null) return
  const token = await existingToken().catch(() => null)
  if (get().view === null) setView(token ? 'list' : NEW)
}

export async function loadTickets(): Promise<void> {
  const epoch = readEpoch
  const since = sentSeq
  try {
    const token = await existingToken()
    // 沒有代碼 = 沒傳過訊息,不連網
    if (!token) return set({ listState: 'ready', tickets: [], listError: '' })
    set({ listState: 'loading', listError: '' })
    const { conversations } = await fetchTickets(token)
    const listed = new Set(conversations.map((t) => t.id))
    const isNewer = (id: string) => (sentAt.get(id) ?? 0) > since
    set((s) => ({
      listState: 'ready',
      tickets: [...s.tickets.filter((t) => isNewer(t.id) && !listed.has(t.id)), ...conversations],
    }))
    rescueUnlisted((id) => listed.has(id) || isNewer(id))
    if (epoch === readEpoch) {
      const unread = Object.fromEntries(conversations.map((t) => [t.id, t.unread]))
      set({ unread })
      // 在清單上看到了,不用再跳提示
      saveNotified(unread)
    }
  } catch (err) {
    set({ listState: 'error', listError: messageOf(err) })
  }
}

export async function loadThread(id: string): Promise<void> {
  try {
    const token = await existingToken()
    if (!token) return
    const after = get().threads[id]?.cursor ?? null
    readEpoch++
    const { conversation, messages } = await fetchMessages(token, id, after)
    readEpoch++
    receive(id, messages)
    set((s) => ({
      unread: { ...s.unread, [id]: 0 },
      tickets: s.tickets.map((t) => (t.id === id ? { ...t, ...conversation, unread: 0 } : t)),
    }))
    const notified = loadNotified()
    if (notified[id]) saveNotified({ ...notified, [id]: 0 })
  } catch (err) {
    if (isGone(err)) dropTicket(id)
    else patchThread(id, { error: messageOf(err) })
  }
}

function receive(id: string, messages: SupportMessage[]): void {
  const thread = get().threads[id] ?? EMPTY_THREAD
  // 以為沒送出去、其實官網收到了的那則:撈到同一個 client_id 就從「沒送出去」拿掉
  const delivered = new Set(messages.map((m) => m.client_id).filter(Boolean))
  if (delivered.size > 0) setOutgoing(id, (list) => list.filter((o) => !delivered.has(o.clientId)))
  patchThread(id, {
    messages: mergeMessages(thread.messages, messages),
    cursor: messages.at(-1)?.created_at ?? thread.cursor,
    loaded: true,
    error: '',
  })
}

// 對話開著時才拉。視窗縮到最小時不拉:人沒在看,拉了官網會當成讀過
export function startThreadPolling(id: string): () => void {
  let busy = false
  const tick = async () => {
    if (busy || document.hidden) return
    busy = true
    await loadThread(id)
    busy = false
  }
  void tick()
  const timer = window.setInterval(() => void tick(), POLL_MS)
  const onVisible = () => void tick()
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

// 還沒送成的字搬到「回報新問題」,接在那裡原有的草稿後面。回傳有沒有東西可搬
function moveUnsentToNew(id: string): boolean {
  const s = get()
  const pending = s.outgoing[id] ?? []
  const draft = s.drafts[id] ?? EMPTY_DRAFT
  const kept = s.drafts[NEW] ?? EMPTY_DRAFT
  const lines = [...pending.map((o) => o.body), draft.text].filter((t) => t.trim())
  const image = pending.find((o) => o.image)?.image ?? draft.image
  if (lines.length === 0 && image === null) return false
  setDraft(NEW, { text: [kept.text, ...lines].filter((t) => t.trim()).join('\n'), image: kept.image ?? image })
  return true
}

// 清單上沒有的工單點不進去,留在它名下的字就再也看不到。只在清單成功載入後叫
function rescueUnlisted(isAlive: (id: string) => boolean): void {
  const { drafts, outgoing } = get()
  for (const id of new Set([...Object.keys(drafts), ...Object.keys(outgoing)])) {
    if (id === NEW || isAlive(id)) continue
    // 還在送的有結果之後再說,現在搬走可能變成送兩次
    if (outgoing[id]?.some((o) => o.status === 'sending')) continue
    dropTicket(id, true)
  }
}

// 站長刪掉的工單:從清單拿掉,還沒送成的字不讓它跟著不見
function dropTicket(id: string, quietIfEmpty = false): void {
  const moved = moveUnsentToNew(id)
  const without = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id))
  set((st) => ({
    tickets: st.tickets.filter((t) => t.id !== id),
    threads: without(st.threads),
    drafts: without(st.drafts),
    outgoing: without(st.outgoing),
    unread: without(st.unread),
    view: st.view === id ? 'list' : st.view,
  }))
  if (!moved && quietIfEmpty) return
  appToast(
    moved
      ? '這張回報已經被刪掉了。你還沒送出的字放到「回報新問題」裡了。'
      : '這張回報已經被刪掉了，從清單拿掉了。',
    'info',
    { durationMs: 6000 },
  )
}

export function send(key: string): void {
  const s = get()
  const draft = s.drafts[key] ?? EMPTY_DRAFT
  const body = draft.text.trim()
  if ((!body && !draft.image) || body.length > MAX_BODY || isBlocked(s, key)) return
  if (!hasConsent()) return set({ consentFor: key })
  const item: Outgoing = {
    clientId: crypto.randomUUID(),
    body,
    image: draft.image,
    lostImage: false,
    createdAt: Date.now(),
    status: 'sending',
    error: '',
  }
  setOutgoing(key, (list) => [...list, item])
  setDraft(key, EMPTY_DRAFT)
  void transmit(key, item)
}

export function agreeAndSend(): void {
  const key = get().consentFor
  if (!key) return
  saveConsent()
  set({ consentFor: null })
  send(key)
}

export const declineConsent = () => set({ consentFor: null })

export function retry(key: string, clientId: string): void {
  const item = get().outgoing[key]?.find((o) => o.clientId === clientId)
  if (!item || item.status !== 'failed') return
  setOutgoing(key, (list) => list.map((o) => (o === item ? { ...o, status: 'sending', error: '' } : o)))
  void transmit(key, item)
}

// 沒送出去的那則放回輸入框
export function takeBack(key: string, clientId: string): void {
  const item = get().outgoing[key]?.find((o) => o.clientId === clientId)
  if (!item || item.status !== 'failed') return
  const draft = get().drafts[key] ?? EMPTY_DRAFT
  setOutgoing(key, (list) => list.filter((o) => o !== item))
  setDraft(key, {
    text: [item.body, draft.text].filter((t) => t.trim()).join('\n'),
    image: draft.image ?? item.image,
  })
}

async function transmit(key: string, item: Outgoing): Promise<void> {
  try {
    const device = await deviceInfo()
    const token = await obtainToken()
    const { message, conversation } = await sendMessage(token, {
      ticketId: key === NEW ? null : key,
      body: item.body,
      clientId: item.clientId,
      image: item.image,
      device,
    })
    const id = conversation.id
    sentAt.set(id, ++sentSeq)
    if (item.image && message.attachment_url) rememberImage(message.attachment_url, item.image)
    setOutgoing(key, (list) => list.filter((o) => o.clientId !== item.clientId))
    const thread = get().threads[id] ?? EMPTY_THREAD
    patchThread(id, { messages: mergeMessages(thread.messages, [message]) })
    set((s) => {
      const old = s.tickets.find((t) => t.id === id)
      const ticket = {
        summary: message.body || '［圖片］',
        created_at: message.created_at,
        unread: 0,
        ...old,
        ...conversation,
        last_message_at: message.created_at,
      }
      return { tickets: [ticket, ...s.tickets.filter((t) => t.id !== id)] }
    })
    if (key === NEW && get().view === NEW) {
      // 等第一則送出的期間又打的字,跟著到新開的那張
      const typed = get().drafts[NEW]
      if (typed) {
        setDraft(id, typed)
        setDraft(NEW, EMPTY_DRAFT)
      }
      setView(id)
    }
  } catch (err) {
    if (key !== NEW && isGone(err)) return dropTicket(key)
    const error = messageOf(err)
    setOutgoing(key, (list) =>
      list.map((o) => (o.clientId === item.clientId ? { ...o, status: 'failed', error } : o)),
    )
  }
}

// 從 toast 打開:只有一張有新回覆就直接到那張,好幾張就到清單
export function openReplies(ids: string[]): void {
  const ui = useUiStore.getState()
  // 放大編輯的層級比設定高,不先收掉會被它蓋住
  if (ui.fullscreenCardId) ui.setFullscreenCardId(null)
  setView(ids.length === 1 ? ids[0] : 'list')
  ui.setSettingsTab('support')
}
