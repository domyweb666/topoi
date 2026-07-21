import { useMemo, useState } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useSectionStore } from './sectionStore'
import { SectionEditor } from './SectionEditor'
import { SectionFrame } from './SectionFrame'
import type { SectionFrameData } from './SectionFrame'
import { getVisibleBounds } from '../canvas/Viewport'

// 視口內 section 過濾(sections 數量少,直接掃 + bbox 相交即可,不用 rbush)
// 跟 InfiniteCanvas 的 paddingPx 對齊,避免邊緣彈跳
const PAD = 200

// SectionRenderer 掛在 .cardbox-world 內、卡片之**下**
// 注意:它跟卡片同 transform context,直接用世界座標 left/top
export function SectionRenderer() {
  const sections = useSectionStore((s) => s.sections)
  // 只訂閱 x/y/zoom 三個原始值(不整包訂閱),useMemo deps 才對得上實際用到的東西
  const camX = useCameraStore((s) => s.x)
  const camY = useCameraStore((s) => s.y)
  const camZoom = useCameraStore((s) => s.zoom)

  const [editingId, setEditingId] = useState<string | null>(null)

  // 算螢幕視窗對應的世界邊界,過濾掉視口外的 section
  // 視窗大小變化頻率低,直接用 window.innerWidth/Height(畫布鋪滿視窗)
  const visible = useMemo(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280
    const h = typeof window !== 'undefined' ? window.innerHeight : 720
    const b = getVisibleBounds({ x: camX, y: camY, zoom: camZoom }, w, h, PAD)
    const out: SectionFrameData[] = []
    sections.forEach((s) => {
      const sx2 = s.x + s.width
      const sy2 = s.y + s.height
      if (sx2 < b.minX || s.x > b.maxX || sy2 < b.minY || s.y > b.maxY) return
      out.push({ id: s.id, x: s.x, y: s.y, width: s.width, height: s.height, label: s.label, color: s.color })
    })
    return out
  }, [sections, camX, camY, camZoom])

  return (
    <>
      {visible.map((s) => (
        <SectionFrame key={s.id} section={s} onLabelDoubleClick={() => setEditingId(s.id)} />
      ))}
      {editingId !== null && (
        <SectionEditor sectionId={editingId} onClose={() => setEditingId(null)} />
      )}
    </>
  )
}
