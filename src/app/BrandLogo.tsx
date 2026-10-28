// 藕記品牌 logo 元件(2026-10-29 由 Topoi 點線星座改為蓮藕橫切面)
// 原始設計檔在 src/assets/brand/ouji-*.svg,這裡 inline 成 React 以便用 currentColor
// 跟著主題色走;改 logo 造型時兩邊要同步(目前以這支為 UI 真相)。
//
// 為什麼是蓮藕:藕斷絲連 —— 卡片拆得很碎,彼此仍連在一起,正是卡片盒的精神;
// 橫切面的一圈孔洞也延續了舊 logo「節點網絡」的意思。

type Props = {
  size?: number
  className?: string
}

// 孔洞用 evenodd 挖空,不用 <mask>:mask 需要全域唯一 id,同頁多個 logo 會互搶
const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`

// viewBox 0 0 32 32:藕身是略扁的橢圓,中心一孔、外圈六孔(大小交錯才像真的藕)
const LOTUS_PATH = [
  'M2 16a14 13 0 1 0 28 0a14 13 0 1 0 -28 0',
  circle(16, 16, 3.2),
  circle(16, 8.2, 2.4),
  circle(22.8, 11.8, 2.6),
  circle(22.6, 20.2, 2.4),
  circle(16, 23.8, 2.6),
  circle(9.4, 20.2, 2.4),
  circle(9.2, 11.8, 2.6),
].join('')

// 純圖標 — 蓮藕橫切面(對應 ouji-mark.svg)
export function BrandMark({ size = 24, className }: Props) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d={LOTUS_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  )
}

// 圖標 + 文字水平 lockup(對應 ouji-lockup.svg)
export function BrandLockup({ size = 48, className }: Props) {
  // viewBox 比例 200:80 = 5:2,以高度推寬度
  return (
    <svg
      viewBox="0 0 200 80"
      width={(size * 200) / 80}
      height={size}
      className={className}
      role="img"
      aria-label="藕記"
    >
      <g transform="translate(8 12) scale(1.75)">
        <path d={LOTUS_PATH} fill="currentColor" fillRule="evenodd" />
      </g>
      <text
        x="80"
        y="54"
        fontFamily="-apple-system, 'PingFang TC', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
        fontSize="36"
        fontWeight="600"
        fill="currentColor"
        letterSpacing="3"
      >
        藕記
      </text>
    </svg>
  )
}
