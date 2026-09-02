import { memo } from 'react'
import type { RenderLeafProps } from 'slate-react'
import { HIGHLIGHT_BG, HIGHLIGHT_MARK_STYLE } from '../markdown'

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
      <mark style={{ ...HIGHLIGHT_MARK_STYLE, background: HIGHLIGHT_BG[color] }}>
        {rendered}
      </mark>
    )
  }
  if (leaf.bold) rendered = <strong>{rendered}</strong>
  // F4 搜尋高亮:套在最外層,active 範圍用更亮的顏色
  // data-search-active 讓 EditorFindBar 能 scrollIntoView 到當前 active
  if (leaf.searchHit) {
    const cls = leaf.searchActive
      ? 'cardbox-search-hit is-active'
      : 'cardbox-search-hit'
    rendered = <span className={cls} data-search-active={leaf.searchActive ? 'true' : undefined}>{rendered}</span>
  }
  return <span {...attributes}>{rendered}</span>
}

const LeafMemo = memo(LeafInner)

// 大寫命名讓 react-refresh 認得這是元件(檔案只 export 元件才有 fast refresh);
// Slate 的 renderLeaf prop 拿它當一般函式呼叫也沒問題
export function RenderLeaf(props: RenderLeafProps) {
  return <LeafMemo {...props} />
}
