import { useMemo } from 'react'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'

// 紫色 chip:展示目標卡 md 第一行(去 `^#+\s*`),點擊跳轉並進入編輯
// 在 Slate 內這個元件被 CardRefVoid 包,在 MarkdownView 預覽是直接 render
// 兩處共用避免樣式分歧

const MAX_LEN = 20

export function previewLabel(md: string | undefined): string {
  if (!md) return '未知卡片'
  const firstLine = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  // 去掉 markdown heading 前綴 #/##/### + 空白
  const stripped = firstLine.replace(/^#+\s*/, '')
  if (stripped.length === 0) return '空白卡片'
  if (stripped.length > MAX_LEN) return stripped.slice(0, MAX_LEN) + '…'
  return stripped
}

export function CardRefChip({ targetId }: { targetId: string }) {
  // 訂閱目標卡的 md(它變了 chip label 自動更新)
  const md = useCardStore((s) => s.cards.get(targetId)?.md)
  const placement = useCardStore((s) => s.placements.get(targetId))
  const label = useMemo(() => previewLabel(md), [md])

  const onClick = (e: React.MouseEvent<HTMLSpanElement>) => {
    // stopPropagation 避免冒泡進 Slate 的 selection 變更或外層 pointer handler
    e.stopPropagation()
    e.preventDefault()
    if (!useCardStore.getState().cards.has(targetId)) return
    // H8:全螢幕編輯中點 chip → 切換全螢幕目標卡,不能走 inline setEditing。
    // 走 setEditing 會讓 overlay 底下多 mount 一個 Slate 編輯器(違反全域單一
    // 編輯器鐵則),焦點還被看不見的那個搶走。FullscreenCard 的 effect 會把
    // editing 同步成 targetId,舊編輯器 unmount flush 照走。
    if (useUiStore.getState().fullscreenCardId !== null) {
      useUiStore.getState().setFullscreenCardId(targetId)
      return
    }
    if (!placement) return
    const cx = placement.x + placement.width / 2
    const cy = placement.y + placement.height / 2
    useCameraStore.getState().panToWorld(cx, cy)
    useEditingStore.getState().setEditing(targetId)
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
