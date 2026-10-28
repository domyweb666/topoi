import { useEffect } from 'react'
import { ILLUSTRATIONS } from '../assets/illustrations'
import { useTimeMachineNotice } from './timeMachine'

// 按「時光機」後在工具列下方浮出 4 秒的提示卡:插圖 + 這張卡多久沒動過。
// 不擋操作(pointer-events: none),點白板、開始編輯都照常。

const SHOW_MS = 4000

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
    <div key={notice.nonce} className="cardbox-timemachine-hud" role="status">
      <img src={ILLUSTRATIONS.timeMachine} alt="" width={56} height={56} />
      <div>
        <strong>時光機</strong>
        <span>{notice.days !== null ? `這張卡 ${notice.days} 天沒動過了` : '翻到一張比較舊的卡'}</span>
      </div>
    </div>
  )
}
