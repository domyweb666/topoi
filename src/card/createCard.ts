import { newCardMd } from './cardTemplate'
import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { pushHistory } from '../history/historyStore'
import { useNewCardFlash } from './newCardFlash'
import { useCameraStore } from '../store/cameraStore'
import { jumpToCard } from '../app/canvasNav'

// 建卡的唯一入口:白板右鍵「新卡片」與頂部工具列「新卡片」共用,
// 兩邊行為(模板、可 undo、建完直接進編輯)必須一致,所以抽到這裡。

// 對齊 Heptabase 寬度(240 太窄,中文一行只塞 ~12 字)。建卡後進編輯,
// 高度由 CardEditor 的 auto-fit 立即貼合內容,所以 H 只是初始值。
export const NEW_CARD_W = 480
export const NEW_CARD_H = 320

// 以世界座標 (worldX, worldY) 為中心建一張新卡,回傳卡 id
export function createCardAt(worldX: number, worldY: number): string {
  return createCardWithMd(worldX, worldY, newCardMd())
}

// 同上,但內容自己給(語音輸入轉完的逐字稿、之後其他「內容先有了」的入口)。
// 走同一條路是為了模板以外的行為一致:可 undo、建完直接進編輯、游標落在標題行。
export function createCardWithMd(worldX: number, worldY: number, md: string): string {
  const id = crypto.randomUUID()
  const now = Date.now()
  const card: Card = { id, md, metadata: {}, createdAt: now, updatedAt: now }
  // 中心點是從螢幕座標換算來的小數,取整後 zoom 1 的字才銳利(理由見 roundPlacements.ts)
  const placement: CardPlacement = {
    cardId: id,
    x: Math.round(worldX - NEW_CARD_W / 2),
    y: Math.round(worldY - NEW_CARD_H / 2),
    width: NEW_CARD_W,
    height: NEW_CARD_H,
  }
  useCardStore.getState().addCard(card, placement)
  useNewCardFlash.getState().flash([id])
  pushHistory({ kind: 'addCard', card, placement })
  useEditingStore.getState().setEditingNewCard(id)
  // 中景(zoom < 0.8)建的卡只有指甲大、常常找不到(多米 2026-11-01):鏡頭飛過去、拉到 zoom 1
  // 再進編輯。近景不動,卡就在游標 / 畫面中央,飛了反而晃
  if (useCameraStore.getState().zoom < 0.8) jumpToCard(id, true)
  return id
}
