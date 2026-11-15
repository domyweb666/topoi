import { useEffect } from 'react'
import { Mascot } from '../mascot/Mascot'
import { useTimeMachineNotice } from './timeMachine'
import { jumpToCard } from './canvasNav'

// 按「時光機」後在工具列下方浮出 6 秒的提示卡:吉祥物揮手 + 哪張卡 + 多久沒動過
// (2026-11-01 多米:要看得出是哪張卡)。點提示卡再跳回那張卡(鏡頭已經飛過去了,
// 這是給已經滑走的人用的);提示卡以外的地方照常操作。

const SHOW_MS = 6000

export function TimeMachineHud() {
  const notice = useTimeMachineNotice((s) => s.notice)
  const clear = useTimeMachineNotice((s) => s.clear)

  useEffect(() => {
    if (!notice) return
    const t = window.setTimeout(clear, SHOW_MS)
    return () => window.clearTimeout(t)
  }, [notice, clear])

  if (!notice) return null
  return (
    <button
      key={notice.nonce}
      type="button"
      className="cardbox-timemachine-hud"
      role="status"
      title="點一下回到這張卡"
      onClick={() => jumpToCard(notice.cardId, true)}
    >
      <span className="cardbox-mascot-avatar" aria-hidden>
        <Mascot action="wave" crop="head" size={56} />
      </span>
      <div>
        <strong>{notice.title}</strong>
        <span>{notice.days !== null ? `這張卡 ${notice.days} 天沒動過了` : '翻到一張比較舊的卡'}</span>
      </div>
    </button>
  )
}
