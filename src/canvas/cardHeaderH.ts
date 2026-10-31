import type { Card } from '../store/cardStore'
import { noteStatus } from '../card/noteStatus'
import { questionStats } from '../card/questionSet'

// DOM 卡頂部工具列(.cardbox-card-toolbar)佔的高度:一般卡 8+26+8 + 1px 透明底線 = 43;
// 筆記卡 / 問題集卡的工具列收成 4+26+0 + 1 = 31(App.css 的 [data-note-status] / [data-qa],
// 2026-11-01 在 Chromium 量 offsetHeight 得到的數字)。工具列 position:relative + flex-shrink:0,
// 即使 hover 才顯示,空間永遠佔著把內文往下推。
// canvas 層沒這塊 chrome:畫內文、貼快照都要先跳過這一截,不然拉遠時內文整體上移,跟 DOM 對不上。
// 獨立成檔是守 CLAUDE.md §2.1:cardCanvasRenderer.ts 貼著 400 行上限。
export const CARD_HEADER_H = 43
const CARD_HEADER_H_NOTE = 31

// 以 Card 物件當 key:編輯會產生新物件,自動失效;每幀每張遠景卡都會問,不能每次重新解析 md
const cache = new WeakMap<Card, number>()

export function cardHeaderH(card: Card): number {
  const cached = cache.get(card)
  if (cached !== undefined) return cached
  const h =
    noteStatus(card.md) !== null || questionStats(card.md).total > 0
      ? CARD_HEADER_H_NOTE
      : CARD_HEADER_H
  cache.set(card, h)
  return h
}
