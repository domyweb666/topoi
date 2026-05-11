import { memo } from 'react'
import type { RenderLeafProps } from 'slate-react'
import { HIGHLIGHT_BG } from '../markdown'

// Leaf 渲染:把 mark 加上樣式(順序對應 serializer 內到外)
// memo 比 Slate 內部的 LeafComponent.memo 再多一層保險:leaf 物件引用沒變就完全跳過 JSX 建構
function LeafInner({ attributes, children, leaf }: RenderLeafProps) {
  let rendered = children
  if (leaf.code) rendered = <code>{rendered}</code>
  if (leaf.italic) rendered = <em>{rendered}</em>
  if (leaf.strikethrough) rendered = <s>{rendered}</s>
  if (leaf.underline) rendered = <u>{rendered}</u>
  if (leaf.highlight) {
    const color = leaf.highlightColor ?? 'green'
    rendered = (
      <mark style={{ background: HIGHLIGHT_BG[color], padding: '0 2px', borderRadius: 2 }}>
        {rendered}
      </mark>
    )
  }
  if (leaf.bold) rendered = <strong>{rendered}</strong>
  return <span {...attributes}>{rendered}</span>
}

const LeafMemo = memo(LeafInner)

export function renderLeaf(props: RenderLeafProps) {
  return <LeafMemo {...props} />
}
