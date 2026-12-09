import { useCameraStore } from '../store/cameraStore'
import { IconMinus, IconPlus } from './toolbarIcons'
import { ZOOM_STEP, zoomAroundCenter, zoomTo } from './canvasNav'

// 縮放控制(2026-10-29):「− 100% +」。
// 2026-12-09 方向 A 第 5 期:從右下角搬進下方工具塢的最右段(BottomDock),跟建立鈕排在一起;
// 以下「位置」那幾行是搬家前的理由,留著當歷史。
//
// 為什麼加:以前縮放只能靠滾輪 / 觸控板,不知道目前縮到幾倍,也沒有一鍵回 100%。
// 以可見白板中心為錨點縮放(跟滾輪以游標為錨點同理),畫面不會往旁邊跑。
// 位置跟小地圖對齊在右下,不放左下是因為左下已經有效能 HUD。
// 2026-11-01 起每一步都是 180ms 的鏡頭動畫(canvasNav),Ctrl+= / Ctrl+- / Ctrl+0 走同一支

export function ZoomControl() {
  const zoom = useCameraStore((s) => s.zoom)
  const pct = Math.round(zoom * 100)

  return (
    <div className="cardbox-zoom" role="group" aria-label="縮放">
      <button
        type="button"
        className="ui-btn is-sm"
        aria-label="縮小"
        title="縮小(Ctrl+-)"
        onClick={() => zoomAroundCenter(1 / ZOOM_STEP)}
      >
        <IconMinus />
      </button>
      <button
        type="button"
        className="ui-btn is-sm cardbox-zoom-pct"
        title="回到 100%(Ctrl+0)"
        aria-label={`目前 ${pct}%,點一下回到 100%`}
        onClick={() => zoomTo(1)}
      >
        {pct}%
      </button>
      <button type="button" className="ui-btn is-sm" aria-label="放大" title="放大(Ctrl+=)" onClick={() => zoomAroundCenter(ZOOM_STEP)}>
        <IconPlus />
      </button>
    </div>
  )
}
