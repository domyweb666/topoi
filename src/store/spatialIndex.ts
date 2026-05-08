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

// rbush 是 placements 的衍生 cache,不是 source of truth
// placements Map ref 變動時整顆重建。5000 張的 bulk load 約 3ms,夠快
function rebuild(placements: Map<string, CardPlacement>) {
  tree.clear()
  tree.load(Array.from(placements.values(), toItem))
  lastSnapshot = placements
}

useCardStore.subscribe((state) => {
  if (state.placements !== lastSnapshot) rebuild(state.placements)
})

// 初次建索引
rebuild(useCardStore.getState().placements)

export function queryBounds(b: Bounds): string[] {
  return tree.search(b).map((it) => it.cardId)
}
