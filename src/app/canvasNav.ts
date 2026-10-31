import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useUiStore } from '../store/uiStore'
import { cardBounds, fitCamera, type ViewportRect } from '../canvas/fitCamera'

// 白板導航小工具:搜尋結果、最近編輯、時光機、工具列「新卡片」共用。
// 抽出來是因為「跳到某張卡」以前只活在 SearchBar 裡,現在有四個入口要一樣的行為。

// 頂部工具列高度;「可見白板中心」要扣掉它,新卡才不會一半藏在工具列底下
export const TOOLBAR_H = 52

// 跳到卡片:鏡頭把卡片置中到「可見白板區」,縮放太遠就拉回 100%。
// 不用 cameraStore.panToWorld:它以整個視窗為中心,側欄或 AI 面板開著時
// 卡片會被擺到面板底下。preview=true 只看不開編輯(搜尋時上下鍵預覽用)
export function jumpToCard(id: string, preview: boolean): void {
  const placement = useCardStore.getState().placements.get(id)
  if (!placement) return
  const cx = placement.x + placement.width / 2
  const cy = placement.y + placement.height / 2
  const cur = useCameraStore.getState().zoom
  const z = cur < 0.8 ? 1 : cur
  const s = visibleCenterScreen()
  useCameraStore.getState().setCamera({ zoom: z, x: s.x - cx * z, y: s.y - cy * z })
  if (!preview) {
    useEditingStore.getState().setEditing(id)
  }
}

// 可見白板區(扣掉兩側面板與頂部工具列)的螢幕中心
export function visibleCenterScreen(): { x: number; y: number } {
  const ui = useUiStore.getState()
  const left = ui.leftPanelOpen ? ui.leftSidebarWidth : 0
  const right = ui.aiPanelOpen ? ui.aiPanelWidth : 0
  return {
    x: left + (window.innerWidth - left - right) / 2,
    y: TOOLBAR_H + (window.innerHeight - TOOLBAR_H) / 2,
  }
}

// 可見白板區的螢幕矩形(扣掉兩側面板與頂部工具列)
export function visibleRect(): ViewportRect {
  const ui = useUiStore.getState()
  const left = ui.leftPanelOpen ? ui.leftSidebarWidth : 0
  const right = ui.aiPanelOpen ? ui.aiPanelWidth : 0
  return {
    left,
    top: TOOLBAR_H,
    width: Math.max(1, window.innerWidth - left - right),
    height: Math.max(1, window.innerHeight - TOOLBAR_H),
  }
}

// 啟動時相機對齊所有卡片(2026-10-31):相機不持久化,以前永遠從 (0,0) 開始,
// 卡片不在原點附近的使用者開起來是空白板。沒卡片就維持預設。
export function fitCameraToAllCards(): void {
  const b = cardBounds(useCardStore.getState().placements.values())
  if (!b) return
  useCameraStore.getState().setCamera(fitCamera(b, visibleRect()))
}

// 同上,換算成世界座標(screen = world * zoom + offset)
export function visibleCenterWorld(): { x: number; y: number } {
  const { x, y, zoom } = useCameraStore.getState()
  const s = visibleCenterScreen()
  return { x: (s.x - x) / zoom, y: (s.y - y) / zoom }
}
