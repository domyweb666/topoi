import { NEW_CARD_W, NEW_CARD_H } from '../card/createCard'

// 從卡片庫拖卡到白板 — 用 dataTransfer 傳 cardId
// 自訂 MIME type 避免跟瀏覽器原生 text/html 拖曳衝突
export const LIBRARY_DRAG_MIME = 'application/x-cardbox-card-id'

// 批量拖曳(2026-10-31):多選時改帶一個 JSON id 陣列。
// 單張仍同時寫 LIBRARY_DRAG_MIME,舊的落點處理路徑不用動也還能接。
export const LIBRARY_DRAG_IDS_MIME = 'application/x-cardbox-card-ids'

export function readDraggedIds(dt: DataTransfer): string[] {
  const many = dt.getData(LIBRARY_DRAG_IDS_MIME)
  if (many) {
    try {
      const parsed: unknown = JSON.parse(many)
      if (Array.isArray(parsed)) return parsed.filter((v): v is string => typeof v === 'string')
    } catch {
      // 拖曳資料壞掉就退回單張那條路
    }
  }
  const one = dt.getData(LIBRARY_DRAG_MIME)
  return one ? [one] : []
}

const DROP_GAP = 40

// 一次落下多張卡時排成方陣:列數取 √n 無條件進位(10 張 = 4×3,視覺上接近正方)。
// 整塊以落點為中心,所以游標放哪裡,那批卡就出現在哪裡。
export function gridDropPositions(
  count: number,
  centerX: number,
  centerY: number,
): { x: number; y: number }[] {
  if (count <= 0) return []
  const cols = Math.ceil(Math.sqrt(count))
  const rows = Math.ceil(count / cols)
  const stepX = NEW_CARD_W + DROP_GAP
  const stepY = NEW_CARD_H + DROP_GAP
  const originX = centerX - ((cols - 1) * stepX + NEW_CARD_W) / 2
  const originY = centerY - ((rows - 1) * stepY + NEW_CARD_H) / 2
  const out: { x: number; y: number }[] = []
  for (let i = 0; i < count; i++) {
    // 落點是從螢幕座標換算來的小數,取整後 zoom 1 的字才銳利(理由見 card/roundPlacements.ts)
    out.push({
      x: Math.round(originX + (i % cols) * stepX),
      y: Math.round(originY + Math.floor(i / cols) * stepY),
    })
  }
  return out
}
