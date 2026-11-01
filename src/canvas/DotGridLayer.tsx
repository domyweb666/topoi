import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useThemeStore } from '../app/themeStore'
import { pal } from './canvasPalette'

// 白板點陣底(2026-10-30 設計稿)。2026-10-31 從容器的 CSS background 搬到這個獨立圖層。
// 為什麼搬:原本平移是每幀改容器的 background-position、縮放改 background-size,瀏覽器
// 每幀把整個視口的漸層底重新 paint;zoom 0.5 時一格只剩 11px、一屏 1.7 萬格,量到平移
// p90 從 5.6ms 跳到 15.9ms(docs/perf-audit-2026-10-31.md)。
//
// 這裡的做法:點陣畫在一個 will-change 圖層上,平移與縮放都只改 transform(合成器搬圖、
// 不重 paint)。間距以「上次靜止時的 zoom」(baseZoom)算,縮放進行中用 scale() 把整層
// 一起縮放,停下來 200ms 才用新 zoom 重畫一次 —— 跟 InfiniteCanvas 世界層的 willChange
// 做法同一套。縮放中點會跟著略大略小,停下來就回到 1px,肉眼看不出來。
// 試過畫在 2D canvas 用 pattern 鋪:平移順,但縮放時多出 40ms 級的尖峰,放棄。
//
// 視覺規則跟原本一樣:間距 22 世界單位、點半徑 1 螢幕 px、zoom 0.4 以下淡出。
// 掛在 .cardbox-world 之前(DOM 順序),section 填色、連線、卡片都壓在點陣上。
const DOT_STEP = 22
const DOT_FADE_FROM = 0.4
const DOT_FADE_TO = 0.65
const SETTLE_MS = 200
// 縮放中 zoom 跟 baseZoom 差超過這個比例就立刻重訂基準(重畫一次):圖層尺寸是固定的,
// 只蓋得住 scale ≥ REBASE_MIN 的範圍;一路縮小不停手也只是每縮 25% 重畫一次,不是每幀
const REBASE_MIN = 0.75
const REBASE_MAX = 1.25

interface Props {
  size: { w: number; h: number }
}

export function DotGridLayer({ size }: Props) {
  // 三個原始值分開訂閱,不整包訂閱相機
  const camX = useCameraStore((s) => s.x)
  const camY = useCameraStore((s) => s.y)
  const zoom = useCameraStore((s) => s.zoom)
  // 訂主題只為了切深淺色時重 render 換點色(點色從 pal() 取)
  useThemeStore((s) => `${s.resolved}${s.forced ? `-forced-${s.forcedKey}` : ''}`)

  // 靜止 200ms 才讓 baseZoom 追上 zoom:縮放中不重畫點陣,只 scale 圖層
  const [baseZoom, setBaseZoom] = useState(zoom)
  const drift = zoom / baseZoom
  if (drift < REBASE_MIN || drift > REBASE_MAX) {
    // render 期間調整 state(官方 adjust-state pattern):超出圖層蓋得住的範圍就馬上重訂基準
    setBaseZoom(zoom)
  }
  useEffect(() => {
    if (baseZoom === zoom) return
    const t = window.setTimeout(() => setBaseZoom(zoom), SETTLE_MS)
    return () => window.clearTimeout(t)
  }, [zoom, baseZoom])

  const a = Math.min(1, Math.max(0, (baseZoom - DOT_FADE_FROM) / (DOT_FADE_TO - DOT_FADE_FROM)))
  if (a === 0 || size.w === 0) return null
  const baseStep = DOT_STEP * baseZoom
  const s = zoom / baseZoom
  // 畫面上實際一格的大小;世界原點在螢幕上的位置 mod 一格 = 圖層要平移的量(負數也落在 [0, step))
  const step = baseStep * s
  const ox = ((camX % step) + step) % step
  const oy = ((camY % step) + step) % step
  const style: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    // 尺寸固定不隨 s 變(變了每幀都要重 layout + 重畫):按 scale 最小到 REBASE_MIN 預留,
    // 再多鋪一格給 translate 用
    width: size.w / REBASE_MIN + baseStep * 2,
    height: size.h / REBASE_MIN + baseStep * 2,
    backgroundImage: `radial-gradient(rgba(${pal().dotRgb}, ${a}) 1px, transparent 1.2px)`,
    backgroundSize: `${baseStep}px ${baseStep}px`,
    transformOrigin: '0 0',
    transform: `translate(${ox - step}px, ${oy - step}px) scale(${s})`,
    willChange: 'transform',
    pointerEvents: 'none',
  }
  return <div aria-hidden className="cardbox-dot-grid" style={style} />
}
