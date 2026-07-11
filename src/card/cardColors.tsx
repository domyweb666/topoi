// 卡片配色的唯一來源:右鍵選單 / 卡片工具列 / 多選工具列三處共用。
// 「無色」放第一個讓使用者退回預設;色票跟 SECTION_COLORS 同套
export const CARD_COLORS = [
  null, // 無色
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // yellow
  '#22c55e', // green
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#0f0f17', // black
] as const

export type CardColor = (typeof CARD_COLORS)[number]

// 卡片淡染底色:accent 22% + 白 78%。
// DOM(CardView)用 CSS `color-mix(in srgb, accent 22%, white)`;canvas 2D 的 fillStyle
// 不吃 color-mix,這裡手算同一組 sRGB 通道混色(color-mix in srgb 就是通道線性混,肉眼一致),
// 讓遠景 canvas 層跟近景 DOM 層上色一致(拉遠也看得到卡片顏色)。
export function cardBgFill(accent: string | null | undefined): string {
  if (!accent) return '#ffffff'
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(accent.trim())
  if (!m) return '#ffffff'
  const mix = (hex: string) => Math.round(parseInt(hex, 16) * 0.22 + 255 * 0.78)
  return `rgb(${mix(m[1])}, ${mix(m[2])}, ${mix(m[3])})`
}

// 一排 8 顆色點。容器樣式由 className 決定(各處 popover 排版不同)
export function ColorSwatchRow({
  current,
  onPick,
  className,
}: {
  current?: string | null
  onPick: (c: string | null) => void
  className?: string
}) {
  return (
    <div className={className}>
      {CARD_COLORS.map((c, i) => (
        <button
          key={i}
          type="button"
          className={`cardbox-color-swatch${current === c ? ' is-active' : ''}`}
          style={{
            background: c ?? 'transparent',
            border: c ? '1px solid rgba(0,0,0,0.05)' : '1px dashed #c8c8d0',
          }}
          onClick={() => onPick(c)}
          title={c ?? '無色'}
        >
          {c === null && <span style={{ fontSize: 11, color: '#9b9bab' }}>×</span>}
        </button>
      ))}
    </div>
  )
}
