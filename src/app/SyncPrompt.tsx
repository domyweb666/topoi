import { useEffect, useRef, useState } from 'react'
import { useEditingStore } from '../store/editingStore'
import { dismissSyncPrompt, useSyncStore } from '../persistence/syncStore'
import { resolveSync } from '../persistence/syncEngine'
import { formatWhen } from './syncText'

// 同步資料夾裡有另一台的新版時跳出來問(掛在 App 根節點,全站一份)。
// 正在編輯卡片時先不跳:搶走焦點會打斷輸入法組字,等編完再問。

export function SyncPrompt() {
  const { phase, remote, busy, dismissedId, firstTime } = useSyncStore()
  const editing = useEditingStore((s) => s.editingCardId !== null)
  const asking =
    (phase === 'remote_newer' || phase === 'conflict') &&
    remote !== null &&
    remote.id !== dismissedId &&
    !editing &&
    busy === null

  if (busy === 'loading' || busy === 'closing') {
    return (
      <SyncDialog title={busy === 'loading' ? '正在載入…' : '正在寫進同步資料夾…'} onEscape={null}>
        <div className="cardbox-confirm-message">
          {busy === 'loading'
            ? '先別關視窗,載入完會自動重新打開。'
            : '寫完就會關閉。要去用另一台的話,等雲端程式傳完再打開。'}
        </div>
      </SyncDialog>
    )
  }
  if (!asking) return null
  return <Ask key={remote.id + phase} conflict={phase === 'conflict'} firstTime={firstTime} remote={remote} />
}

type AskProps = {
  conflict: boolean
  firstTime: boolean
  remote: { id: string; deviceName: string; createdAt: number; cards: number }
}

function Ask({ conflict, firstTime, remote }: AskProps) {
  // 「用這台的」會讓另一台的內容退下來,多確認一次
  const [confirming, setConfirming] = useState(false)
  const from = `「${remote.deviceName}」在 ${formatWhen(remote.createdAt)} 同步了一份,有 ${remote.cards.toLocaleString()} 張卡片。`

  if (confirming) {
    return (
      <SyncDialog title="用這台的卡片?" onEscape={() => setConfirming(false)}>
        <div className="cardbox-confirm-message">
          {`其他電腦下次打開藕記,會換成這台的內容。「${remote.deviceName}」那份會留在同步資料夾裡,之後可以用「匯入備份」拿回來。`}
        </div>
        <div className="cardbox-confirm-actions">
          <button type="button" className="ui-action" onClick={() => setConfirming(false)}>
            返回
          </button>
          <button
            type="button"
            className="ui-action is-primary"
            onClick={() => void resolveSync('keep_local', remote.id)}
          >
            用這台的
          </button>
        </div>
      </SyncDialog>
    )
  }

  const title = !conflict
    ? '另一台電腦有比較新的卡片'
    : firstTime
      ? '兩台電腦各有一份卡片'
      : '兩台電腦的卡片對不起來'
  return (
    <SyncDialog title={title} onEscape={dismissSyncPrompt}>
      <div className="cardbox-confirm-message">
        {from}
        {conflict
          ? '兩份沒辦法自動合併,要選一份繼續用。沒選的那份會另外留著。'
          : firstTime
            ? '這台還沒有自己的卡片,可以直接載入。'
            : '這台從上次同步後沒有改過,可以直接換成新的。'}
      </div>
      <div className="cardbox-confirm-actions">
        <button type="button" className="ui-action" onClick={dismissSyncPrompt}>
          先不處理
        </button>
        {conflict && (
          <button type="button" className="ui-action" onClick={() => setConfirming(true)}>
            用這台的
          </button>
        )}
        <button
          type="button"
          className="ui-action is-primary"
          onClick={() => void resolveSync('load', remote.id)}
        >
          {conflict ? '用另一台的' : '載入'}
        </button>
      </div>
    </SyncDialog>
  )
}

type DialogProps = { title: string; onEscape: (() => void) | null; children: React.ReactNode }

function SyncDialog({ title, onEscape, children }: DialogProps) {
  const box = useRef<HTMLDivElement>(null)
  // 焦點放在對話框本身、不放按鈕:視窗是自己跳出來的,使用者可能正要按 Enter 或空白鍵
  useEffect(() => box.current?.focus(), [title])
  useEffect(() => {
    // 白板的快捷鍵掛在 window。在 document 攔下來,免得對話框開著時按 Delete 刪到後面的卡
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === 'Escape') onEscape?.()
      // Tab 只在對話框的按鈕之間繞
      if (e.key !== 'Tab') return
      const buttons = [...(box.current?.querySelectorAll('button') ?? [])]
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
      e.preventDefault()
      if (buttons.length === 0) return
      const next = at === -1 ? (e.shiftKey ? buttons.length - 1 : 0) : at + (e.shiftKey ? -1 : 1)
      buttons[(next + buttons.length) % buttons.length].focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onEscape])

  return (
    <div className="cardbox-confirm-overlay">
      <div
        ref={box}
        className="cardbox-confirm-box"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        style={{ outline: 'none' }}
      >
        <div className="cardbox-confirm-title">{title}</div>
        {children}
      </div>
    </div>
  )
}
