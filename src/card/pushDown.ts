// 卡片自動長高時,把正下方「因此被蓋到」的卡往下推(2026-12-09 第 3c 期,多米)。
// 純函式:吃長高那張卡的舊框、新高,以及一個查詢矩形範圍的函式(呼叫端接 rbush 空間索引),
// 回傳要移動的卡與新的 y。不碰 store,測試直接餵陣列。
//
// 規則:
// - 只推「原本在它下面、沒疊到」的卡:卡頂 ≥ 舊下緣,而且左右有重疊(同一欄)
// - 原本就跟它疊在一起的卡一張都不動(使用者自己疊的,或早就壓到了,不替他改)
// - 間距保留原本的,最多 minGap:擠在一起的一疊推完還是擠在一起,隔很開的也只留 minGap
// - 被推的卡再去推它下面的卡(連鎖),一樣只推原本在它下面的

export type Box = { id: string; x: number; y: number; w: number; h: number }
export type QueryBox = (minX: number, minY: number, maxX: number, maxY: number) => Box[]

export const PUSH_MIN_GAP = 16
// 防呆:連鎖推的總步數。正常一疊卡十幾步,這個數字只為了不讓異常資料卡死主執行緒
const MAX_STEPS = 5000

const overlapX = (a: Box, b: Box): boolean => a.x < b.x + b.w && a.x + a.w > b.x

export function pushDownMoves(
  grown: Box,
  newH: number,
  query: QueryBox,
  minGap: number = PUSH_MIN_GAP,
): { id: string; y: number }[] {
  if (newH <= grown.h) return []
  // 長高前就跟它疊到的卡:凍結,連鎖也不動
  const frozen = new Set<string>([grown.id])
  for (const c of query(grown.x, grown.y, grown.x + grown.w, grown.y + grown.h)) {
    if (c.id !== grown.id && overlapX(c, grown) && c.y < grown.y + grown.h && c.y + c.h > grown.y) frozen.add(c.id)
  }
  const moved = new Map<string, number>()
  const queue: { box: Box; oldBottom: number; newBottom: number }[] = [
    { box: grown, oldBottom: grown.y + grown.h, newBottom: grown.y + newH },
  ]
  let steps = 0
  while (queue.length > 0 && steps++ < MAX_STEPS) {
    const m = queue.shift()
    if (!m || m.newBottom <= m.oldBottom) continue
    for (const c of query(m.box.x, m.oldBottom, m.box.x + m.box.w, m.newBottom + minGap)) {
      if (frozen.has(c.id) || c.id === m.box.id || !overlapX(c, m.box) || c.y < m.oldBottom) continue
      const target = m.newBottom + Math.min(c.y - m.oldBottom, minGap)
      if ((moved.get(c.id) ?? c.y) >= target) continue
      moved.set(c.id, target)
      queue.push({ box: c, oldBottom: c.y + c.h, newBottom: target + c.h })
    }
  }
  return [...moved].map(([id, y]) => ({ id, y }))
}
