// Ctrl + 方向鍵在卡片之間跳(2026-11-01 第三次審查「卡片之間用方向鍵移動」,多米選 Ctrl + 方向鍵:
// 純方向鍵已經是平移 / 微移 / 進工具列,不改那三條)。
//
// 挑法跟瀏覽器的空間導覽(spatial navigation)同一個想法:只看「在那個方向上」的卡,
// 分數 = 沿方向的距離 + 2 × 偏離的距離。偏離算兩張卡在另一軸上的投影差,投影有重疊就是 0
// —— 同一列 / 同一行的卡優先,斜對角很遠的卡要近很多才會贏。
// 5000 張全掃一遍是線性的,一次按鍵而已,不用空間索引。

export type NavBox = { id: string; x: number; y: number; width: number; height: number }
export type NavDir = 'left' | 'right' | 'up' | 'down'

const ORTHO_WEIGHT = 2

// 兩段 [a0,a1]、[b0,b1] 之間的空隙;重疊就是 0
function gap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, b0 - a1, a0 - b1)
}

export function nearestInDirection(from: NavBox, boxes: Iterable<NavBox>, dir: NavDir): string | null {
  const fcx = from.x + from.width / 2
  const fcy = from.y + from.height / 2
  const horizontal = dir === 'left' || dir === 'right'
  let best: string | null = null
  let bestScore = Infinity
  let bestDist = Infinity
  for (const b of boxes) {
    if (b.id === from.id) continue
    const cx = b.x + b.width / 2
    const cy = b.y + b.height / 2
    // 中心點要在那個方向上,才算「往那邊」
    const ahead =
      dir === 'right' ? cx > fcx : dir === 'left' ? cx < fcx : dir === 'down' ? cy > fcy : cy < fcy
    if (!ahead) continue
    const primary = horizontal
      ? gap(from.x, from.x + from.width, b.x, b.x + b.width)
      : gap(from.y, from.y + from.height, b.y, b.y + b.height)
    const ortho = horizontal
      ? gap(from.y, from.y + from.height, b.y, b.y + b.height)
      : gap(from.x, from.x + from.width, b.x, b.x + b.width)
    const score = primary + ORTHO_WEIGHT * ortho
    // 同分(常見於整齊格狀、互相重疊的卡)取中心比較近的,結果才穩定
    const dist = Math.hypot(cx - fcx, cy - fcy)
    if (score < bestScore || (score === bestScore && dist < bestDist)) {
      best = b.id
      bestScore = score
      bestDist = dist
    }
  }
  return best
}

// 沒有起點(沒選卡、焦點不在卡上)時,從離這個點最近的卡開始
export function nearestToPoint(px: number, py: number, boxes: Iterable<NavBox>): string | null {
  let best: string | null = null
  let bestD = Infinity
  for (const b of boxes) {
    const d = Math.hypot(gap(b.x, b.x + b.width, px, px), gap(b.y, b.y + b.height, py, py))
    if (d < bestD) {
      best = b.id
      bestD = d
    }
  }
  return best
}
