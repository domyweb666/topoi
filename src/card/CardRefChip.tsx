import { useMemo } from 'react'
import { useCardStore } from '../store/cardStore'
import { previewLabel } from './previewLabel'
import { jumpToCard } from './jumpToCard'

// 紫色 chip:展示目標卡 md 第一行(去 `^#+\s*`),點擊跳轉並進入編輯
// 在 Slate 內這個元件被 CardRefVoid 包,在 MarkdownView 預覽是直接 render
// 兩處共用避免樣式分歧

export function CardRefChip({ targetId }: { targetId: string }) {
  // 訂閱目標卡的 md(它變了 chip label 自動更新)
  const md = useCardStore((s) => s.cards.get(targetId)?.md)
  const label = useMemo(() => previewLabel(md), [md])

  const onClick = (e: React.MouseEvent<HTMLSpanElement>) => {
    // stopPropagation 避免冒泡進 Slate 的 selection 變更或外層 pointer handler
    e.stopPropagation()
    e.preventDefault()
    // 跳卡的規則(全螢幕 / 白板兩條路)在 jumpToCard,問題集的「已回答」列也走同一支
    jumpToCard(targetId)
  }

  const missing = !md
  return (
    <span
      className={`cardbox-card-ref${missing ? ' is-missing' : ''}`}
      onClick={onClick}
      title={md ? label : `找不到卡片 ${targetId}`}
    >
      {label}
    </span>
  )
}
