// 鳥瞰的地名與「上次在這裡寫卡」圖釘(2026-12-09 方向 A 第 6 期,設計稿 Birdseye.dc.html)。
// 縮到 20% 以下,卡片只剩色塊、找路層標題也讀不到了,認路靠的是「這一塊是哪個群組、有多少張」:
// 每個群組的名字浮成地名,畫在群組正中央,螢幕上固定大小(18px 粗體)、淡白膠囊底、後面帶張數。
//
// 為什麼畫在 canvas 上、不是每個群組一個 DOM:鳥瞰時整張白板都在視口裡,群組再多也是每幀一次 fillText,
// 不用為了地名掛 DOM(CLAUDE.md §3.1)。字寬走 cardCanvasStyles.measure 的快取,平移時不重量。
// 張數、最後寫卡的位置都只在卡片或群組變了才重算(Map 參照沒變就用上一次的結果),平移不碰。
import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { useSectionStore, type Section } from '../section/sectionStore'
import { FONT_FAMILY, baselineIn, measure } from './cardCanvasStyles'
import { pal } from './canvasPalette'

const NAME_FONT = `700 18px ${FONT_FAMILY}`
const COUNT_FONT = `500 12px ${FONT_FAMILY}`
const PIN_FONT = `600 12px ${FONT_FAMILY}`
const PILL_H = 30
const PAD_X = 14
const GAP = 6
// 兩個地名至少離這麼遠,不然小的那個不畫(地圖上大城市先標、擠不下的小鎮省略)
const COLLIDE_MARGIN = 6
// 「同一天、在附近」算同一次寫卡:附近 = 中心點距離在這個世界座標範圍內(約五六張卡寬)
const NEAR_WORLD = 1600

export type ScreenRect = { x: number; y: number; w: number; h: number }

function overlaps(a: ScreenRect, b: ScreenRect, m: number): boolean {
  return a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m
}

// ── 每個群組幾張卡(跟 sectionGeometry 同一條規則:卡片中心落在框內就算) ──
let countCache: { placements: unknown; sections: unknown; counts: Map<string, number> } | null = null

export function sectionCardCounts(
  sections: ReadonlyMap<string, Section>,
  placements: ReadonlyMap<string, CardPlacement>,
): Map<string, number> {
  if (countCache && countCache.placements === placements && countCache.sections === sections) return countCache.counts
  const list = [...sections.values()]
  const counts = new Map<string, number>(list.map((s) => [s.id, 0]))
  // 卡片幾千張、群組通常幾十個:外層跑卡片,一次拿到中心點
  placements.forEach((p) => {
    const cx = p.x + p.width / 2
    const cy = p.y + p.height / 2
    for (const s of list) {
      if (cx >= s.x && cx <= s.x + s.width && cy >= s.y && cy <= s.y + s.height) {
        counts.set(s.id, (counts.get(s.id) ?? 0) + 1)
      }
    }
  })
  countCache = { placements, sections, counts }
  return counts
}

// ── 地名排版:大群組先佔位,跟已經放好的撞到就跳過 ──
export type PlaceItem = { id: string; area: number; cx: number; cy: number; w: number }

// blocked:圖釘頭。地名碰到圖釘時先往下、再往上挪一格膠囊高,挪了還撞才放棄;
// 地名之間撞到不挪,挪開的小地名會看起來像在標隔壁那一塊
export function layoutPlaces(items: PlaceItem[], blocked: ScreenRect[] = []): Map<string, ScreenRect> {
  const placed = new Map<string, ScreenRect>()
  const taken: ScreenRect[] = []
  const hit = (r: ScreenRect, list: ScreenRect[]) => list.some((t) => overlaps(r, t, COLLIDE_MARGIN))
  const sorted = [...items].sort((a, b) => b.area - a.area)
  for (const it of sorted) {
    const at = (dy: number) => ({ x: it.cx - it.w / 2, y: it.cy - PILL_H / 2 + dy, w: it.w, h: PILL_H })
    let r = at(0)
    if (hit(r, taken)) continue
    if (hit(r, blocked)) {
      const step = PILL_H + COLLIDE_MARGIN * 2
      const alt = [at(step), at(-step)].find((c) => !hit(c, blocked) && !hit(c, taken))
      if (!alt) continue
      r = alt
    }
    taken.push(r)
    placed.set(it.id, r)
  }
  return placed
}

// 地名放在群組「看得到的那一部分」的中央:群組比視口大、或只露出一角時,名字才不會跑到螢幕外。
// 整個群組都在螢幕上時就是群組正中央。上下各讓出工具列的高度(頂列 52、下方工具塢差不多),不躲到列底下
const CHROME_Y = 64
export function visibleCenter(lo: number, len: number, viewLo: number, viewHi: number, half: number): number {
  const a = Math.max(lo, viewLo + half)
  const b = Math.min(lo + len, viewHi - half)
  return a <= b ? (a + b) / 2 : lo + len / 2
}

// ── 上次寫卡的位置:updatedAt 最新的那張,加上同一天、在它附近也寫過的張數 ──
export type WriteSpot = { cx: number; cy: number; count: number; ts: number }
let spotCache: { cards: unknown; placements: unknown; spot: WriteSpot | null } | null = null

function sameDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString()
}

export function lastWriteSpot(
  cards: ReadonlyMap<string, Card>,
  placements: ReadonlyMap<string, CardPlacement>,
): WriteSpot | null {
  if (spotCache && spotCache.cards === cards && spotCache.placements === placements) return spotCache.spot
  let latest: Card | null = null
  for (const c of cards.values()) {
    // 時光機標「別再翻到」會寫 metadata、順手把 updatedAt 推到現在(cardStore.setMetadata),那不是寫卡
    if (!placements.has(c.id) || c.metadata.timeMachineSkip === true) continue
    if (!latest || c.updatedAt > latest.updatedAt) latest = c
  }
  let spot: WriteSpot | null = null
  const lp = latest ? placements.get(latest.id) : undefined
  if (latest && lp) {
    const cx = lp.x + lp.width / 2
    const cy = lp.y + lp.height / 2
    let count = 0
    for (const c of cards.values()) {
      const p = placements.get(c.id)
      if (!p || !sameDay(c.updatedAt, latest.updatedAt)) continue
      if (Math.hypot(p.x + p.width / 2 - cx, p.y + p.height / 2 - cy) <= NEAR_WORLD) count++
    }
    spot = { cx, cy, count, ts: latest.updatedAt }
  }
  spotCache = { cards, placements, spot }
  return spot
}

export function writeSpotLabel(spot: WriteSpot, now = Date.now()): string {
  const day = sameDay(spot.ts, now) ? '今天' : sameDay(spot.ts, now - 24 * 60 * 60 * 1000) ? '昨天' : '上次'
  return `你${day}在這裡寫了 ${spot.count} 張`
}

// ── 畫 ──
function pill(ctx: CanvasRenderingContext2D, r: ScreenRect): void {
  ctx.beginPath()
  ctx.roundRect(r.x, r.y, r.w, r.h, r.h / 2)
}

// 圖釘:設計稿 Birdseye.dc.html 的 22×28 水滴,尖端在 (11, 27)
const PIN_H = 28
let pinPath: Path2D | null = null

// 膠囊平常掛在尖端下方;跟地名撞到就改掛到圖釘頭上方,兩邊都撞就照樣畫在下方(疊在地名上)
function drawWriteSpot(
  ctx: CanvasRenderingContext2D,
  spot: WriteSpot,
  tipX: number,
  tipY: number,
  taken: ScreenRect[],
): void {
  const p = pal()
  const text = writeSpotLabel(spot)
  const tw = measure(ctx, text, PIN_FONT)
  const lw = tw + 20
  const lh = 22
  const below = { x: tipX - lw / 2, y: tipY + 4, w: lw, h: lh }
  const above = { x: tipX - lw / 2, y: tipY - PIN_H - 4 - lh, w: lw, h: lh }
  const hits = (r: ScreenRect) => taken.some((t) => overlaps(r, t, 2))
  const label = hits(below) && !hits(above) ? above : below

  ctx.save()
  ctx.translate(tipX - 11, tipY - 27)
  pinPath ??= new Path2D('M11 27s9-9.2 9-15.5A9 9 0 0 0 2 11.5C2 17.8 11 27 11 27z')
  ctx.fillStyle = p.pin
  ctx.fill(pinPath)
  ctx.fillStyle = p.onAccent
  ctx.beginPath()
  ctx.arc(11, 11.5, 3.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.fillStyle = p.pin
  pill(ctx, label)
  ctx.fill()
  ctx.fillStyle = p.onAccent
  ctx.font = PIN_FONT
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(text, label.x + 10, baselineIn(ctx, PIN_FONT, label.y, lh))
}

export function drawPlaceLabels(
  ctx: CanvasRenderingContext2D,
  zoom: number,
  camX: number,
  camY: number,
  sizeW: number,
  sizeH: number,
  alpha: number,
): void {
  if (alpha <= 0) return
  const { cards, placements } = useCardStore.getState()
  const sections = useSectionStore.getState().sections
  const prevAlpha = ctx.globalAlpha
  ctx.globalAlpha = alpha

  // 圖釘頭的位置先算好給地名讓開;圖釘最後畫、疊在最上面
  const spot = lastWriteSpot(cards, placements)
  let tipX = 0
  let tipY = 0
  let pinHead: ScreenRect | null = null
  if (spot) {
    tipX = spot.cx * zoom + camX
    tipY = spot.cy * zoom + camY
    const onScreen = tipX > -100 && tipX < sizeW + 100 && tipY > -60 && tipY < sizeH + 60
    if (onScreen) pinHead = { x: tipX - 11, y: tipY - PIN_H, w: 22, h: PIN_H }
  }

  let placedRects: ScreenRect[] = []
  if (sections.size > 0) {
    const counts = sectionCardCounts(sections, placements)
    const items: PlaceItem[] = []
    const texts = new Map<string, { name: string; count: string; nameW: number }>()
    sections.forEach((s) => {
      const sx = s.x * zoom + camX
      const sy = s.y * zoom + camY
      const sw = s.width * zoom
      const sh = s.height * zoom
      if (sx + sw < 0 || sy + sh < 0 || sx > sizeW || sy > sizeH) return
      const name = s.label.trim() || '未命名群組'
      const count = `${counts.get(s.id) ?? 0} 張`
      const nameW = measure(ctx, name, NAME_FONT)
      const w = PAD_X * 2 + nameW + GAP + measure(ctx, count, COUNT_FONT)
      texts.set(s.id, { name, count, nameW })
      const cx = visibleCenter(sx, sw, 0, sizeW, w / 2 + COLLIDE_MARGIN)
      const cy = visibleCenter(sy, sh, CHROME_Y, sizeH - CHROME_Y, PILL_H / 2 + COLLIDE_MARGIN)
      items.push({ id: s.id, area: s.width * s.height, cx, cy, w })
    })
    const placed = layoutPlaces(items, pinHead ? [pinHead] : [])
    placedRects = [...placed.values()]
    const p = pal()
    ctx.lineWidth = 1
    ctx.textBaseline = 'alphabetic'
    placed.forEach((r, id) => {
      const t = texts.get(id)
      if (!t) return
      pill(ctx, r)
      ctx.fillStyle = p.placeBg
      ctx.fill()
      ctx.strokeStyle = p.border
      ctx.stroke()
      // 名字與張數對齊同一條基線(設計稿 align-items: baseline)
      const base = baselineIn(ctx, NAME_FONT, r.y, r.h)
      ctx.font = NAME_FONT
      ctx.fillStyle = p.text
      ctx.fillText(t.name, r.x + PAD_X, base)
      ctx.font = COUNT_FONT
      ctx.fillStyle = p.text2
      ctx.fillText(t.count, r.x + PAD_X + t.nameW + GAP, base)
    })
  }

  if (spot && pinHead) drawWriteSpot(ctx, spot, tipX, tipY, placedRects)
  ctx.globalAlpha = prevAlpha
}
