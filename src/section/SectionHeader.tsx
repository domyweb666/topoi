import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react'
import { IconConnection, IconMore } from '../card/icons'

// Section 的標題膠囊 + 拉線 handle,掛在框線「上方外側」(2026-10-29 多米要求,
// 參考 Heptabase)。
//
// 為什麼搬到框外:原本在框內左上角,而 section 整層 zIndex:-1 墊在卡片下面,
// 卡片一靠近頂端就把標題蓋住;遠景時 CanvasLayer 把卡片畫成色塊、疊在整個
// world 之上,標題更是被白塊壓爛。框外上方通常沒有卡,遠景色塊也畫不到那裡,
// 不用動 src/canvas/ 的圖層順序就能讓標題一直看得到。
//
// 縮放:zoom < 1 時反向放大回螢幕原尺寸(空間記憶的 anchor,多米 2026-07-21),
// 原點改成「左下 / 右下」,放大時往框外的空白長,不會長進框裡蓋卡片。

const GAP = 6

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
  // 標題最寬:跟框一樣寬(扣掉後面的拉線鈕),但縮很遠時至少留 120 螢幕 px,
  // 短名字才不會被截成「…」。zoom < 1 時 css 寬 = 螢幕寬(已反向放大)
  const frameScreenW = width * Math.min(zoom, 1)
  const maxWidth = zoom < 1 ? Math.max(120, frameScreenW - 34) : Math.max(48, width - 34)

  // 標題與拉線鈕排成一列、一起縮放:框縮得比標題窄時,鈕跟在標題後面,
  // 不會像以前釘在框右上角那樣壓到標題尾巴
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        bottom: '100%',
        marginBottom: GAP,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        pointerEvents: 'none',
        transform: labelScale !== 1 ? `scale(${labelScale})` : undefined,
        transformOrigin: 'bottom left',
      }}
    >
      <div
        data-section-label
        onPointerDown={onPointerDown}
        onDoubleClick={(e) => {
          e.stopPropagation()
          onLabelDoubleClick()
        }}
        onContextMenu={onContextMenu}
        title="拖曳移動群組,雙擊改名"
        style={{
          padding: '3px 10px',
          background: color,
          color: 'var(--ap-text-on-color)',
          borderRadius: 8,
          fontSize: 14, // 例外:白板上的群組標題,跟著縮放走
          fontWeight: 600,
          lineHeight: '20px',
          letterSpacing: '0.01em',
          maxWidth,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          cursor: isDragging ? 'grabbing' : 'grab',
          pointerEvents: 'auto',
          userSelect: 'none',
          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.08)',
        }}
      >
        {label || '未命名群組'}
      </div>
      <button
        type="button"
        title="拖到卡片或別的群組建立連線"
        onPointerDown={onConnectionDown}
        style={{
          flex: 'none',
          width: 26,
          height: 26,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 0,
          borderRadius: 8,
          border: 'none',
          background: color,
          color: 'var(--ap-text-on-color)',
          cursor: 'crosshair',
          pointerEvents: 'auto',
          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.08)',
        }}
      >
        <IconConnection width={14} height={14} />
      </button>
      {/* 2026-11-15:編輯、換色、刪除群組以前只在右鍵選單。觸控沒有右鍵、鍵盤叫不出來,
          所以標題旁放一顆看得見的「更多」,開的是同一個選單(SectionContextMenu) */}
      <button
        type="button"
        aria-label="群組的更多動作"
        title="更多:編輯、換顏色、刪除群組"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onMoreClick}
        style={{
          flex: 'none',
          width: 26,
          height: 26,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 0,
          borderRadius: 8,
          border: 'none',
          background: color,
          color: 'var(--ap-text-on-color)',
          cursor: 'pointer',
          pointerEvents: 'auto',
          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.08)',
        }}
      >
        <IconMore width={14} height={14} />
      </button>
    </div>
  )
}
