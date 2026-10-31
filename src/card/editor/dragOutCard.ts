// Task 4/5:框選文字 → 拖曳出卡片外 → 剪下成新卡 + 自動連線。
// 這裡放「建卡 + 連線」的純資料操作;剪下來源文字 / undo / 拖曳互動在 useSelectionDragOut.ts。
//
// 為什麼不重用 ai/summarize 的 spawnAiCard:那支的 link id 前綴是 ai_、語意綁在
// 「問 AI」流程,拿來做拖曳生卡會混淆。這裡自成一支、語意清楚。
//
// 2026-07-06 多米改為「剪下」(原本複製):來源那段消失,靠 Ctrl+Z 復原(錯了損失小)。
// 因此本函式不再 setEditing —— 呼叫端會退出編輯讓 Ctrl+Z 走全域 history(見 hook)。

import type { Card, CardPlacement } from '../../store/cardStore'
import { useCardStore } from '../../store/cardStore'
import { useLinkStore, type Link } from '../../link/linkStore'
import { useNewCardFlash } from '../newCardFlash'

export type SpawnCardFromTextArgs = {
  md: string
  // 來源卡:會建 from=源 → to=新 的 manual 連線
  sourceCardId: string
  // 新卡左上角世界座標與尺寸(由呼叫端算好)
  x: number
  y: number
  width: number
  height: number
}

// 建立新卡、把選取文字放進去、連回來源卡。
// 回傳新建的 card / placement / link,讓呼叫端推進 undo history。
export function spawnCardFromText(args: SpawnCardFromTextArgs): {
  card: Card
  placement: CardPlacement
  link: Link
} {
  const newId = crypto.randomUUID()
  const now = Date.now()
  const card: Card = {
    id: newId,
    md: args.md,
    metadata: {},
    createdAt: now,
    updatedAt: now,
  }
  const placement: CardPlacement = {
    cardId: newId,
    x: args.x,
    y: args.y,
    width: args.width,
    height: args.height,
  }
  useCardStore.getState().addCard(card, placement)
  useNewCardFlash.getState().flash([newId])

  const link: Link = {
    id: `dragout_${args.sourceCardId}_${newId}`,
    fromId: args.sourceCardId,
    toId: newId,
    type: 'manual',
    createdAt: now,
  }
  useLinkStore.getState().addLink(link)

  return { card, placement, link }
}
