import { create } from 'zustand'

// 自製輕量對話框 — 取代 window.confirm / window.alert / window.prompt
//
// 為什麼自己做:Tauri webview 不支援原生 window.confirm/alert/prompt,
// 呼叫會直接拋 "dialog.confirm not allowed",導致刪卡確認等動作整個失效。
//
// 兩種 UI:
//  - confirm:置中 modal,回傳 Promise<boolean> 給呼叫端 await
//  - toast:右下角短暫提示,非阻塞,給「動作失敗」這類通知用

export type ConfirmRequest = {
  id: number
  title: string
  message: string
  confirmLabel: string
  cancelLabel: string
  danger: boolean
  resolve: (ok: boolean) => void
}

export type ToastKind = 'info' | 'error' | 'success'
export type ToastAction = { label: string; onClick: () => void }
export type ToastItem = {
  id: number
  message: string
  kind: ToastKind
  // 可選的一顆動作鈕(「復原」)。刪除這類動作不跳確認框,靠這顆回得去(W2-12)
  action?: ToastAction
}

type DialogState = {
  confirms: ConfirmRequest[]
  toasts: ToastItem[]
  // internal — 由 helper 與元件呼叫,不要在 UI 直接用
  _pushConfirm: (req: ConfirmRequest) => void
  _resolveConfirm: (id: number, ok: boolean) => void
  _pushToast: (t: ToastItem) => void
  _dismissToast: (id: number) => void
}

export const useDialogStore = create<DialogState>((set, get) => ({
  confirms: [],
  toasts: [],
  _pushConfirm: (req) => set((s) => ({ confirms: [...s.confirms, req] })),
  _resolveConfirm: (id, ok) => {
    const req = get().confirms.find((c) => c.id === id)
    if (!req) return
    req.resolve(ok)
    set((s) => ({ confirms: s.confirms.filter((c) => c.id !== id) }))
  },
  _pushToast: (t) => set((s) => ({ toasts: [...s.toasts, t] })),
  _dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

let nextId = 1

export type ConfirmOptions = {
  title?: string
  confirmLabel?: string
  cancelLabel?: string
  // danger=true 把確認鈕變紅,給刪除這類破壞性動作用
  danger?: boolean
}

// 取代 window.confirm — 回傳 Promise<boolean>,呼叫端要 await
export function appConfirm(message: string, opts: ConfirmOptions = {}): Promise<boolean> {
  return new Promise((resolve) => {
    useDialogStore.getState()._pushConfirm({
      id: nextId++,
      title: opts.title ?? '請確認',
      message,
      confirmLabel: opts.confirmLabel ?? '確定',
      cancelLabel: opts.cancelLabel ?? '取消',
      danger: opts.danger ?? false,
      resolve,
    })
  })
}

export type ToastOptions = {
  action?: ToastAction
  // 帶動作鈕的 toast 預設留 6 秒,讓人來得及看到、移過去按
  durationMs?: number
}

// 取代 window.alert — 非阻塞 toast,預設 3.5 秒自動消失
export function appToast(message: string, kind: ToastKind = 'info', opts: ToastOptions = {}): void {
  const id = nextId++
  useDialogStore.getState()._pushToast({ id, message, kind, action: opts.action })
  setTimeout(() => {
    useDialogStore.getState()._dismissToast(id)
  }, opts.durationMs ?? (opts.action ? 6000 : 3500))
}
