import { useCameraStore } from '../store/cameraStore'
import { useCardStore } from '../store/cardStore'
import { useSectionStore } from '../section/sectionStore'
import { worldToScreen } from '../canvas/Viewport'
import { IconTrash } from '../card/icons'
import { fromKindOf, toKindOf, useLinkStore } from './linkStore'
import { useLinkSelection } from './linkSelection'
import { linkCurve, resolveNodeBox } from './linkGeometry'
import { canReverse, removeLinkAction, reverseLinkAction, selectLinkEnds } from './linkActions'

// 選到連線時浮在線中點上方的小工具列(2026-11-15 版面重排第 5 片)
//
// 反轉方向、選取兩端的卡以前只在連線的右鍵選單。右鍵選單不准有獨家指令:
// 觸控沒有右鍵、純鍵盤也叫不出來。點一下連線(已經會選取它)就浮出這條,
// 三個動作跟右鍵選單走同一份 linkActions。
//
// 位置:貝茲曲線 t = 0.5 那一點換成螢幕座標。只在有選取連線時訂閱相機與卡片位置,
// 平常這個元件什麼都不訂、什麼都不畫。

const BAR_GAP = 14 // 工具列底邊離線的距離,別蓋住線本身
const EDGE = 8 // 離視窗邊緣至少留這麼多

export function LinkSelectionBar() {
  const linkId = useLinkSelection((s) => s.selectedLinkId)
  if (!linkId) return null
  return <Bar linkId={linkId} />
}

function Bar({ linkId }: { linkId: string }) {
  const link = useLinkStore((s) => s.links.get(linkId))
  const placements = useCardStore((s) => s.placements)
  const sections = useSectionStore((s) => s.sections)
  const camX = useCameraStore((s) => s.x)
  const camY = useCameraStore((s) => s.y)
  const zoom = useCameraStore((s) => s.zoom)
  if (!link) return null

  const from = resolveNodeBox(link.fromId, fromKindOf(link), placements, sections)
  const to = resolveNodeBox(link.toId, toKindOf(link), placements, sections)
  if (!from || !to) return null

  const b = linkCurve(from, to)
  // 三次貝茲在 t = 0.5 的點
  const mx = (b.x1 + 3 * b.c1x + 3 * b.c2x + b.x2) / 8
  const my = (b.y1 + 3 * b.c1y + 3 * b.c2y + b.y2) / 8
  const p = worldToScreen(mx, my, { x: camX, y: camY, zoom })
  // 線的中點被平移到視窗外時,工具列貼著邊緣停住,不跟著消失
  const left = Math.min(window.innerWidth - EDGE, Math.max(EDGE, p.x))
  const top = Math.min(window.innerHeight - EDGE, Math.max(64, p.y - BAR_GAP))

  return (
    <div
      className="cardbox-island cardbox-link-bar"
      role="toolbar"
      aria-label="連線"
      style={{ left, top }}
      // 白板在 pointerdown 時會清掉連線選取;在工具列上按不算點白板
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="ui-btn is-sm"
        disabled={!canReverse(link)}
        title={canReverse(link) ? '把箭頭換到另一頭' : '引用產生的連線跟著內文走,不能反轉'}
        onClick={() => useLinkSelection.getState().select(reverseLinkAction(link).id)}
      >
        反轉方向
      </button>
      <button type="button" className="ui-btn is-sm" title="選取這條線兩端的卡" onClick={() => selectLinkEnds(link)}>
        選兩端
      </button>
      <button
        type="button"
        className="ui-btn is-sm cardbox-link-bar-danger"
        aria-label="刪除連線"
        title="刪除連線(Del)"
        onClick={() => removeLinkAction(link)}
      >
        <IconTrash width={15} height={15} />
      </button>
    </div>
  )
}
