import { useEffect, useRef } from 'react'
import { poseAt, STILL_T, type MascotAction } from './poses'
import { renderMascot, VIEW_FULL, VIEW_HEAD } from './render'

// 藕記的吉祥物:戴蓮蓬頭套的火柴人。
//
// 只放在「偶爾出現、出現時沒有別的事在做」的地方(操作提示、空狀態、AI 回覆中、時光機提示卡),
// 不放在白板上、也不常駐:藕記是每天開好幾小時的工具,一直在動的角色很快就嫌煩。
// 元件掛著的時候才跑 rAF,卸載就停;「減少動態效果」開著時只畫一格不動的。
//
// 每幀把整個人重畫成 SVG 字串塞進 <g>,不走 React:一格大約四十個節點,
// 用 state 驅動會讓掛它的父元件每幀跟著跑一次協調。

type Props = {
  action: MascotAction
  // full:整個人;head:只取頭(36px 上下的小頭像,整個人縮到那麼小只剩一條線)
  crop?: 'full' | 'head'
  // 畫出來的高度(px)。full 的寬度照比例,head 是正方形
  size: number
  className?: string
}

export function Mascot({ action, crop = 'full', size, className }: Props) {
  const bodyRef = useRef<SVGGElement>(null)
  const view = crop === 'head' ? VIEW_HEAD : VIEW_FULL
  const withShadow = crop === 'full'

  useEffect(() => {
    const g = bodyRef.current
    if (!g) return
    // renderMascot 的輸出只由程式裡的數字與固定字串組成,沒有任何外部輸入
    const draw = (t: number) => {
      g.innerHTML = renderMascot(poseAt(action, t), withShadow)
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      draw(STILL_T)
      return
    }
    let raf = 0
    let clock = 0
    let last: number | null = null
    const frame = (ts: number) => {
      // dt 上限 50ms:分頁切回來時不要一口氣快轉
      if (last !== null) clock += Math.min(0.05, (ts - last) / 1000)
      last = ts
      draw(clock)
      raf = requestAnimationFrame(frame)
    }
    draw(0)
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [action, withShadow])

  return (
    <svg
      className={'cardbox-mascot' + (className ? ' ' + className : '')}
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      width={Math.round((size * view.w) / view.h)}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <g ref={bodyRef} />
    </svg>
  )
}
