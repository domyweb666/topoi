import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { IconBack } from '../toolbarIcons'
import { loadThread, startThreadPolling } from './supportActions'
import { SupportComposer } from './SupportComposer'
import { MessageRows } from './SupportMessages'
import { EMPTY_THREAD, NEW, NO_OUTGOING, setView, useSupportStore } from './supportStore'

const STATUS: Record<string, string> = {
  open: '等多米回覆。下次打開藕記有回覆會通知你。',
  answered: '多米回覆了',
  resolved: '已處理。有新的狀況，接著寫就好。',
}

function PaneHeader({ title, status, closeButton }: { title: string; status?: string; closeButton: ReactNode }) {
  return (
    <header className="cardbox-support-header">
      <button type="button" className="ui-btn cardbox-support-back" onClick={() => setView('list')}>
        <IconBack width={16} height={16} />
        全部
      </button>
      <div className="cardbox-support-title">
        <h1>{title}</h1>
        {status && <span>{status}</span>}
      </div>
      {closeButton}
    </header>
  )
}

export function SupportThread({ id, closeButton }: { id: string; closeButton: ReactNode }) {
  const ticket = useSupportStore((s) => s.tickets.find((t) => t.id === id))
  const thread = useSupportStore((s) => s.threads[id] ?? EMPTY_THREAD)
  const outgoing = useSupportStore((s) => s.outgoing[id] ?? NO_OUTGOING)
  useEffect(() => startThreadPolling(id), [id])

  const status = ticket?.status ?? (thread.messages.at(-1)?.sender === 'admin' ? 'answered' : 'open')
  return (
    <>
      <PaneHeader
        title={ticket?.summary || thread.messages[0]?.body || '支援對話'}
        status={thread.loaded || ticket ? (STATUS[status] ?? STATUS.open) : undefined}
        closeButton={closeButton}
      />
      <Scroller count={thread.messages.length + outgoing.length}>
        {!thread.loaded && !thread.error && thread.messages.length === 0 && (
          <p className="cardbox-support-note" role="status">
            讀取中…
          </p>
        )}
        {!thread.loaded && thread.error && (
          <div className="cardbox-support-problem" role="alert">
            <span>{thread.error}</span>
            <button type="button" className="ui-action is-sm" onClick={() => void loadThread(id)}>
              再試一次
            </button>
          </div>
        )}
        <MessageRows ticketKey={id} messages={thread.messages} outgoing={outgoing} />
      </Scroller>
      <div className="cardbox-support-foot">
        <SupportComposer key={id} ticketKey={id} placeholder="接著寫" />
      </div>
    </>
  )
}

export function SupportNew({ closeButton }: { closeButton: ReactNode }) {
  const outgoing = useSupportStore((s) => s.outgoing[NEW] ?? NO_OUTGOING)
  // 第一則送出去了、還沒拿到工單編號:畫面先長成對話的樣子
  if (outgoing.length > 0) {
    return (
      <>
        <PaneHeader title={outgoing[0].body || '回報新問題'} closeButton={closeButton} />
        <Scroller count={outgoing.length}>
          <MessageRows ticketKey={NEW} messages={[]} outgoing={outgoing} />
        </Scroller>
        <div className="cardbox-support-foot">
          <SupportComposer key="new-followup" ticketKey={NEW} placeholder="接著寫" />
        </div>
      </>
    )
  }
  return (
    <>
      <PaneHeader title="回報新問題" closeButton={closeButton} />
      <div className="cardbox-support-new">
        <p className="cardbox-support-lead">多米會親自看，回覆會出現在這裡。不用留名字，也不用留信箱。</p>
        <SupportComposer
          key="new"
          ticketKey={NEW}
          tall
          placeholder="哪裡壞了、哪裡看不懂、想要什麼功能，寫在這裡就好。"
        />
        <p className="cardbox-support-note">
          會一起送出：藕記版本、Windows 或 macOS 版本、處理器類型、語言。不同的問題分開寫，比較好追。
        </p>
      </div>
    </>
  )
}

// 新訊息進來捲到底;正在往上翻舊的就不動
function Scroller({ count, children }: { count: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  useLayoutEffect(() => {
    const el = ref.current
    if (el && atBottom.current) el.scrollTop = el.scrollHeight
  }, [count])
  return (
    <div
      ref={ref}
      className="cardbox-support-messages"
      role="log"
      aria-label="對話內容"
      tabIndex={0}
      onScroll={(e) => {
        const el = e.currentTarget
        atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
      }}
    >
      {children}
    </div>
  )
}
