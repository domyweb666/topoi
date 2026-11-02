// 找路卡片的標題怎麼跟著縮放走(2026-11-02 第三版)。
//
// 多米:「zoom 從 200% 到 50%,標題都是很順的。但是從 50% 到 7%,標題就很怪一直在變化。」完整卡片的 h1 是
// 33 × zoom、斷行在設計座標,縮放只是等比縮小,所以順。之前找路卡片的標題每個倍率重排一次(字級取整數、
// 10px 封底後卡片變窄字不變),後來改成停手才重排,停手時又一次跳回 10px 換一種斷行。
// 現在分兩段,兩段都不重排:
// - 字級 ≥ TITLE_PX(約 30% 以上):照門檻那一刻的斷行與字級(取整數,門檻 50% 是 17px),整塊跟著卡片等比縮放
// - 字級封底以下:固定 TITLE_PX 一行,整串標題畫出去、在卡片右緣淡出裁掉,卡片變窄看起來就是邊緣把字蓋住
// 交界往上 TAIL_BAND 倍那段,第二行以後跟著倍率淡掉,灰線跟著往上收
import type { Card } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { STYLES } from './cardCanvasStyles'
import { pal } from './canvasPalette'
import { TITLE_MAX_LINES, TITLE_PX, drawTitleLines, titleLinesFor, titleMeasure, titleMetrics, type TitleMetrics } from './cardCanvasTitle'

// 字級 33 × zoom 降到 TITLE_PX 的倍率(10 / 33 ≈ 0.303):門檻設得比這低,找路卡片全程是一行模式
export const TITLE_FLOOR_ZOOM = TITLE_PX / STYLES.h1.fontPx
const TAIL_BAND = 1.25
// 右緣淡出的寬(螢幕 px):10px 的字約一個字寬
const FADE_W = 10

export type TitleBlock =
  | { kind: 'scaled'; lines: string[]; tm: TitleMetrics; scale: number; x: number; y: number; tailAlpha: number; bottom: number }
  | { kind: 'clip'; text: string; tm: TitleMetrics; x: number; y: number; fadeFrom: number; right: number; bottom: number }

// 排版倍率:完整卡片的門檻(跟 DOM 交界處的斷行一樣),門檻設得比封底低時用封底。字級在排版倍率取整數:
// lod-seam.mjs 量過,門檻 50% 用 16.5px 交界處字頂比 DOM 高 2px,取整 17px 在 1px 內
function reference(): { lz: number; tm: TitleMetrics; floor: number } {
  const lz = Math.max(useUiStore.getState().fullCardZoom, TITLE_FLOOR_ZOOM)
  const tm = titleMetrics(Math.max(TITLE_PX, Math.round(STYLES.h1.fontPx * lz)))
  // 等比縮到剛好 TITLE_PX 的倍率,往下換一行模式,字級接得上
  return { lz, tm, floor: (TITLE_PX * lz) / tm.px }
}

// padLeftDesign / padTopDesign 是設計 px 的內距(左右 6、上 4 是螢幕 px 下限)。reserveLayout 是這張卡有沒有右上角標
// 要讓出來的螢幕寬(卡片小到角標不畫也照留,斷行才不會在角標出現、消失時變);reserveNow 是這一幀真的有畫角標時的寬。
// toFull:換層淡入淡出中往完整卡片字級的比重,只有門檻比封底低時(一行那段)用得到。bottom = 標題區的底(從卡片頂算)
export function layoutTitleBlock(
  ctx: CanvasRenderingContext2D,
  card: Card,
  title: string,
  zoom: number,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  padLeftDesign: number,
  padTopDesign: number,
  reserveLayout: number,
  reserveNow: number,
  toFull: number | null,
): TitleBlock | null {
  const { lz, tm: refTm, floor } = reference()
  if (zoom >= floor) {
    const tm = refTm
    const scale = zoom / lz
    const cardH = sh / scale
    const padL = Math.max(6, padLeftDesign * lz)
    const padT = Math.max(4, padTopDesign * lz)
    if (cardH < padT + tm.lineH + 4) return null
    let maxLines = 1
    while (maxLines < TITLE_MAX_LINES && cardH >= padT + (maxLines + 1) * tm.lineH + 6) maxLines++
    // 角標照封底那個倍率留:縮到封底時整塊縮小,讓出來的寬剛好放得下角標
    const availW = sw / scale - padL * 2 - (reserveLayout * lz) / floor
    const lines = titleLinesFor(ctx, card, title, availW, maxLines, tm.px)
    if (lines.length === 0) return null
    const tailAlpha = Math.min(1, Math.max(0, (zoom / floor - 1) / (TAIL_BAND - 1)))
    const rows = 1 + (lines.length - 1) * tailAlpha
    return {
      kind: 'scaled',
      lines,
      tm,
      scale,
      x: sx + padL * scale,
      y: sy + padT * scale,
      tailAlpha,
      bottom: (padT + rows * tm.lineH + 4) * scale,
    }
  }
  const px = toFull === null ? TITLE_PX : Math.round((TITLE_PX + (STYLES.h1.fontPx * zoom - TITLE_PX) * toFull) * 10) / 10
  const tm = titleMetrics(px)
  const padL = Math.max(6, padLeftDesign * zoom)
  const padT = Math.max(4, padTopDesign * zoom)
  if (sh < padT + tm.lineH + 4) return null
  const x = sx + padL
  const right = sx + sw - (reserveNow > 0 ? reserveNow - 4 : 2)
  const fadeFrom = sx + sw - padL - reserveNow - 6
  // 只畫到右緣那個字為止,長標題不用整串送 fillText。字寬在 TITLE_PX 量、照字級等比換算
  const k = px / TITLE_PX
  let end = 0
  let w = 0
  const chars = titleChars(card, title)
  while (end < chars.length && x + w < right) w += titleMeasure(ctx, chars[end++]) * k
  if (end === 0) return null
  return {
    kind: 'clip',
    text: end === chars.length ? title : chars.slice(0, end).join(''),
    tm,
    x,
    y: sy + padT,
    fadeFrom: x + w > fadeFrom ? fadeFrom : Infinity,
    right,
    bottom: padT + tm.lineH + 4,
  }
}

const charsCache = new WeakMap<Card, { title: string; chars: string[] }>()
function titleChars(card: Card, title: string): string[] {
  const hit = charsCache.get(card)
  if (hit && hit.title === title) return hit.chars
  const chars = Array.from(title)
  charsCache.set(card, { title, chars })
  return chars
}

export function drawTitleBlock(ctx: CanvasRenderingContext2D, block: TitleBlock, dpr: number): void {
  if (block.kind === 'clip') {
    drawClipped(ctx, block, dpr)
    return
  }
  const { lines, tm, tailAlpha } = block
  const head = tailAlpha < 1 ? lines.slice(0, 1) : lines
  // 沒縮放(scale 1)時基線取整到裝置像素;縮放中整塊用 transform 等比縮放,字跟著卡片連續變大變小
  const snap = block.scale === 1
  ctx.save()
  if (snap) {
    drawTitleLines(ctx, head, block.x, block.y, dpr, tm)
  } else {
    ctx.translate(block.x, block.y)
    ctx.scale(block.scale, block.scale)
    drawTitleLines(ctx, head, 0, 0, dpr, tm, false)
  }
  if (tailAlpha < 1 && tailAlpha > 0 && lines.length > 1) {
    ctx.globalAlpha *= tailAlpha
    const tail = lines.slice(1)
    if (snap) drawTitleLines(ctx, tail, block.x, block.y + tm.lineH, dpr, tm)
    else drawTitleLines(ctx, tail, 0, tm.lineH, dpr, tm, false)
  }
  ctx.restore()
}

function drawClipped(ctx: CanvasRenderingContext2D, block: Extract<TitleBlock, { kind: 'clip' }>, dpr: number): void {
  const { tm, x, y, right, fadeFrom } = block
  if (fadeFrom === Infinity) {
    drawTitleLines(ctx, [block.text], x, y, dpr, tm)
    return
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(x - tm.px, y - tm.lineH, right - x + tm.px, tm.lineH * 3)
  ctx.clip()
  const from = Math.min(fadeFrom, right - FADE_W)
  const g = ctx.createLinearGradient(from, 0, right, 0)
  const color = pal().text
  g.addColorStop(0, color)
  g.addColorStop(1, transparentOf(color))
  drawTitleLines(ctx, [block.text], x, y, dpr, tm, true, g)
  ctx.restore()
}

// 文字色的全透明版:漸層兩端同色才不會在中段混出灰邊(直接寫 'transparent' 是透明的黑)。色票是 #rrggbb,
// 對比主題是系統色換算的 rgb(...)
const transparentCache = new Map<string, string>()
function transparentOf(color: string): string {
  const hit = transparentCache.get(color)
  if (hit) return hit
  let rgb: number[] | null = null
  const hex = /^#([0-9a-f]{6})$/i.exec(color)
  if (hex) rgb = [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16))
  const m = /(\d+),\s*(\d+),\s*(\d+)/.exec(color)
  if (!rgb && m) rgb = [Number(m[1]), Number(m[2]), Number(m[3])]
  const out = rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)` : 'rgba(0, 0, 0, 0)'
  transparentCache.set(color, out)
  return out
}
