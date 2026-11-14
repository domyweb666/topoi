import { useEffect } from 'react'
import { useDialogStore } from './dialogStore'

// 全域對話框容器 — 掛在 App 根節點一次,渲染所有 confirm modal 與 toast。
// confirm 用 appConfirm() 推進來,toast 用 appToast() 推進來(見 dialogStore.ts)。

export function AppDialogs() {
  const confirms = useDialogStore((s) => s.confirms)
  const toasts = useDialogStore((s) => s.toasts)
  const resolveConfirm = useDialogStore((s) => s._resolveConfirm)
  const dismissToast = useDialogStore((s) => s._dismissToast)

  // 只處理「最上面那個」confirm 的鍵盤:Esc=取消 / Enter=確認
  const top = confirms[confirms.length - 1]
  useEffect(() => {
    if (!top) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        resolveConfirm(top.id, false)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        resolveConfirm(top.id, true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [top, resolveConfirm])

  return (
    <>
      {top && (
        <div
          className="cardbox-confirm-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) resolveConfirm(top.id, false)
          }}
        >
          <div className="cardbox-confirm-box" onMouseDown={(e) => e.stopPropagation()}>
            <div className="cardbox-confirm-title">{top.title}</div>
            <div className="cardbox-confirm-message">{top.message}</div>
            <div className="cardbox-confirm-actions">
              <button type="button" className="ui-action" onClick={() => resolveConfirm(top.id, false)}>
                {top.cancelLabel}
              </button>
              <button
                type="button"
                className={top.danger ? 'ui-action is-danger' : 'ui-action is-primary'}
                onClick={() => resolveConfirm(top.id, true)}
                autoFocus
              >
                {top.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {toasts.length > 0 && (
        <div className="cardbox-toast-stack">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={'cardbox-toast is-' + t.kind + (t.action ? ' has-action' : '')}
              onClick={() => dismissToast(t.id)}
              role="status"
            >
              <span className="cardbox-toast-msg">{t.message}</span>
              {t.action && (
                <button
                  type="button"
                  className="cardbox-toast-action"
                  onClick={(e) => {
                    e.stopPropagation()
                    t.action?.onClick()
                    dismissToast(t.id)
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
