import { useEffect, useState } from 'react'
import { useVoiceStore, sampleRecorder } from './voiceStore'

// 錄音中的浮層。放畫面底部中央:錄音時人的注意力在「我講到哪」,
// 不是在白板上,蓋住一點點卡片沒關係,但不能蓋到頂部工具列的搜尋。

function fmt(ms: number): string {
  const total = Math.floor(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function VoiceHud() {
  const phase = useVoiceStore((s) => s.phase)
  const target = useVoiceStore((s) => s.target)
  const [sample, setSample] = useState({ elapsedMs: 0, level: 0 })

  // 100ms 一次夠了:秒數跳一次要 1000ms,音量條用來確認「有在收音」而不是看波形
  useEffect(() => {
    if (phase !== 'recording') return
    const id = window.setInterval(() => {
      const s = sampleRecorder()
      if (s) setSample(s)
    }, 100)
    return () => window.clearInterval(id)
  }, [phase])

  if (phase === 'idle') return null

  const working = phase === 'transcribing' || phase === 'polishing'

  return (
    <div className="cardbox-voice-hud" role="status">
      {phase === 'recording' ? (
        <>
          <span className="cardbox-voice-dot" aria-hidden />
          <span className="cardbox-voice-time">{fmt(sample.elapsedMs)}</span>
          <span className="cardbox-voice-meter" aria-hidden>
            <span
              className="cardbox-voice-meter-fill"
              style={{ transform: `scaleX(${Math.max(0.04, sample.level)})` }}
            />
          </span>
          <span className="cardbox-voice-target">
            {target === 'caret' ? '插在游標處' : '轉成新卡片'}
          </span>
          <button
            type="button"
            className="cardbox-voice-btn is-primary"
            onClick={() => void useVoiceStore.getState().stopAndTranscribe()}
          >
            停止並轉文字
          </button>
          <button
            type="button"
            className="cardbox-voice-btn"
            onClick={() => useVoiceStore.getState().cancel()}
          >
            丟掉
          </button>
        </>
      ) : null}
      {working ? (
        <>
          <span className="cardbox-voice-spinner" aria-hidden />
          <span className="cardbox-voice-time">
            {phase === 'transcribing' ? '轉文字中…' : '整理中…'}
          </span>
          <button
            type="button"
            className="cardbox-voice-btn"
            onClick={() => useVoiceStore.getState().cancel()}
          >
            取消
          </button>
        </>
      ) : null}
    </div>
  )
}
