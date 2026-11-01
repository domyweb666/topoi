import { CARD_COLORS } from './cardColors'

// 一排 8 顆色點。容器樣式由 className 決定(各處 popover 排版不同)
// 從 cardColors.ts 拆出來:色票/混色是純資料,元件檔只留元件,fast refresh 才不會整頁 reload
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
          {c === null && <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--ap-text-3)' }}>×</span>}
        </button>
      ))}
    </div>
  )
}
