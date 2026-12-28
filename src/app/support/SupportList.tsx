import { useEffect, useRef, type ReactNode } from 'react'
import { IconPlus } from '../toolbarIcons'
import { loadTickets } from './supportActions'
import { listLabel } from './supportDates'
import { NEW, NO_OUTGOING, setView, unreadLabel, useSupportStore } from './supportStore'
import type { Ticket } from './supportApi'

// 認不得的狀態當成處理中,不要讓工單消失
const isDone = (t: Ticket) => t.status === 'resolved'
const lastLine = (t: Ticket) =>
  isDone(t) ? '有新的狀況，點進去接著寫就好' : t.status === 'answered' ? '多米回覆了' : '等多米回覆'

export function SupportList({ closeButton }: { closeButton: ReactNode }) {
  const tickets = useSupportStore((s) => s.tickets)
  const listState = useSupportStore((s) => s.listState)
  const listError = useSupportStore((s) => s.listError)
  const unsent = useSupportStore((s) => s.outgoing[NEW] ?? NO_OUTGOING)
  const newBtn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    void loadTickets()
    // 從對話按「全部」回來時,那顆按鈕已經不在了,焦點會掉到 body
    if (document.activeElement === document.body) newBtn.current?.focus()
  }, [])

  const active = tickets.filter((t) => !isDone(t))
  const done = tickets.filter(isDone)

  return (
    <>
      <header className="cardbox-settings-pane-header">
        <h1>支援對話</h1>
        {closeButton}
      </header>
      <div className="cardbox-settings-content cardbox-support-list">
        <div className="cardbox-support-intro">
          <div>
            <strong>有話直接跟多米說</strong>
            <span>多米會親自看，回覆會出現在這裡。不用留名字，也不用留信箱。</span>
          </div>
          <button ref={newBtn} type="button" className="ui-action is-primary" onClick={() => setView(NEW)}>
            <IconPlus width={14} height={14} />
            回報新問題
          </button>
        </div>

        {listState === 'error' && (
          <div className="cardbox-support-problem" role="alert">
            <span>{listError}</span>
            <button type="button" className="ui-action is-sm" onClick={() => void loadTickets()}>
              再試一次
            </button>
          </div>
        )}
        {listState === 'loading' && tickets.length === 0 && (
          <p className="cardbox-support-note" role="status">
            讀取中…
          </p>
        )}

        {(active.length > 0 || unsent.length > 0) && (
          <>
            <h3>處理中</h3>
            <div className="cardbox-support-rows">
              {unsent.map((o) => (
                <Row
                  key={o.clientId}
                  title={o.body || '［圖片］'}
                  sub={o.status === 'sending' ? '傳送中…' : '沒送出去，點進去重試'}
                  date=""
                  unread={0}
                  onOpen={() => setView(NEW)}
                />
              ))}
              {active.map((t) => (
                <TicketRow key={t.id} t={t} />
              ))}
            </div>
          </>
        )}
        {done.length > 0 && (
          <>
            <h3>已處理</h3>
            <div className="cardbox-support-rows">
              {done.map((t) => (
                <TicketRow key={t.id} t={t} />
              ))}
            </div>
          </>
        )}

        <p className="cardbox-support-note is-foot">
          會送出的只有你寫的訊息、附的圖和版本資訊。卡片留在這台電腦。沒傳過訊息，這裡不會連網。
        </p>
      </div>
    </>
  )
}

function TicketRow({ t }: { t: Ticket }) {
  const unread = useSupportStore((s) => s.unread[t.id] ?? 0)
  const failed = useSupportStore((s) => (s.outgoing[t.id] ?? NO_OUTGOING).some((o) => o.status === 'failed'))
  return (
    <Row
      title={t.summary}
      sub={failed ? '有一則沒送出去，點進去重試' : lastLine(t)}
      date={listLabel(t.last_message_at)}
      unread={unread}
      onOpen={() => setView(t.id)}
    />
  )
}

function Row(p: { title: string; sub: string; date: string; unread: number; onOpen: () => void }) {
  return (
    <button type="button" className="cardbox-support-row" onClick={p.onOpen}>
      <span className="cardbox-support-row-text">
        <strong>{p.title}</strong>
        <span>{p.sub}</span>
      </span>
      <span className="cardbox-support-row-side">
        <span>{p.date}</span>
        {p.unread > 0 && <strong>{unreadLabel(p.unread)}</strong>}
      </span>
    </button>
  )
}
