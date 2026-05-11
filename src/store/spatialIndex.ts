import RBush from 'rbush'
import type { Bounds } from '../canvas/Viewport'
import type { CardPlacement } from './cardStore'
import { useCardStore } from './cardStore'

type Item = { minX: number; minY: number; maxX: number; maxY: number; cardId: string }

class CardIndex extends RBush<Item> {}

const tree = new CardIndex()
let lastSnapshot: Map<string, CardPlacement> | null = null

function toItem(p: CardPlacement): Item {
  return {
    minX: p.x,
    minY: p.y,
    maxX: p.x + p.width,
    maxY: p.y + p.height,
    cardId: p.cardId,
  }
}

// rbush.remove 需要 equalsFn 才能配對到「新建立的相同 cardId」item
// 預設用 === 比較會失敗(每次都是新 obj)
const itemsEqual = (a: Item, b: Item): boolean => a.cardId === b.cardId

function rebuildAll(placements: Map<string, CardPlacement>): void {
  tree.clear()
  tree.load(Array.from(placements.values(), toItem))
}

// 2026-05-11 多米:1000 張卡時拖一張會頓,根因是 movePlacement 一動就 rebuildAll
// (5-10ms × 60Hz)。改增量:只 remove 舊 item + insert 新 item,O(log n)。
//
// 1000 張下單卡拖曳:full rebuild ~5ms → incremental ~0.1ms
function applyDiff(newMap: Map<string, CardPlacement>, oldMap: Map<string, CardPlacement>): void {
  // 變更 / 新增:placement ref 不同 → remove 舊 + insert 新
  for (const [id, p] of newMap) {
    const oldP = oldMap.get(id)
    if (oldP === p) continue
    if (oldP) tree.remove(toItem(oldP), itemsEqual)
    tree.insert(toItem(p))
  }
  // 刪除:old 有 new 沒
  for (const [id, oldP] of oldMap) {
    if (!newMap.has(id)) tree.remove(toItem(oldP), itemsEqual)
  }
}

useCardStore.subscribe((state) => {
  const newMap = state.placements
  if (newMap === lastSnapshot) return
  if (lastSnapshot === null) {
    rebuildAll(newMap)
  } else {
    applyDiff(newMap, lastSnapshot)
  }
  lastSnapshot = newMap
})

// 初次建索引
rebuildAll(useCardStore.getState().placements)
lastSnapshot = useCardStore.getState().placements

export function queryBounds(b: Bounds): string[] {
  return tree.search(b).map((it) => it.cardId)
}
