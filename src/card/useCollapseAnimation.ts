import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { reducedMotion } from '../canvas/cameraAnimation'

// 摺疊 / 展開的高度動畫(2026-11-01,docs/feel-audit-2026-10-31.md F3)。
// 只在 collapsed 切換那一下用 Web Animations 從舊高度跑到新高度,不常駐 CSS transition ——
// 編輯中 auto-fit 每打一行就改高度,常駐會讓打字跟著晃;WAAPI 在動畫期間蓋過 inline height,
// 跑完自動回到 React 寫的值。從 CardView 抽出來是為了守 400 行上限
const DURATION_MS = 200
const EASING = 'cubic-bezier(0.32, 0.72, 0, 1)' // 同 --ap-spring

export function useCollapseAnimation(
  rootRef: RefObject<HTMLDivElement | null>,
  collapsed: boolean,
  renderHeight: number,
): void {
  const prevCollapsedRef = useRef(collapsed)
  const prevHeightRef = useRef(renderHeight)
  useEffect(() => {
    const el = rootRef.current
    const prevH = prevHeightRef.current
    prevHeightRef.current = renderHeight
    if (prevCollapsedRef.current === collapsed) return
    prevCollapsedRef.current = collapsed
    if (!el || prevH === renderHeight || reducedMotion()) return
    // 展開時內容先整個 mount 進來、高度再長上去,動畫期間要裁掉溢出的部分
    el.style.overflow = 'hidden'
    const anim = el.animate([{ height: `${prevH}px` }, { height: `${renderHeight}px` }], {
      duration: DURATION_MS,
      easing: EASING,
    })
    const done = () => {
      el.style.overflow = ''
    }
    anim.onfinish = done
    return () => {
      anim.cancel()
      done()
    }
  }, [rootRef, collapsed, renderHeight])
}
