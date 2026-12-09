import { useEffect, useMemo, useRef, useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import { connectCards } from '../link/connectCards'
import { useSemanticStatus } from '../search/semantic'
import { flyToEncounter, openTimeMachine, skipEncounter, useTimeMachine } from './timeMachine'
import { encounterDetails, unlinkedNeighbor } from './timeMachineEncounter'
import './timeMachineSheet.css'

// 時光機偶遇卡(2026-12-09 方向 A 第 6 期,設計稿 TimeMachine.dc.html)。
// 以前按下時光機鏡頭就飛走、浮 6 秒吉祥物提示;改成先停在這張卡上:看得到內容、在哪、誰連到它,
// 再決定飛過去(Enter)、換一張(Space)或標成別再翻到。卡上不放吉祥物(多米 2026-12-09)。

const MAX_TAGS = 3

export function TimeMachineSheet() {
  const encounter = useTimeMachine((s) => s.encounter)
  if (!encounter) return null
  // key 換了整張重掛:換一張時焦點、「連好了」的狀態都要歸零
  return <EncounterSheet key={encounter.nonce} cardId={encounter.cardId} />
}

function EncounterSheet({ cardId }: { cardId: string }) {
  const card = useCardStore((s) => s.cards.get(cardId))
  const embeddedCount = useSemanticStatus((s) => s.embeddedCount)
  const links = useLinkStore((s) => s.links)
  const close = useTimeMachine((s) => s.close)
  const sheetRef = useRef<HTMLElement>(null)
  // 按了「連起來」之後留著那一句,不讓列表立刻換成下一個建議(看起來像按了沒反應)
  const [connected, setConnected] = useState<string | null>(null)

  const details = useMemo(() => (card ? encounterDetails(card) : null), [card])
  // 語意索引還沒好(embeddedCount 0)整列不出現;連線變了要重算「還沒連起來」
  const suggestion = useMemo(
    () => (embeddedCount > 0 ? unlinkedNeighbor(cardId, links) : null),
    [cardId, embeddedCount, links],
  )

  useEffect(() => {
    sheetRef.current?.focus()
    // 掛在 window 的捕獲階段:Space 在白板上是按住平移、Esc 會清選取,偶遇卡開著時都先攔下來。
    // 焦點在卡上自己的按鈕時,Enter / Space 留給按鈕本身(鍵盤使用者 Tab 過去按「連起來」)
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target
      const onOwnButton = t instanceof HTMLButtonElement && sheetRef.current?.contains(t) === true
      if (e.key === 'Escape') close()
      else if (e.key === 'Enter' && !onOwnButton) flyToEncounter()
      else if (e.key === ' ' && !onOwnButton) openTimeMachine()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [close])

  if (!card || !details) return null
  const place = [
    details.sectionLabel !== null ? `在「${details.sectionLabel}」群組` : null,
    details.inbound > 0 ? `被 ${details.inbound} 張卡連到` : '還沒有卡連到它',
  ]
    .filter(Boolean)
    .join(' · ')
  const tags = details.tags.slice(0, MAX_TAGS)
  const stamp = details.luhmannId?.trim() ?? ''

  return (
    <>
      <div className="cardbox-tm-scrim" onClick={close} aria-hidden />
      <section
        ref={sheetRef}
        className="cardbox-tm-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="時光機翻到一張舊卡"
        tabIndex={-1}
      >
        <header className="cardbox-tm-head">
          <div className="cardbox-tm-head-text">
            <div className="cardbox-tm-heading">時光機翻到一張舊卡</div>
            <div className="cardbox-tm-sub">隨機挑一張很久沒動過的卡</div>
          </div>
          {/* updatedAt 是最後編輯時間,不是最後打開:寫「沒動過」才是實話 */}
          <span className="cardbox-tm-age">{details.days >= 1 ? `${details.days} 天沒動過` : '最近才動過'}</span>
        </header>

        <div className="cardbox-tm-body">
          <div className="cardbox-tm-title-row">
            <h2 className="cardbox-tm-title">{details.title}</h2>
            {stamp && <span className="cardbox-tm-stamp">{stamp}</span>}
          </div>
          <div className="cardbox-tm-rule" />
          <p className={details.excerpt ? 'cardbox-tm-excerpt' : 'cardbox-tm-excerpt is-empty'}>
            {details.excerpt || '這張卡只寫了標題。'}
          </p>
          <div className="cardbox-tm-meta">
            {tags.map((t) => (
              <span key={t} className="cardbox-tm-tag">
                #{t}
              </span>
            ))}
            <span className="cardbox-tm-place">{place}</span>
          </div>
        </div>

        {connected !== null ? (
          <div className="cardbox-tm-suggest">
            <div className="cardbox-tm-suggest-text">已經連到「{connected}」了。</div>
          </div>
        ) : (
          suggestion && (
            <div className="cardbox-tm-suggest">
              <div className="cardbox-tm-suggest-text">
                它跟「{suggestion.title}」意思接近,兩張還沒連起來。
              </div>
              <button
                type="button"
                className="cardbox-tm-btn is-plain"
                onClick={() => {
                  connectCards(cardId, suggestion.id)
                  setConnected(suggestion.title)
                }}
              >
                連起來
              </button>
            </div>
          )
        )}

        <footer className="cardbox-tm-actions">
          <button type="button" className="cardbox-tm-btn is-primary" onClick={flyToEncounter}>
            飛過去看<kbd>Enter</kbd>
          </button>
          <button type="button" className="cardbox-tm-btn is-plain" onClick={openTimeMachine}>
            換一張<kbd>Space</kbd>
          </button>
          <button type="button" className="cardbox-tm-btn is-quiet" onClick={skipEncounter}>
            這張先別再翻到
          </button>
        </footer>
      </section>
    </>
  )
}
