// D2 / D3 共用的「跑 AI → 建新卡 → 連線 → 進編輯」邏輯。
// 為什麼共用:兩個入口除了 prompt / 連線方向外幾乎一樣,
// 集中於此避免在 modal 跟 toolbar 各寫一份 placement 計算。

import type { Card, CardMetadata, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useLinkStore, type Link } from '../link/linkStore'
import { useEditingStore } from '../store/editingStore'
import { pushHistory } from '../history/historyStore'
import { useNewCardFlash } from '../card/newCardFlash'

// 對齊畫布雙擊新建的卡片尺寸(InfiniteCanvas 的 NEW_CARD_WIDTH / HEIGHT)
const NEW_CARD_W = 480
const NEW_CARD_H = 320

export type SpawnAiCardArgs = {
  md: string
  metadata: CardMetadata
  // 要連到新卡的源卡 id 們(會建 from=源 → to=新)
  sourceCardIds: readonly string[]
  // 新卡 placement(由呼叫端算好,因為 D2 用「源卡右側 +400」
  // 而 D3 用「selection bbox 上方 80」,計算邏輯差異大)
  placement: { x: number; y: number; width?: number; height?: number }
  // 是否進編輯模式(預設 true)
  enterEditing?: boolean
}

export function spawnAiCard(args: SpawnAiCardArgs): string {
  const newId = crypto.randomUUID()
  const now = Date.now()
  const card: Card = {
    id: newId,
    md: args.md,
    metadata: args.metadata,
    createdAt: now,
    updatedAt: now,
  }
  const placement: CardPlacement = {
    cardId: newId,
    x: args.placement.x,
    y: args.placement.y,
    width: args.placement.width ?? NEW_CARD_W,
    height: args.placement.height ?? NEW_CARD_H,
  }
  useCardStore.getState().addCard(card, placement)
  useNewCardFlash.getState().flash([newId])

  // 為每張源卡建一條 manual 連線
  const linkStore = useLinkStore.getState()
  const links: Link[] = []
  for (const fromId of args.sourceCardIds) {
    if (fromId === newId) continue
    const link: Link = {
      id: `ai_${fromId}_${newId}`,
      fromId,
      toId: newId,
      type: 'manual',
      createdAt: now,
    }
    linkStore.addLink(link)
    links.push(link)
  }

  // M4:AI 生成卡也要能 Ctrl+Z(畫布右鍵新卡 / section 新卡都有進 history)。
  // 卡 + 連線收成一筆複合動作,一次 undo 整組消失
  pushHistory({ kind: 'spawnAiCard', card, placement, links })

  if (args.enterEditing !== false) {
    useEditingStore.getState().setEditing(newId)
  }
  return newId
}

// D3 用的 prompt 組裝。
// M22:以前塞整卡原文、張數無上限,50 張長卡能組出數 MB 的 prompt(端點 400 /
// token 爆量計費)。比照 buildChatPrompt 的預算策略:每卡至少 400 字,
// 總預算 ~12000 字按張數均分,超出截斷並回報截了幾張讓 UI 提示。
const SUMMARY_CHAR_BUDGET = 12000
export function buildSummaryPrompt(
  cards: readonly Card[],
): { prompt: string; truncated: number } {
  const perCard = Math.max(400, Math.floor(SUMMARY_CHAR_BUDGET / Math.max(1, cards.length)))
  let truncated = 0
  const parts: string[] = []
  parts.push(
    `請用繁體中文摘要以下 ${cards.length} 張卡片的共同主題與重點(條列):\n`,
  )
  cards.forEach((c, i) => {
    let body = c.md
    if (body.length > perCard) {
      body = body.slice(0, perCard) + '\n(內容過長,以下省略)'
      truncated++
    }
    parts.push(`--- 卡片 ${i + 1} ---\n${body}`)
  })
  return { prompt: parts.join('\n\n'), truncated }
}
