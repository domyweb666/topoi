import { LS_PREFIX } from './supportConfig'

// 只留在這台電腦的小東西:同意過沒、打到一半的字、還沒送成功的那幾則、哪些回覆已經提示過。
// 圖不存(localStorage 放不下),只在這次開著的期間留在記憶體。

export type SavedOutgoing = { clientId: string; body: string; createdAt: number; hadImage: boolean }
export type SavedPending = {
  drafts: Record<string, string>
  outgoing: Record<string, SavedOutgoing[]>
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(LS_PREFIX + key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(LS_PREFIX + key, JSON.stringify(value))
  } catch {
    // 存不進去就只活在這次 session
  }
}

export const hasConsent = () => read<unknown>('consent', false) === true
export const saveConsent = () => write('consent', true)

export const loadPending = () => {
  const p = read<Partial<SavedPending>>('pending', {})
  return { drafts: p.drafts ?? {}, outgoing: p.outgoing ?? {} }
}
export const savePending = (p: SavedPending) => write('pending', p)

// 工單 id → 已經用 toast 提示過的未讀數
export const loadNotified = () => read<Record<string, number>>('notified', {})
export const saveNotified = (n: Record<string, number>) => write('notified', n)
