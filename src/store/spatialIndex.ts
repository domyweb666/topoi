import RBush from 'rbush'
import type { Bounds } from '../canvas/Viewport'
import type { Card } from './cardStore'
import { useCardStore } from './cardStore'

type Item = { minX: number; minY: number; maxX: number; maxY: number; id: string }

class CardIndex extends RBush<Item> {}

const tree = new CardIndex()
let lastSnapshot: Map<string, Card> | null = null

function toItem(c: Card): Item {
  return {
    minX: c.x,
    minY: c.y,
    maxX: c.x + c.width,
    maxY: c.y + c.height,
    id: c.id,
  }
}

// rbush 是 cardStore 的衍生 cache,不是 source of truth
// cardStore 變動時整顆重建。5000 張的 bulk load 約 1ms 等級,夠快
function rebuild(cards: Map<string, Card>) {
  tree.clear()
  tree.load(Array.from(cards.values(), toItem))
  lastSnapshot = cards
}

useCardStore.subscribe((state) => {
  if (state.cards !== lastSnapshot) rebuild(state.cards)
})

// 初次建索引
rebuild(useCardStore.getState().cards)

export function queryBounds(b: Bounds): string[] {
  return tree.search(b).map((it) => it.id)
}
