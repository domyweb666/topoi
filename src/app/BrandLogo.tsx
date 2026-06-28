// Topoi 品牌 logo 元件(2026-06-28)
// 原始設計檔在 src/assets/brand/*.svg,這裡 inline 成 React 以便用 currentColor
// 跟著主題色走;改 logo 造型時兩邊要同步(目前以這支為 UI 真相)。

type Props = {
  size?: number
  className?: string
}

// 純圖標 — 點線星座 mark(對應 topoi-mark.svg)
export function BrandMark({ size = 24, className }: Props) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <line x1="16" y1="20" x2="44" y2="16" stroke="currentColor" strokeWidth="1" />
      <line x1="44" y1="16" x2="48" y2="44" stroke="currentColor" strokeWidth="1" />
      <line x1="16" y1="20" x2="32" y2="48" stroke="currentColor" strokeWidth="1" />
      <line x1="48" y1="44" x2="32" y2="48" stroke="currentColor" strokeWidth="1" />
      <circle cx="16" cy="20" r="3" fill="currentColor" />
      <circle cx="44" cy="16" r="4.5" fill="currentColor" />
      <circle cx="48" cy="44" r="2.5" fill="currentColor" />
      <circle cx="32" cy="48" r="3.5" fill="currentColor" />
    </svg>
  )
}

// 圖標 + 文字水平 lockup(對應 topoi-lockup.svg)
export function BrandLockup({ size = 48, className }: Props) {
  // viewBox 比例 320:80 = 4:1,以高度推寬度
  return (
    <svg
      viewBox="0 0 320 80"
      width={(size * 320) / 80}
      height={size}
      className={className}
      role="img"
      aria-label="Topoi"
    >
      <g transform="translate(8 8)">
        <line x1="16" y1="20" x2="44" y2="16" stroke="currentColor" strokeWidth="1.2" />
        <line x1="44" y1="16" x2="48" y2="44" stroke="currentColor" strokeWidth="1.2" />
        <line x1="16" y1="20" x2="32" y2="48" stroke="currentColor" strokeWidth="1.2" />
        <line x1="48" y1="44" x2="32" y2="48" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="16" cy="20" r="3" fill="currentColor" />
        <circle cx="44" cy="16" r="4.5" fill="currentColor" />
        <circle cx="48" cy="44" r="2.5" fill="currentColor" />
        <circle cx="32" cy="48" r="3.5" fill="currentColor" />
      </g>
      <text
        x="92"
        y="52"
        fontFamily="'Times New Roman', Georgia, serif"
        fontSize="42"
        fontWeight="400"
        fill="currentColor"
        letterSpacing="-0.4"
      >
        Topoi
      </text>
    </svg>
  )
}
