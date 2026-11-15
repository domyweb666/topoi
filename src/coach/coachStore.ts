import { create } from 'zustand'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'
import { useDialogStore } from '../app/dialogStore'
import { findHint } from './coachHints'

// 聚光燈提示的狀態:現在顯示哪一個、哪些看過了。
// 「看過」是介面偏好,存 localStorage,不進資料夾的 index.json:
// 換電腦重看一次沒關係,卡片資料夾不該混進這種東西。
// 提示大改時把 v1 改成 v2,舊使用者會再看一次。

const SEEN_KEY = 'cardbox.coach.v1.seen'
// 「不再提示」寫進 seen 的記號:之後新增的提示也一併不出現
const MUTE_ALL = '*'
// offer 之後等目標出現的時間;超過就放棄這一次(不算看過)
const TARGET_WAIT_MS = 600

export function parseSeen(raw: string | null): Set<string> {
  if (!raw) return new Set()
  try {
    const v: unknown = JSON.parse(raw)
    if (!Array.isArray(v)) return new Set()
    return new Set(v.filter((x): x is string => typeof x === 'string'))
  } catch {
    return new Set()
  }
}

function readSeen(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    return parseSeen(window.localStorage.getItem(SEEN_KEY))
  } catch {
    return new Set()
  }
}

function writeSeen(seen: ReadonlySet<string>): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]))
  } catch {
    // localStorage 滿或被禁用:看過紀錄只活在這次啟動,頂多下次再提示一次
  }
}

// 輸入法組字中不出提示(coachTriggers 掛 compositionstart / end 來設)。
// 放 module 變數:這是事件旗標不是資料,不需要訂閱
let composing = false
export function setCoachComposing(v: boolean): void {
  composing = v
}

// 現在適不適合冒一個提示出來。提示不能擋住正在做的事,所以寧可放棄這一次
function busy(): boolean {
  if (composing) return true
  if (useEditingStore.getState().editingCardId !== null) return true
  const ui = useUiStore.getState()
  if (ui.settingsTab !== null || ui.importOpen || ui.fullscreenCardId !== null) return true
  if (useDialogStore.getState().confirms.length > 0) return true
  // 拖卡、拉線中(body.cardbox-dragging 是拖曳期間鎖游標用的 class)
  if (typeof document !== 'undefined' && document.body.classList.contains('cardbox-dragging')) return true
  return false
}

export function coachTargetSelector(selector: string, scope: string | null): string {
  return scope ? `${scope} ${selector}` : selector
}

type CoachState = {
  active: string | null
  // 目標限定在某個元素裡找(例如「剛退出編輯的那張卡」),值是 CSS selector
  scope: string | null
  seen: ReadonlySet<string>
  shownThisSession: boolean
  isSeen: (id: string) => boolean
  offer: (id: string, scope?: string) => void
  dismiss: () => void
  markSeen: (id: string) => void
  muteAll: () => void
  resetAll: () => void
}

// 同一時間只等一個目標;新的 offer 進來,舊的等待作廢
let waitToken = 0

export const useCoachStore = create<CoachState>((set, get) => ({
  active: null,
  scope: null,
  seen: readSeen(),
  shownThisSession: false,

  isSeen: (id) => {
    const seen = get().seen
    return seen.has(MUTE_ALL) || seen.has(id)
  },

  offer: (id, scope) => {
    const s = get()
    const hint = findHint(id)
    // 一次啟動最多一個:同一天被提示好幾次,使用者只會一路按掉
    if (!hint || s.active !== null || s.shownThisSession || s.isSeen(id) || busy()) return
    const sel = coachTargetSelector(hint.selector, scope ?? null)
    const token = ++waitToken
    const startedAt = performance.now()
    const tryShow = () => {
      if (token !== waitToken) return
      const cur = get()
      if (cur.active !== null || cur.shownThisSession || cur.isSeen(id) || busy()) return
      if (document.querySelector(sel)) {
        set({ active: id, scope: scope ?? null, shownThisSession: true })
        return
      }
      if (performance.now() - startedAt < TARGET_WAIT_MS) window.setTimeout(tryShow, 60)
    }
    tryShow()
  },

  dismiss: () => {
    const id = get().active
    if (id === null) return
    get().markSeen(id)
  },

  markSeen: (id) => {
    const s = get()
    const patch: Partial<CoachState> = s.active === id ? { active: null, scope: null } : {}
    if (!s.seen.has(id)) {
      const seen = new Set(s.seen)
      seen.add(id)
      writeSeen(seen)
      patch.seen = seen
    }
    set(patch)
  },

  muteAll: () => {
    const seen = new Set(get().seen)
    seen.add(MUTE_ALL)
    writeSeen(seen)
    set({ seen, active: null, scope: null })
  },

  resetAll: () => {
    waitToken++
    const seen = new Set<string>()
    writeSeen(seen)
    set({ seen, active: null, scope: null, shownThisSession: false })
  },
}))
