import type { CardPlacement } from '../store/cardStore'
import type { Camera } from '../store/cameraStore'

// LOD 閾值:卡片螢幕寬 < 此值改走 Canvas 2D。見 DECISIONS.md 2026-05-09
const LOD_DOM_THRESHOLD_PX = 60

// Foveated rendering(2026-05-11):全域 DOM 上限,離視口中心最近的 N 張才 DOM 渲染,
// 其他降級成 Canvas tier(snap)。
const FOVEA_DOM_CAP = 200
// zoom 偏低時(0.4–0.5)卡片小、可見數多,200 張 DOM 在拖曳/平移時太重,
// 降到 80 張只給最靠近視口中心的,其他降級 medium。
const FOVEA_DOM_CAP_LOW = 80
const LOW_DOM_ZOOM_THRESHOLD = 0.5
// zoom < 此閾值時,所有卡走 medium tier(snap),不給任何 DOM(編輯中那張例外)
// 設計:卡片夠大才值得花 React mount 成本;縮太遠看不清細節用 snap 就夠
// 2026-05-11:0.5 → 0.4,讓 0.2 ≤ zoom < 0.4 都走 medium,擴大 snap 涵蓋範圍
const HIGH_TIER_ZOOM_THRESHOLD = 0.4

type Args = {
  visibleIds: string[]
  placements: Map<string, CardPlacement>
  cam: Camera
  effectiveW: number
  sizeH: number
  editingId: string | null
}

// LOD:DOM tier 是疊加層,Canvas 永遠畫全部
// 螢幕寬 ≥ 閾值的卡片才在 DOM 多渲染一份(可編輯、可互動)
// 切換 tier 時 Canvas 色塊已就緒,視覺無空白
export function useFoveaIds({
  visibleIds,
  placements,
  cam,
  effectiveW,
  sizeH,
  editingId,
}: Args): { closeIds: string[]; farCount: number } {
  // zoom < 0.4 → 全部走 medium tier(snap),只有編輯中的卡保留 DOM
  if (cam.zoom < HIGH_TIER_ZOOM_THRESHOLD) {
    const closeIds = editingId && visibleIds.includes(editingId) ? [editingId] : []
    return { closeIds, farCount: visibleIds.length - closeIds.length }
  }
  const candidateIds: string[] = []
  for (const id of visibleIds) {
    const p = placements.get(id)
    if (!p) continue
    if (p.width * cam.zoom >= LOD_DOM_THRESHOLD_PX) candidateIds.push(id)
  }
  // Foveated cap:照「卡片中心到視口中心的螢幕距離」排序,只取前 N 張
  // editingId 強制保留(避免編輯到一半被 unmount)
  const cap = cam.zoom < LOW_DOM_ZOOM_THRESHOLD ? FOVEA_DOM_CAP_LOW : FOVEA_DOM_CAP
  let closeIds: string[]
  if (candidateIds.length <= cap) {
    closeIds = candidateIds
  } else {
    const fovX = effectiveW / 2
    const fovY = sizeH / 2
    const scored: { id: string; d2: number }[] = []
    for (const id of candidateIds) {
      const p = placements.get(id)!
      const sx = (p.x + p.width / 2) * cam.zoom + cam.x
      const sy = (p.y + p.height / 2) * cam.zoom + cam.y
      const dx = sx - fovX
      const dy = sy - fovY
      scored.push({ id, d2: dx * dx + dy * dy })
    }
    scored.sort((a, b) => a.d2 - b.d2)
    const closeSet = new Set<string>()
    for (let i = 0; i < cap && i < scored.length; i++) {
      closeSet.add(scored[i].id)
    }
    if (editingId && candidateIds.includes(editingId)) closeSet.add(editingId)
    closeIds = candidateIds.filter((id) => closeSet.has(id))
  }
  const farCount = visibleIds.length - closeIds.length
  return { closeIds, farCount }
}
