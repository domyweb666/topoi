import { clampZoom, useCameraStore } from '../store/cameraStore'
import { useCardStore, type CardPlacement } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { useSelectionStore } from '../store/selectionStore'
import { INFO_SIDEBAR_W, useUiStore } from '../store/uiStore'
import { queryBounds } from '../store/spatialIndex'
import { screenToWorld } from '../canvas/Viewport'
import { cardBounds, fitCamera, type ViewportRect } from '../canvas/fitCamera'
import { animateCameraTo, type FlightDuration } from '../canvas/cameraAnimation'

// 白板導航小工具:搜尋結果、時光機、卡片庫、側欄、card-ref chip、小地圖、縮放鈕、鍵盤縮放共用。
// 抽出來是因為「跳到某張卡」以前只活在 SearchBar 裡,後來九個入口要一樣的行為。
// 2026-11-01 起全部走鏡頭動畫(canvas/cameraAnimation):瞬移對不上 CLAUDE.md §6 原罪 1 的
// 空間記憶,你不知道從哪裡來、往哪裡去,只知道畫面換了。

// 頂部工具列高度;「可見白板中心」要扣掉它,新卡才不會一半藏在工具列底下
export const TOOLBAR_H = 52
// 縮放鈕與 Ctrl+= / Ctrl+- 一步的倍率
export const ZOOM_STEP = 1.25

export type JumpOptions = { duration?: FlightDuration }

// 跳到卡片:鏡頭把卡片置中到「可見白板區」,縮放太遠就拉回 100%。
// 不用 cameraStore.panToWorld:它以整個視窗為中心,側欄或 AI 面板開著時
// 卡片會被擺到面板底下。preview=true 只看不開編輯(搜尋時上下鍵預覽、時光機、分析連結的「看一下」)。
// 時長預設照距離(240–420ms);搜尋上下鍵預覽傳 160,按得快才跟得上
export function jumpToCard(id: string, preview: boolean, opts: JumpOptions = {}): void {
  const placement = useCardStore.getState().placements.get(id)
  if (!placement) return
  const cx = placement.x + placement.width / 2
  const cy = placement.y + placement.height / 2
  const cur = useCameraStore.getState().zoom
  const z = cur < 0.8 ? 1 : cur
  const s = visibleCenterScreen()
  animateCameraTo(
    { zoom: z, x: s.x - cx * z, y: s.y - cy * z },
    { duration: opts.duration ?? 'auto', center: s },
  )
  if (!preview) {
    useEditingStore.getState().setEditing(id)
  }
}

// 右邊被哪塊面板佔掉多寬。卡片資訊側欄 2026-12-09 起貼齊右邊常駐,
// 白板本身不縮(src/canvas/ 不動),改由這裡把它扣掉,飛過去的卡才不會停在側欄底下
function rightPanelW(ui: ReturnType<typeof useUiStore.getState>): number {
  if (ui.aiPanelOpen) return ui.aiPanelWidth
  if (ui.sidebarOpen) return INFO_SIDEBAR_W
  return 0
}

// 可見白板區(扣掉兩側面板與頂部工具列)的螢幕中心
export function visibleCenterScreen(): { x: number; y: number } {
  const ui = useUiStore.getState()
  const left = ui.leftPanelOpen ? ui.leftSidebarWidth : 0
  const right = rightPanelW(ui)
  return {
    x: left + (window.innerWidth - left - right) / 2,
    y: TOOLBAR_H + (window.innerHeight - TOOLBAR_H) / 2,
  }
}

// 可見白板區的螢幕矩形(扣掉兩側面板與頂部工具列)
export function visibleRect(): ViewportRect {
  const ui = useUiStore.getState()
  const left = ui.leftPanelOpen ? ui.leftSidebarWidth : 0
  const right = rightPanelW(ui)
  return {
    left,
    top: TOOLBAR_H,
    width: Math.max(1, window.innerWidth - left - right),
    height: Math.max(1, window.innerHeight - TOOLBAR_H),
  }
}

// 啟動時相機對齊所有卡片(2026-10-31):相機不持久化,以前永遠從 (0,0) 開始,
// 卡片不在原點附近的使用者開起來是空白板。沒卡片就維持預設。開機不動畫,直接到位
export function fitCameraToAllCards(): void {
  const b = cardBounds(useCardStore.getState().placements.values())
  if (!b) return
  useCameraStore.getState().setCamera(fitCamera(b, visibleRect()))
}

// Shift+1:整板塞進視口(飛過去)
export function fitAllCardsAnimated(): void {
  const b = cardBounds(useCardStore.getState().placements.values())
  if (!b) return
  animateCameraTo(fitCamera(b, visibleRect()), { duration: 'auto', center: visibleCenterScreen() })
}

// Shift+2:選取範圍塞進視口。沒選取回 false,呼叫端退回整板
export function fitSelectionAnimated(): boolean {
  const { placements } = useCardStore.getState()
  const picked: CardPlacement[] = []
  useSelectionStore.getState().selectedIds.forEach((id) => {
    const p = placements.get(id)
    if (p) picked.push(p)
  })
  const b = cardBounds(picked)
  if (!b) return false
  animateCameraTo(fitCamera(b, visibleRect(), { padding: 80 }), {
    duration: 'auto',
    center: visibleCenterScreen(),
  })
  return true
}

// 縮放鈕 / Ctrl+= / Ctrl+-:以可見白板中心為錨點放大縮小(跟滾輪以游標為錨同理),
// 180ms 飛到位,畫面不會往旁邊跑
export function zoomAroundCenter(factor: number, duration: FlightDuration = 180): void {
  const c = visibleCenterScreen()
  const s = useCameraStore.getState()
  const z = clampZoom(s.zoom * factor)
  const f = z / s.zoom
  animateCameraTo(
    { zoom: z, x: c.x - (c.x - s.x) * f, y: c.y - (c.y - s.y) * f },
    { duration, center: c },
  )
}

// 點百分比 / Ctrl+0:回到指定倍率(通常是 1)
export function zoomTo(zoom: number): void {
  zoomAroundCenter(zoom / useCameraStore.getState().zoom)
}

// 視口內(可見白板區)的卡片 id:Ctrl+A 用。5000 張的白板「全選整板」太危險,視口內剛好
export function visibleCardIds(): string[] {
  const r = visibleRect()
  const cam = useCameraStore.getState()
  const tl = screenToWorld(r.left, r.top, cam)
  const br = screenToWorld(r.left + r.width, r.top + r.height, cam)
  return queryBounds({ minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y })
}

// 同上,換算成世界座標(screen = world * zoom + offset)
export function visibleCenterWorld(): { x: number; y: number } {
  const { x, y, zoom } = useCameraStore.getState()
  const s = visibleCenterScreen()
  return { x: (s.x - x) / zoom, y: (s.y - y) / zoom }
}

// 右側面板打開時,這張卡要是被它蓋住就把白板往左推,推到剛好露出來(2026-12-09 第 2 期)。
// 畫布本身不縮(src/canvas/ 鋪滿全螢幕),「白板讓位」靠鏡頭平移做到;
// 只推不拉近拉遠,也不會把卡的左緣推出可見區。卡本來就看得到就什麼都不做
export function nudgeCardOutOfPanel(id: string): void {
  const p = useCardStore.getState().placements.get(id)
  if (!p) return
  const cam = useCameraStore.getState()
  const vis = visibleRect()
  const margin = 24
  const left = p.x * cam.zoom + cam.x
  const right = (p.x + p.width) * cam.zoom + cam.x
  const over = right - (vis.left + vis.width - margin)
  if (over <= 0) return
  const room = Math.max(0, left - (vis.left + margin))
  const shift = Math.min(over, room)
  if (shift <= 0) return
  animateCameraTo({ zoom: cam.zoom, x: cam.x - shift, y: cam.y })
}
