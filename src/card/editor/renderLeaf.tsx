import type { RenderLeafProps } from 'slate-react'

// Leaf 渲染:把 mark 加上樣式(順序對應 serializer 內到外)
export function renderLeaf({ attributes, children, leaf }: RenderLeafProps) {
  let rendered = children
  if (leaf.code) rendered = <code>{rendered}</code>
  if (leaf.italic) rendered = <em>{rendered}</em>
  if (leaf.strikethrough) rendered = <s>{rendered}</s>
  if (leaf.underline) rendered = <u>{rendered}</u>
  if (leaf.highlight)
    rendered = (
      <mark style={{ background: '#fff59d', padding: '0 2px', borderRadius: 2 }}>
        {rendered}
      </mark>
    )
  if (leaf.bold) rendered = <strong>{rendered}</strong>
  return <span {...attributes}>{rendered}</span>
}
