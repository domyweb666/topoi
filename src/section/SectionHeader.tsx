import type { CSSProperties, PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react'
import { IconConnection, IconMore } from '../card/icons'
import { placeLabelAlpha } from '../canvas/placeZoom'
import './sectionHeader.css'

// Section 的名字 + 拉線 / 更多鈕,掛在框線「上方外側」(2026-10-29 多米要求,
// 參考 Heptabase)。
//
// 為什麼搬到框外:原本在框內左上角,而 section 整層 zIndex:-1 墊在卡片下面,
// 卡片一靠近頂端就把標題蓋住;遠景時 CanvasLayer 把卡片畫成色塊、疊在整個
// world 之上,標題更是被白塊壓爛。框外上方通常沒有卡,遠景色塊也畫不到那裡,
// 不用動 src/canvas/ 的圖層順序就能讓標題一直看得到。
//
// 2026-12-09 方向 A 第 5 期:名字不再是實心藕荷膠囊,改成寫在白板上的地名(大字、粗體、灰字)。
// 實心色塊比卡片還搶眼,違反「彩色只給主要按鈕」;群組色留在名字前的小圓點,跟框對得起來。
// 樣式在 sectionHeader.css。
//
// 縮放:zoom < 1 時反向放大回螢幕原尺寸(空間記憶的 anchor,多米 2026-07-21),
// 原點改成「左下 / 右下」,放大時往框外的空白長,不會長進框裡蓋卡片。

type Props = {
  label: string
  color: string
  width: number
  zoom: number
  isDragging: boolean
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void
  onContextMenu: (e: ReactMouseEvent<HTMLDivElement>) => void
  onLabelDoubleClick: () => void
  onConnectionDown: (e: ReactPointerEvent<HTMLButtonElement>) => void
  onMoreClick: (e: ReactMouseEvent<HTMLButtonElement>) => void
}

export function SectionHeader({
  label,
  color,
  width,
  zoom,
  isDragging,
  onPointerDown,
  onContextMenu,
  onLabelDoubleClick,
  onConnectionDown,
  onMoreClick,
}: Props) {
  const labelScale = zoom < 1 ? 1 / zoom : 1
  // 鳥瞰(25% 以下)名字改由 canvas 畫在群組正中央當地名(canvas/placeLabels.ts),這裡同步淡出,
  // 同一個名字不會在框上緣與框中央各出現一次。全淡掉時不接滑鼠,點下去是白板
  const hidden = placeLabelAlpha(zoom)
  // 名字最寬:跟框一樣寬(扣掉後面兩顆鈕),但縮很遠時至少留 120 螢幕 px,
  // 短名字才不會被截成「…」。zoom < 1 時 css 寬 = 螢幕寬(已反向放大)
  const frameScreenW = width * Math.min(zoom, 1)
  const maxWidth = zoom < 1 ? Math.max(120, frameScreenW - 64) : Math.max(48, width - 64)

  // 名字與兩顆鈕排成一列、一起縮放:框縮得比名字窄時,鈕跟在名字後面,
  // 不會像以前釘在框右上角那樣壓到名字尾巴
  return (
    <div
      className="cardbox-section-head"
      style={{
        transform: labelScale !== 1 ? `scale(${labelScale})` : undefined,
        opacity: hidden > 0 ? 1 - hidden : undefined,
        visibility: hidden >= 1 ? 'hidden' : undefined,
        // 群組色只給名字前的圓點與拖線中的提示,其餘吃主題代號
        ['--section-color' as string]: color,
      } as CSSProperties}
    >
      <div
        data-section-label
        className="cardbox-section-name"
        onPointerDown={onPointerDown}
        onDoubleClick={(e) => {
          e.stopPropagation()
          onLabelDoubleClick()
        }}
        onContextMenu={onContextMenu}
        title="拖曳移動群組,雙擊改名"
        style={{ maxWidth, cursor: isDragging ? 'grabbing' : 'grab' }}
      >
        <span className="cardbox-section-dot" aria-hidden />
        <span className="cardbox-section-name-text">{label || '未命名群組'}</span>
      </div>
      <button
        type="button"
        className="cardbox-section-head-btn is-link"
        title="拖到卡片或別的群組建立連線"
        aria-label="拖到卡片或別的群組建立連線"
        onPointerDown={onConnectionDown}
      >
        <IconConnection width={14} height={14} />
      </button>
      {/* 2026-11-15:編輯、換色、刪除群組以前只在右鍵選單。觸控沒有右鍵、鍵盤叫不出來,
          所以名字旁放一顆看得見的「更多」,開的是同一個選單(SectionContextMenu) */}
      <button
        type="button"
        className="cardbox-section-head-btn"
        aria-label="群組的更多動作"
        title="更多:編輯、換顏色、刪除群組"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onMoreClick}
      >
        <IconMore width={14} height={14} />
      </button>
    </div>
  )
}
