import type { Pose } from './poses'

// 把一個姿勢畫成 SVG 字串。純計算,不碰 DOM。
// 回傳的字串只由這個檔案裡的數字與固定字串組成(沒有任何使用者輸入),
// Mascot.tsx 才能每幀直接塞進 <g>。
//
// 顏色不寫在這裡:每個圖形只掛 class(mk-*),顏色在 mascot.css 由設計代號決定,
// 深色主題、對比主題、使用者換強調色都跟著走。

// 骨架尺寸(viewBox 單位)。髖在 (160, 260),地面在 y = 380
const RIG = { hipX: 160, hipY: 260, ground: 380, thigh: 62, shin: 62, torso: 78, shoulderDrop: 12, shoulderHalf: 6, upper: 44, fore: 44 }

// 整個人(含思考泡泡)與只有頭的取景框,給 Mascot.tsx 的 viewBox 用
export const VIEW_FULL = { x: 40, y: 24, w: 240, h: 372 }
export const VIEW_HEAD = { x: 92, y: 52, w: 136, h: 136 }

type Pt = [number, number]

const f = (n: number) => Math.round(n * 10) / 10
const dirv = (deg: number): Pt => {
  const r = (deg * Math.PI) / 180
  return [Math.sin(r), Math.cos(r)]
}
const add = (p: Pt, v: Pt, len: number): Pt => [p[0] + v[0] * len, p[1] + v[1] * len]
const seg = (a: Pt, b: Pt, w: number) =>
  `<line class="mk-ink" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke-width="${w}"/>`

// 蓮蓬上的七顆蓮子(頭的座標系:脖子在原點,往上是負的)
const SEEDS: readonly Pt[] = [[-30, -104], [-10, -108], [12, -108], [32, -104], [-20, -97], [1, -98], [22, -97]]

// 頭套:蓮蓬造型、藕片配色(2026-11-15 多米選定,候選在 docs/brand/mascot-candidates.html)
function hood(): string {
  let s = '<path class="mk-body" d="M-56,-100 C-56,-70 -44,-22 -24,-8 C-10,2 10,2 24,-8 C44,-22 56,-70 56,-100 Z"/>'
  s += '<ellipse class="mk-top" cx="0" cy="-101" rx="56" ry="17"/>'
  for (const [x, y] of SEEDS) {
    s += `<ellipse class="mk-hole" cx="${x}" cy="${y}" rx="7" ry="4.6"/>`
    s += `<ellipse class="mk-seed" cx="${x}" cy="${y - 0.6}" rx="4" ry="2.4"/>`
  }
  return s
}

function face(p: Pose): string {
  const ex = p.lookX
  const ey = p.lookY
  let s = '<circle class="mk-ring" cx="0" cy="-46" r="33"/><circle class="mk-face" cx="0" cy="-46" r="30"/>'
  for (const sx of [-1, 1]) {
    const cx = sx * 11 + ex
    const cy = -48 + ey
    const h = Math.max(1.5, p.eyeH)
    s += `<rect class="mk-f" x="${f(cx - 2.3)}" y="${f(cy - h / 2)}" width="4.6" height="${f(h)}" rx="2.3"/>`
    const bx = sx * 12 + ex * 0.5
    const by = -61 + p.browY + ey * 0.5
    const br = (p.brow * Math.PI) / 180
    const c = 8 * Math.cos(br)
    const sn = 8 * Math.sin(br)
    s += `<line class="mk-fs" x1="${f(bx - sx * c)}" y1="${f(by + sn)}" x2="${f(bx + sx * c)}" y2="${f(by - sn)}" stroke-width="3.4"/>`
  }
  const mx = ex * 0.5
  const my = -30 + ey * 0.5
  if (p.mouth === 'smile') {
    s += `<path class="mk-fs" d="M${f(mx - 6)},${f(my - 1)} Q${f(mx)},${f(my + 5)} ${f(mx + 6)},${f(my - 1)}" stroke-width="3"/>`
  } else if (p.mouth === 'wavy') {
    s += `<path class="mk-fs" d="M${f(mx - 7)},${f(my)} q3.5,-4 7,0 t7,0" stroke-width="3"/>`
  } else if (p.mouth === 'o') {
    s += `<circle class="mk-fs" cx="${f(mx)}" cy="${f(my)}" r="2.6" stroke-width="2.6"/>`
  } else {
    s += `<line class="mk-fs" x1="${f(mx - 5)}" y1="${f(my)}" x2="${f(mx + 5)}" y2="${f(my)}" stroke-width="3"/>`
  }
  return s
}

export function renderMascot(p: Pose, withShadow: boolean): string {
  const R = RIG
  const hip: Pt = [R.hipX, R.hipY]
  const up = dirv(180 - p.lean)
  const neck = add(hip, up, R.torso)
  const sho = add(hip, up, R.torso - R.shoulderDrop)
  sho[1] += p.sh

  let s = ''
  if (withShadow) s += `<ellipse class="mk-shadow" cx="${R.hipX}" cy="${R.ground + 7}" rx="62" ry="8"/>`

  const legs: readonly [number, number, number][] = [[p.lH, p.lK, -1], [p.rH, p.rK, 1]]
  for (const [hipDeg, kneeDeg, side] of legs) {
    const kn = add(hip, dirv(hipDeg), R.thigh)
    const an = add(kn, dirv(hipDeg + kneeDeg), R.shin)
    s += seg(hip, kn, 9) + seg(kn, an, 9) + seg(an, [an[0] + side * 12, an[1] + 1], 9)
  }
  s += seg(hip, [neck[0], neck[1] + p.sh * 0.5], 9)

  // 頭畫在身體之後、手臂之前:手抬到臉旁邊(思考、揮手)時手臂要在臉前面
  s += `<g transform="translate(${f(neck[0])},${f(neck[1] + p.hy + p.sh * 0.5)}) rotate(${f(p.head + p.lean)})">${hood()}${face(p)}</g>`

  const arms: readonly [number, number, number][] = [[p.lS, p.lE, -1], [p.rS, p.rE, 1]]
  for (const [shoulderDeg, elbowDeg, side] of arms) {
    const so: Pt = [sho[0] + side * R.shoulderHalf, sho[1]]
    const el = add(so, dirv(shoulderDeg), R.upper)
    const ha = add(el, dirv(shoulderDeg + elbowDeg), R.fore)
    s += seg(so, el, 8.5) + seg(el, ha, 8.5)
  }

  if (p.bubble) {
    const dots: readonly [number, number, number][] = [[-58, -104, 4], [-70, -120, 5.5], [-86, -140, 7.5]]
    dots.forEach(([dx, dy, r], i) => {
      const o = 0.35 + 0.65 * Math.max(0, Math.sin(p.t * 3 - i * 0.9))
      s += `<circle class="mk-dot" cx="${f(neck[0] + dx)}" cy="${f(neck[1] + dy)}" r="${r}" opacity="${f(o)}"/>`
    })
  }
  return s
}
