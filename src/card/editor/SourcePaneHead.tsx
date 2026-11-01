import { useRef } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { usePaneDrag } from './usePaneDrag'
import { resizeCardForSourceToggle } from './sourceToggleHeight'

// 原文區面板的標題列,展開時整條就是拖桿(多米 2026-10-31 第六輪,設計稿方案 A):
//  - 按著上下拖:調整筆記格與原文格的比例。滑過時上緣線變藕荷、正中央浮出藥丸握把
//  - 點一下(沒拖動):收合 / 展開
//  - 收合時只剩「點一下展開」
//
// 之前握把是上緣一條 12px 的灰帶、帶子中間一小條,多米說它跟標題列看起來像兩個
// 斷掉的東西,而且只有中間 46px 抓得到。現在整條 40px 高的列都抓得到。
// 「點」跟「拖」擠在同一塊的老問題(第三輪收合按了沒反應)靠位移門檻來分(usePaneDrag):
// 拖過了就把放開後緊跟著的那個 click 吞掉;沒拖就讓 click 照常走收合。
//
// contentEditable={false}:整列是 chrome 不是內容,使用者改不掉也刪不掉,
// 結構永遠認得出來(2026-09-04 原文區升格時定的)。

export function SourcePaneHead({
  collapsed,
  onToggle,
}: {
  collapsed: boolean
  onToggle: () => void
}) {
  const swallowClick = useRef(false)
  // 拖過了,接著來的那個 click 不算點一下(收合交給 onClick;不能在放開時直接收合,
  // 不然收合後重新 render 出來的 onClick 會把緊跟著的 click 事件再翻回去)
  const { resizing, handlers } = usePaneDrag(!collapsed, (moved) => {
    swallowClick.current = moved
  })

  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (swallowClick.current) {
      swallowClick.current = false
      return
    }
    // 先照目前(開合前)的高度算卡片要長 / 縮多少,再切換
    resizeCardForSourceToggle(e.currentTarget, !collapsed)
    onToggle()
  }

  return (
    <div
      contentEditable={false}
      className={'cardbox-source-head' + (resizing ? ' is-resizing' : '')}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      {...handlers}
      title={collapsed ? '展開原文' : '點一下收合;上下拖調整筆記與原文的比例'}
    >
      <span className="cardbox-source-chevron">{collapsed ? '▶' : '▼'}</span>
      <span className="cardbox-source-title">原文</span>
      {!collapsed && <span className="cardbox-source-grip" aria-hidden />}
    </div>
  )
}
