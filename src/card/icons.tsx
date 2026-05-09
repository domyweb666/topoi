// 共用線條 SVG 圖示。stroke 走 currentColor,父層 color 改顏色就跟著變
// 為什麼自己寫不引 lucide-react:十幾個 icon 要 60kB+,我們只用 6 個
import type { SVGProps } from 'react'

const baseProps: SVGProps<SVGSVGElement> = {
  width: 14,
  height: 14,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

// ⌄ 收合
export function IconChevronDown(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...baseProps} {...props}>
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

// › 展開
export function IconChevronRight(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...baseProps} {...props}>
      <polyline points="9 6 15 12 9 18" />
    </svg>
  )
}

// 開啟 / 聚焦(右上斜箭頭從框框出去)
export function IconOpen(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  )
}

// ⋯ 更多
export function IconMore(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}

// AI 對話氣泡 + 火花
export function IconAi(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M21 12a8 8 0 0 1-12.5 6.6L3 20l1.4-5.5A8 8 0 1 1 21 12z" />
      <path d="M12 9v6M9 12h6" />
    </svg>
  )
}

// 拉連線 — 曲線從卡邊出去到目標
export function IconConnection(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5 7c4 0 6 5 10 5h4" />
      <polyline points="16 9 19 12 16 15" />
    </svg>
  )
}
