import type { ReactNode } from 'react'
import { useCardStore } from '../../store/cardStore'

// 側欄一區的外框與一列卡片。五個區塊長得一樣,差別只在資料和空狀態的那句話。

export type InfoSectionId = 'backlinks' | 'outgoing' | 'tags' | 'nearby' | 'similar'

export function InfoSection({
  id,
  heading,
  count,
  tinted,
  children,
}: {
  id: InfoSectionId
  heading: string
  // 右邊那格灰字:可以是數量,也可以是「白板上 600 內」這種說明
  count?: ReactNode
  // 語意那一區底色深一點:它是推薦,不是事實,看起來要跟上面幾區有分別
  tinted?: boolean
  children: ReactNode
}) {
  return (
    <section
      className={'cardbox-info-sec' + (tinted ? ' is-tinted' : '')}
      data-info-section={id}
      aria-label={heading}
    >
      <h3 className="cardbox-info-sech">
        {heading}
        {count !== undefined && <span className="cardbox-info-sech-n">{count}</span>}
      </h3>
      {children}
    </section>
  )
}

export function InfoEmpty({ children }: { children: ReactNode }) {
  return <p className="cardbox-info-empty">{children}</p>
}

// 一列卡片:編號章(有盧曼編號才有)+ 標題 + 第二行灰字,右邊可以再塞一顆按鈕。
// 整列是一顆按鈕(點了飛過去);旁邊的動作鈕放在外面,不能巢狀 button
export function InfoRow({
  cardId,
  title,
  sub,
  aside,
  action,
  onOpen,
}: {
  cardId: string
  title: string
  sub?: string
  aside?: string
  action?: ReactNode
  onOpen: (id: string) => void
}) {
  const luhmannId = useCardStore((s) => s.cards.get(cardId)?.luhmannId)
  return (
    <div className="cardbox-info-li">
      <button
        type="button"
        className="cardbox-info-li-main"
        onClick={() => onOpen(cardId)}
        title={`跳到「${title}」`}
      >
        {luhmannId && <span className="cardbox-info-stamp">{luhmannId}</span>}
        <span className="cardbox-info-li-text">
          <span className="cardbox-info-li-title">{title}</span>
          {sub && <span className="cardbox-info-li-sub">{sub}</span>}
        </span>
        {aside && <span className="cardbox-info-li-aside">{aside}</span>}
      </button>
      {action}
    </div>
  )
}
