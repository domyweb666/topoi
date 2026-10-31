import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'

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
  const placement = useCardStore.getState().placements.get(targetId)
  if (!placement) return false
  useCameraStore.getState().panToWorld(
    placement.x + placement.width / 2,
    placement.y + placement.height / 2,
  )
  useEditingStore.getState().setEditing(targetId)
  return true
}
