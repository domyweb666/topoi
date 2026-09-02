// 白板上的「閱讀順序」:把一堆散在二維平面的框排成一條線。
//
// 為什麼不是單純 y→x 排:白板上的卡通常排成好幾直行(一本書一行、一個主題一行),
// 直行之間 y 值互相交錯,照全域 y 排會變成「左一張、右一張」跳來跳去。
//
// 用的是文件版面分析的老演算法 XY-cut(OCR 拆報紙欄位那套):
//   1. 找目前這群框之間「橫向最寬的空白帶」和「縱向最寬的空白帶」
//   2. 挑比較寬的那條當切線 —— 橫的切成上下、直的切成左右
//   3. 對切出來的兩半各自遞迴,先左/先上
//   4. 兩個方向都找不到空白帶(框互相交錯)→ 退回 y→x 攤平
// 直行排列時,行與行之間的空白帶通常橫貫整群(而每行內的卡片上下相鄰、沒有橫貫的
// 橫向空白帶),所以會自然先切成行、行內再由上往下 —— 正好是人看的順序。
// 排成整齊格狀時兩邊都有空白帶,取寬的那條;一樣寬則先切橫的(= 一列一列往下讀)。

export type OrderBox = { id: string; x: number; y: number; width: number; height: number }

// 小於這個距離不算「空白帶」(卡片之間的正常間距,不是版面分界)
const MIN_GAP = 24
// 每切一刀至少少掉一個框,理論上不會遞迴太深;純防禦
const MAX_DEPTH = 32

type Gap = { at: number; size: number }

// 把框投影到某一軸上,找最寬的空白帶。at = 空白帶的起點(前半段的右/下緣)
function widestGap(boxes: OrderBox[], vertical: boolean): Gap | null {
  const spans = boxes
    .map((b) => (vertical ? { s: b.y, e: b.y + b.height } : { s: b.x, e: b.x + b.width }))
    .sort((a, b) => a.s - b.s)
  let best: Gap | null = null
  let cur = spans[0].e
  for (let i = 1; i < spans.length; i++) {
    const sp = spans[i]
    const gap = sp.s - cur
    if (gap > MIN_GAP && (best === null || gap > best.size)) best = { at: cur, size: gap }
    if (sp.e > cur) cur = sp.e
  }
  return best
}

function flat(boxes: OrderBox[], out: string[]): void {
  const sorted = [...boxes].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x))
  for (const b of sorted) out.push(b.id)
}

function cut(boxes: OrderBox[], out: string[], depth: number): void {
  if (boxes.length === 0) return
  if (boxes.length === 1) {
    out.push(boxes[0].id)
    return
  }
  if (depth >= MAX_DEPTH) {
    flat(boxes, out)
    return
  }
  const v = widestGap(boxes, false)
  const h = widestGap(boxes, true)
  if (!v && !h) {
    flat(boxes, out)
    return
  }
  if (h && (!v || h.size >= v.size)) {
    cut(boxes.filter((b) => b.y + b.height <= h.at), out, depth + 1)
    cut(boxes.filter((b) => b.y + b.height > h.at), out, depth + 1)
  } else if (v) {
    cut(boxes.filter((b) => b.x + b.width <= v.at), out, depth + 1)
    cut(boxes.filter((b) => b.x + b.width > v.at), out, depth + 1)
  }
}

export function readingOrder(boxes: OrderBox[]): string[] {
  const out: string[] = []
  cut(boxes, out, 0)
  return out
}

// id → 名次。給排序當比較鍵用(名次小的先)
export function readingRank(boxes: OrderBox[]): Map<string, number> {
  const rank = new Map<string, number>()
  readingOrder(boxes).forEach((id, i) => rank.set(id, i))
  return rank
}
