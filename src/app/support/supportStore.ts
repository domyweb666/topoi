import { create } from 'zustand'
import type { SupportMessage, Ticket } from './supportApi'
import { loadPending, savePending } from './supportLocal'

// 支援對話的狀態。網路動作在 supportActions.ts,查未讀在 supportWatcher.ts。
// 草稿、傳送中的訊息用同一種 key:工單 id,或 'new'(還沒開成的那張)

export const NEW = 'new'

export type Draft = { text: string; image: Blob | null }
export type Outgoing = {
  // 按下傳送時就定,重試用同一個,官網才認得出是同一則
  clientId: string
  body: string
  image: Blob | null
  // 重開 app 之後圖不在了,重試只剩文字,要講清楚
  lostImage: boolean
  createdAt: number
  status: 'sending' | 'failed'
  error: string
}
export type Thread = {
  messages: SupportMessage[]
  // 下一次的 after:上一次「撈到」的最後一則。不用自己送出拿回來的那則,
  // 送出前多米剛好回了的話,從它往後撈會漏掉那則回覆
  cursor: string | null
  loaded: boolean
  error: string
}

export const EMPTY_DRAFT: Draft = { text: '', image: null }
export const EMPTY_THREAD: Thread = { messages: [], cursor: null, loaded: false, error: '' }
export const NO_OUTGOING: Outgoing[] = []

export type SupportState = {
  // null = 還沒決定(分頁剛打開);'list' | 'new' | 工單 id
  view: string | null
  tickets: Ticket[]
  listState: 'idle' | 'loading' | 'ready' | 'error'
  listError: string
  threads: Record<string, Thread>
  drafts: Record<string, Draft>
  outgoing: Record<string, Outgoing[]>
  unread: Record<string, number>
  // 同意框開著:值 = 等著送的那份草稿的 key
  consentFor: string | null
  // 放大看的那張圖
  viewer: Blob | null
}

function restore(): Pick<SupportState, 'drafts' | 'outgoing'> {
  const saved = loadPending()
  const drafts: Record<string, Draft> = {}
  for (const [k, text] of Object.entries(saved.drafts)) drafts[k] = { text, image: null }
  const outgoing: Record<string, Outgoing[]> = {}
  for (const [k, list] of Object.entries(saved.outgoing)) {
    // 關掉 app 時還在送的,不知道送到沒:當成沒送出去,重試時官網用 client_id 認
    outgoing[k] = list.map((o) => ({
      clientId: o.clientId,
      body: o.body,
      createdAt: o.createdAt,
      image: null,
      lostImage: o.hadImage,
      status: 'failed',
      error: '',
    }))
  }
  return { drafts, outgoing }
}

export const initialSupportState = (): SupportState => ({
  view: null,
  tickets: [],
  listState: 'idle',
  listError: '',
  threads: {},
  unread: {},
  consentFor: null,
  viewer: null,
  ...restore(),
})

export const useSupportStore = create<SupportState>(() => initialSupportState())

const { getState: get, setState: set } = useSupportStore

useSupportStore.subscribe((s, prev) => {
  if (s.drafts === prev.drafts && s.outgoing === prev.outgoing) return
  const drafts: Record<string, string> = {}
  for (const [k, d] of Object.entries(s.drafts)) if (d.text) drafts[k] = d.text
  const outgoing: Parameters<typeof savePending>[0]['outgoing'] = {}
  for (const [k, list] of Object.entries(s.outgoing)) {
    if (list.length === 0) continue
    outgoing[k] = list.map((o) => ({
      clientId: o.clientId,
      body: o.body,
      createdAt: o.createdAt,
      hadImage: o.image !== null || o.lostImage,
    }))
  }
  savePending({ drafts, outgoing })
})

export const totalUnread = (s: SupportState) => Object.values(s.unread).reduce((a, b) => a + b, 0)
export const unreadLabel = (n: number) => `${n} 則新回覆`

export function setView(view: string | null): void {
  set({ view })
}

export function setDraft(key: string, patch: Partial<Draft>): void {
  set((s) => ({ drafts: { ...s.drafts, [key]: { ...(s.drafts[key] ?? EMPTY_DRAFT), ...patch } } }))
}

export function patchThread(id: string, patch: Partial<Thread>): void {
  set((s) => ({ threads: { ...s.threads, [id]: { ...(s.threads[id] ?? EMPTY_THREAD), ...patch } } }))
}

export function setOutgoing(key: string, fn: (list: Outgoing[]) => Outgoing[]): void {
  set((s) => ({ outgoing: { ...s.outgoing, [key]: fn(s.outgoing[key] ?? []) } }))
}

const timeOf = (m: SupportMessage) => {
  const t = Date.parse(m.created_at)
  return Number.isNaN(t) ? Infinity : t
}

// 同一個 id 不重複,照時間排(sort 是穩定的,同一刻維持原本先後)
export function mergeMessages(have: SupportMessage[], incoming: SupportMessage[]): SupportMessage[] {
  const known = new Set(have.map((m) => m.id))
  const fresh = incoming.filter((m) => !known.has(m.id))
  if (fresh.length === 0) return have
  return [...have, ...fresh].sort((a, b) => {
    const [x, y] = [timeOf(a), timeOf(b)]
    return x === y ? 0 : x - y
  })
}

// 有還沒結果的那則時不能再送:開新工單的第一則沒成功前再送,會多開一張
export function isBlocked(s: SupportState, key: string): boolean {
  const list = s.outgoing[key] ?? NO_OUTGOING
  return key === NEW ? list.length > 0 : list.some((o) => o.status === 'sending')
}

export function resetSupportStore(): void {
  set(initialSupportState(), true)
}

export const supportState = get
