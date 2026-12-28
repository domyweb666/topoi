import { retry, takeBack } from './supportActions'
import { SupportAttachment, SupportPicture } from './SupportImage'
import { clockLabel, dayLabel } from './supportDates'
import type { SupportMessage } from './supportApi'
import type { Outgoing } from './supportStore'

type Props = { ticketKey: string; messages: SupportMessage[]; outgoing: Outgoing[] }

export function MessageRows({ ticketKey, messages, outgoing }: Props) {
  const now = new Date()
  const dayOf = (d: Date) => (Number.isNaN(d.getTime()) ? '' : dayLabel(d, now))
  const days = [
    ...messages.map((m) => dayOf(new Date(m.created_at))),
    ...outgoing.map((o) => dayOf(new Date(o.createdAt))),
  ]
  const divider = (i: number) =>
    days[i] && days[i] !== days[i - 1] ? <span className="cardbox-support-day">{days[i]}</span> : null

  return (
    <>
      {messages.map((m, i) => (
        <div key={m.id} className={'cardbox-support-msg' + (m.sender === 'user' ? ' is-mine' : '')}>
          {divider(i)}
          {m.attachment_url && <SupportAttachment path={m.attachment_url} />}
          {m.body && <Bubble mine={m.sender === 'user'} text={m.body} />}
          <span className="cardbox-support-meta">{metaOf(m, now)}</span>
        </div>
      ))}
      {outgoing.map((o, i) => (
        <div key={o.clientId} className="cardbox-support-msg is-mine">
          {divider(messages.length + i)}
          {o.image && <SupportPicture blob={o.image} />}
          {o.body && <Bubble mine text={o.body} />}
          {o.status === 'sending' ? (
            <span className="cardbox-support-meta">傳送中…</span>
          ) : (
            <span className="cardbox-support-meta is-failed" role="alert">
              <span>
                沒送出去。{o.error}
                {o.lostImage && (o.body ? '附的圖沒有留下來，重試只會送文字。' : '附的圖沒有留下來，要重新附一次。')}
              </span>
              {!(o.lostImage && !o.body) && (
                <button type="button" onClick={() => retry(ticketKey, o.clientId)}>
                  重試
                </button>
              )}
              <button type="button" onClick={() => takeBack(ticketKey, o.clientId)}>
                拿回來改
              </button>
            </span>
          )}
        </div>
      ))}
    </>
  )
}

function Bubble({ mine, text }: { mine: boolean; text: string }) {
  return (
    <span className="cardbox-support-bubble">
      <span className="cardbox-sr-only">{mine ? '你說：' : '多米說：'}</span>
      {text}
    </span>
  )
}

function metaOf(m: SupportMessage, now: Date): string {
  const d = new Date(m.created_at)
  const time = Number.isNaN(d.getTime()) ? '' : clockLabel(d)
  if (m.sender === 'admin') return time ? `多米・${time}` : '多米'
  return now.getTime() - d.getTime() < 60_000 ? '剛剛・已送出' : time
}
