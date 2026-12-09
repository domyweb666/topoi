// 卡片自動長高時,把正下方「因此被蓋到」的卡往下推(2026-12-09 第 3c 期,多米)。
// 純函式:吃長高那張卡的舊框、新高,以及一個查詢矩形範圍的函式(呼叫端接 rbush 空間索引),
// 回傳要移動的卡與新的 y。不碰 store,測試直接餵陣列。
//
// 規則:
// - 只推「原本在它下面、沒疊到」的卡:卡頂 ≥ 舊下緣,而且左右有重疊(同一欄)
// - 原本就跟它疊在一起的卡一張都不動(使用者自己疊的,或早就壓到了,不替他改)
// - 間距保留原本的,最多 minGap:擠在一起的一疊推完還是擠在一起,隔很開的也只留 minGap
// - 只推正下方那一層,不連鎖(2026-12-09 多米:整欄往下移會打亂空間記憶,寧可被推的卡稍微壓到再下面一張)

export type Box = { id: string; x: number; y: number; w: number; h: number }
export type QueryBox = (minX: number, minY: number, maxX: number, maxY: number) => Box[]

export const PUSH_MIN_GAP = 16
const overlapX = (a: Box, b: Box): boolean => a.x < b.x + b.w && a.x + a.w > b.x

export function pushDownMoves(
  grown: Box,
  newH: number,
  query: QueryBox,
  minGap: number = PUSH_MIN_GAP,
): { id: string; y: number }[] {
  if (newH <= grown.h) return []
  // 長高前就跟它疊到的卡:凍結,不動
  const frozen = new Set<string>([grown.id])
  for (const c of query(grown.x, grown.y, grown.x + grown.w, grown.y + grown.h)) {
    if (c.id !== grown.id && overlapX(c, grown) && c.y < grown.y + grown.h && c.y + c.h > grown.y) frozen.add(c.id)
  }
  const moved = new Map<string, number>()
  const oldBottom = grown.y + grown.h
  const newBottom = grown.y + newH
  for (const c of query(grown.x, oldBottom, grown.x + grown.w, newBottom + minGap)) {
    if (frozen.has(c.id) || !overlapX(c, grown) || c.y < oldBottom) continue
    const target = newBottom + Math.min(c.y - oldBottom, minGap)
    if (c.y < target) moved.set(c.id, target)
  }
  return [...moved].map(([id, y]) => ({ id, y }))
}
