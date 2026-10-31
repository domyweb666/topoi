import { useCardStore } from '../store/cardStore'
import { useUiStore } from '../store/uiStore'
import { jumpToCard as flyToCard } from '../app/canvasNav'

// 跳到某張卡並進入編輯。card-ref chip 與問題集預覽裡的「已回答」列共用。
// 回傳 false 表示卡不存在或在白板上沒位置(卡片庫裡的卡)。
export function jumpToCard(targetId: string): boolean {
  if (!useCardStore.getState().cards.has(targetId)) return false
  // H8:全螢幕編輯中 → 切換全螢幕目標卡,不能走 inline setEditing。
  // 走 setEditing 會讓 overlay 底下多 mount 一個 Slate 編輯器(違反全域單一
  // 編輯器鐵則),焦點還被看不見的那個搶走。FullscreenCard 的 effect 會把
  // editing 同步成 targetId,舊編輯器 unmount flush 照走。
  if (useUiStore.getState().fullscreenCardId !== null) {
    useUiStore.getState().setFullscreenCardId(targetId)
    return true
  }
  if (!useCardStore.getState().placements.has(targetId)) return false
  // 白板上:飛到可見白板中心 + 進編輯(跟搜尋、側欄、卡片庫同一條路)
  flyToCard(targetId, false)
  return true
}
