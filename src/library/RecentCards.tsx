import { useEffect, useMemo, useState } from 'react'
import { useCardStore, type Card } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { firstLineTitle } from '../card/firstLineTitle'
import { jumpToCard } from '../app/canvasNav'
import { IconDoc } from '../app/toolbarIcons'

// 卡片庫頂端的「最近編輯」(2026-10-29)
//
// 為什麼加:剛寫過的卡最常要再回去,以前得記得它在白板哪裡或去搜尋。
// 這裡列最近改過的幾張,點了直接飛過去並進編輯;不在白板上的卡改開放大編輯。

const RECENT_N = 5

// 只取前 N 名,O(n) 掃一遍,不對上萬張卡整個排序
function topRecent(cards: Map<string, Card>, n: number): Card[] {
  const top: Card[] = []
  cards.forEach((c) => {
    if (top.length < n) {
      top.push(c)
      top.sort((a, b) => b.updatedAt - a.updatedAt)
      return
    }
    if (c.updatedAt <= top[n - 1].updatedAt) return
    top[n - 1] = c
    top.sort((a, b) => b.updatedAt - a.updatedAt)
  })
  return top
}

function relTime(ts: number, now: number): string {
  const min = Math.floor((now - ts) / 60000)
  if (min < 1) return '剛剛'
  if (min < 60) return `${min} 分鐘前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小時前`
  const day = Math.floor(hr / 24)
  return day < 30 ? `${day} 天前` : new Date(ts).toLocaleDateString('zh-TW')
}

export function RecentCards() {
  const cards = useCardStore((s) => s.cards)
  const recent = useMemo(() => topRecent(cards, RECENT_N), [cards])
  // 「幾分鐘前」的參考時間:開面板時取一次,之後每分鐘走一格
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(t)
  }, [])
  if (recent.length === 0) return null

  const open = (id: string) => {
    if (useCardStore.getState().placements.has(id)) jumpToCard(id, false)
    else useUiStore.getState().setFullscreenCardId(id)
  }

  return (
    <section className="cardbox-recent" aria-label="最近編輯">
      <h3 className="cardbox-recent-head">最近編輯</h3>
      {recent.map((c) => (
        <button
          key={c.id}
          type="button"
          className="cardbox-recent-item"
          onClick={() => open(c.id)}
          title={firstLineTitle(c.md) || '(空白卡)'}
        >
          <IconDoc width={14} height={14} />
          <span className="cardbox-recent-title">{firstLineTitle(c.md) || '(空白卡)'}</span>
          <span className="cardbox-recent-time">{relTime(c.updatedAt, now)}</span>
        </button>
      ))}
    </section>
  )
}
