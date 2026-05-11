import type { CardboxElement } from '../markdown'

// 為什麼:numbered-list-item 序號每次 render 都呼叫 computeNumberedIndex 是 O(n)。
// 一張卡有 N 個 numbered → 每次按鍵就 N×n 次掃描。
// editor.children 在 Slate 內部 mutation 後會換新 reference,所以 WeakMap key 用它,
// 同一棵 children 就只算一次(整張卡所有 numbered index 一起算完快取)。
const cache = new WeakMap<readonly CardboxElement[], Map<number, number>>()

export function getNumberedIndex(
  blocks: readonly CardboxElement[],
  idx: number,
  compute: (blocks: readonly CardboxElement[], idx: number) => number,
): number {
  let table = cache.get(blocks)
  if (!table) {
    table = new Map<number, number>()
    cache.set(blocks, table)
  }
  let n = table.get(idx)
  if (n === undefined) {
    n = compute(blocks, idx)
    table.set(idx, n)
  }
  return n
}
