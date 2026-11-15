import { useEffect, useRef } from 'react'
import { Mascot } from '../mascot/Mascot'
import { findHint } from './coachHints'
import { coachTargetSelector, useCoachStore } from './coachStore'
import { holeBox, outsideViewport, placeCard, scrimPath } from './coachGeometry'

// 聚光燈提示的畫面:淡黑幕挖一個洞、洞外一圈強調色、旁邊一張說明卡。
//
// 跟手機版的 coach marks 不一樣的地方:這裡不攔任何輸入。黑幕與光圈都是
// pointer-events: none,被照亮的按鈕照常可按(使用者直接去按它是最好的結果);
// 按 Esc、點說明卡以外的地方、滾輪,提示就關掉。
//
// 位置每幀量一次、直接寫進 DOM,不走 React state:目標可能是白板上的卡片,
// 平移縮放時要跟著走,每幀 setState 會讓整個元件重渲染。
// 沒有提示時回傳 null,rAF 不跑,DOM 上沒有節點。

const DEFAULT_PADDING = 6
const DEFAULT_RADIUS = 10

// 目標中心被別的東西蓋住(面板滑出來、選單打開)就當作目標不見了
function covered(el: Element, cx: number, cy: number, card: Element | null): boolean {
  const top = document.elementFromPoint(cx, cy)
  if (!top) return false
  if (card?.contains(top)) return false
  return !(el.contains(top) || top.contains(el))
}

const LEAVE_MS = 160 // 跟 coach.css 的 --dur-base 同長

// 淡出:提示關掉的那一刻元件就卸載了,所以留一份不能互動的分身在原地淡掉。
// 用分身而不是「離場中」的 state,是為了讓 store 維持「active 是 null 就是沒有提示」這一個意思
function leaveGhost(root: HTMLElement | null): void {
  // 還沒量到位置(從沒顯示過)就不用淡出;StrictMode 開發模式的假卸載也走這裡
  if (!root || root.dataset.placed !== 'true') return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const ghost = root.cloneNode(true) as HTMLElement
  ghost.classList.add('is-leaving')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.querySelector('[role="status"]')?.removeAttribute('role')
  document.body.appendChild(ghost)
  window.setTimeout(() => ghost.remove(), LEAVE_MS)
}

export function CoachOverlay() {
  const active = useCoachStore((s) => s.active)
  const scope = useCoachStore((s) => s.scope)
  const hint = findHint(active)

  const rootRef = useRef<HTMLDivElement>(null)
  const scrimRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!hint) return
    const coach = () => useCoachStore.getState()
    const selector = coachTargetSelector(hint.selector, scope)
    const padding = hint.holePadding ?? DEFAULT_PADDING
    const radius = hint.holeRadius ?? DEFAULT_RADIUS

    let target: Element | null = null
    let raf = 0
    let lastKey = ''

    const tick = () => {
      const root = rootRef.current
      const scrim = scrimRef.current
      const ring = ringRef.current
      const card = cardRef.current
      if (!root || !scrim || !ring || !card) return
      if (!target || !target.isConnected) target = document.querySelector(selector)
      const vw = window.innerWidth
      const vh = window.innerHeight
      const r = target?.getBoundingClientRect()
      const box = r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null
      if (!target || !box || outsideViewport(box, vw, vh) || covered(target, box.x + box.w / 2, box.y + box.h / 2, card)) {
        // 目標被捲走、被蓋住或卸載:提示跟著收掉,算看過
        coach().dismiss()
        return
      }
      const hole = holeBox(box, padding)
      const cardW = card.offsetWidth
      const cardH = card.offsetHeight
      const key = `${hole.x},${hole.y},${hole.w},${hole.h},${vw},${vh},${cardW},${cardH}`
      if (key !== lastKey) {
        lastKey = key
        scrim.style.clipPath = `path(evenodd, "${scrimPath(vw, vh, hole, radius)}")`
        ring.style.transform = `translate(${hole.x}px, ${hole.y}px)`
        ring.style.width = `${hole.w}px`
        ring.style.height = `${hole.h}px`
        ring.style.borderRadius = `${Math.min(radius, hole.w / 2, hole.h / 2)}px`
        const pos = placeCard(hole, cardW, cardH, vw, vh)
        card.style.transform = `translate(${pos.x}px, ${pos.y}px)`
        // 第一次量到位置才淡入,免得先在左上角閃一下
        root.dataset.placed = 'true'
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    // capture 階段攔 Esc:這一下只關提示,不連帶退出編輯或關面板。組字中不處理
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      e.stopPropagation()
      coach().dismiss()
    }
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && cardRef.current?.contains(e.target)) return
      coach().dismiss()
    }
    const onWheel = (e: WheelEvent) => {
      if (e.target instanceof Node && cardRef.current?.contains(e.target)) return
      coach().dismiss()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('wheel', onWheel, { capture: true, passive: true })

    const rootEl = rootRef.current
    return () => {
      leaveGhost(rootEl)
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('wheel', onWheel, true)
    }
  }, [hint, scope])

  if (!hint) return null

  return (
    <div key={hint.id} ref={rootRef} className="cardbox-coach" data-placed="false">
      <div ref={scrimRef} className="cardbox-coach-scrim" aria-hidden />
      <div ref={ringRef} className="cardbox-coach-ring" aria-hidden />
      {/* role=status:出現時報讀一次標題與內文;不設成 modal、不搶焦點 */}
      <div ref={cardRef} className="cardbox-coach-card" role="status">
        <div className="cardbox-coach-head">
          <span className="cardbox-mascot-avatar" aria-hidden>
            <Mascot action="wave" crop="head" size={36} />
          </span>
          <strong>{hint.title}</strong>
        </div>
        <p>{hint.body}</p>
        <div className="cardbox-coach-actions">
          <button
            type="button"
            className="cardbox-coach-mute"
            title="之後所有操作提示都不再出現;設定的「新手上路」可以重新打開"
            onClick={() => useCoachStore.getState().muteAll()}
          >
            不再提示
          </button>
          <button type="button" className="ui-btn is-primary is-sm" onClick={() => useCoachStore.getState().dismiss()}>
            知道了
          </button>
        </div>
      </div>
    </div>
  )
}
