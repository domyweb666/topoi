import type { Card } from '../store/cardStore'
import { noteStatus } from './noteStatus'
import { isQuestionSet } from './questionSet'

// 白板卡的版位(2026-11-01 多米:空白卡片要長得跟新卡片的前兩格一樣)
//
//   note   有原文區:標題帶 / 筆記 / 原文 三格(useSplitLayout)
//   qa     有問題:標題帶 / 開場 / 問題模組
//   titled 第一行是 H1、沒有原文也沒有問題:標題帶 / 內文 兩格 —— 就是 note 拿掉第三格
//   flat   第一行不是標題(匯入的、拖選取生出來的):平鋪 markdown,沒有色帶
//
// 全部從內容算,不存狀態。判定只看第一個非空行,跟 noteStatus / isQuestionSet 一樣便宜,
// 遠景 canvas 每幀每張卡都會問,所以以 Card 物件為 key 快取一份(編輯會換新物件,自動失效)
export type CardLayout = 'note' | 'qa' | 'titled' | 'flat'

const TITLE_LINE_RE = /^#\s/

export function firstLineIsTitle(md: string): boolean {
  let i = 0
  while (i < md.length) {
    let j = md.indexOf('\n', i)
    if (j < 0) j = md.length
    const line = md.slice(i, j)
    if (line.trim() !== '') return TITLE_LINE_RE.test(line)
    i = j + 1
  }
  return false
}

export function cardLayoutOf(md: string): CardLayout {
  if (noteStatus(md) !== null) return 'note'
  if (isQuestionSet(md)) return 'qa'
  if (firstLineIsTitle(md)) return 'titled'
  return 'flat'
}

const cache = new WeakMap<Card, CardLayout>()

export function cardLayout(card: Card): CardLayout {
  const cached = cache.get(card)
  if (cached !== undefined) return cached
  const layout = cardLayoutOf(card.md)
  cache.set(card, layout)
  return layout
}
