// 找路卡片的標題怎麼跟著縮放重排(2026-11-02)。
//
// 多米:「字體放大,然後滾輪縮放,字體會一直抽動」。當時試的「拉遠時放大」字級跟卡片寬往相反方向變,每一幀一行
// 放得下的字數都在變。改回跟著縮小(cardCanvasTitle.titleOwnPx)後照樣有兩處會跳:字級取整數,大小一格一格跳;
// 縮到最小字級以下卡片還在變窄、字不變,每一幀一行放得下的字數也在變。
// 改成點陣底(DotGridLayer)同一個做法:縮放中照「排版倍率」排好的斷行與字級,整塊跟著卡片等比縮放;
// 停手 SETTLE_MS 之後、或一路縮放差到 REBASE 倍,才照現在的倍率重排,SWAP_MS 內舊的淡出、新的淡入
import type { Card } from '../store/cardStore'
import { reducedMotion } from './cameraAnimation'
import {
  TITLE_MAX_LINES,
  drawTitleLines,
  titleLinesFor,
  titleMetricsAt,
  titleMetricsToward,
  type TitleMetrics,
} from './cardCanvasTitle'

const SETTLE_MS = 200
const SWAP_MS = 150
const REBASE = 1.6

let lastZoom = NaN
let lastChangeAt = 0
let swapAt = -Infinity
// 每幀只算一次(stepTitleLayout),每張卡讀同一份,不用每張卡配一個物件
const frame = { zoom: NaN, prevZoom: NaN, swap: 1 }

// canvasLayerDraw 每幀畫卡片之前呼叫一次。live = 這幀不是穩定的找路層(DOM 層、換層淡入淡出中):照現在的倍率排、
// 不凍結,進到找路層時才不會拿很久以前停手的倍率去縮放。回傳下一幀要隔幾 ms(0 = 馬上,Infinity = 不用)
export function stepTitleLayout(zoom: number, now: number, live: boolean): number {
  if (zoom !== lastZoom) {
    lastZoom = zoom
    lastChangeAt = now
  }
  if (live || Number.isNaN(frame.zoom)) {
    frame.zoom = frame.prevZoom = zoom
    frame.swap = 1
    swapAt = -Infinity
    return Infinity
  }
  const drift = zoom / frame.zoom
  const settled = now - lastChangeAt >= SETTLE_MS
  if (frame.zoom !== zoom && (settled || drift > REBASE || drift < 1 / REBASE)) {
    frame.prevZoom = frame.zoom
    frame.zoom = zoom
    swapAt = reducedMotion() ? -Infinity : now
  }
  frame.swap = Math.min(1, (now - swapAt) / SWAP_MS)
  if (frame.swap < 1) return 0
  if (frame.zoom !== zoom) return Math.max(0, SETTLE_MS - (now - lastChangeAt))
  return Infinity
}

export function titleLayoutFrame(): Readonly<typeof frame> {
  return frame
}

// 標題照倍率 lz 排好,畫在現在的倍率 zoom:整塊(字級、行距、內距)等比縮放 zoom / lz。
// padLeftDesign / padTopDesign 是設計 px 的內距(左右 6、上 4 是螢幕 px 下限,照 lz 算);reserveRight 是右上角標
// 要讓出來的螢幕寬。bottom = 標題區的底(螢幕 px,從卡片頂算)
export type TitleBlock = { lines: string[]; tm: TitleMetrics; scale: number; x: number; y: number; bottom: number }
export function layoutTitleBlock(
  ctx: CanvasRenderingContext2D,
  card: Card,
  title: string,
  lz: number,
  zoom: number,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  padLeftDesign: number,
  padTopDesign: number,
  reserveRight: number,
  toFull: number | null,
): TitleBlock | null {
  const scale = zoom / lz
  const cardW = sw / scale
  const cardH = sh / scale
  const padL = Math.max(6, padLeftDesign * lz)
  const padT = Math.max(4, padTopDesign * lz)
  const availW = cardW - padL * 2
  const tm = toFull === null ? titleMetricsAt(lz) : titleMetricsToward(lz, toFull)
  if (cardH < padT + tm.lineH + 4) return null
  let maxLines = 1
  while (maxLines < TITLE_MAX_LINES && cardH >= padT + (maxLines + 1) * tm.lineH + 6) maxLines++
  const lines = titleLinesFor(ctx, card, title, availW - reserveRight, maxLines, tm.px)
  if (lines.length === 0) return null
  return { lines, tm, scale, x: sx + padL * scale, y: sy + padT * scale, bottom: (padT + lines.length * tm.lineH + 4) * scale }
}

// 沒縮放(scale 1)時照原本的畫法,基線取整到裝置像素;縮放中整塊用 transform 等比縮放,字跟著卡片連續變大變小
export function drawTitleBlock(ctx: CanvasRenderingContext2D, block: TitleBlock, dpr: number): void {
  if (block.scale === 1) {
    drawTitleLines(ctx, block.lines, block.x, block.y, dpr, block.tm)
    return
  }
  ctx.save()
  ctx.translate(block.x, block.y)
  ctx.scale(block.scale, block.scale)
  drawTitleLines(ctx, block.lines, 0, 0, dpr, block.tm, false)
  ctx.restore()
}
