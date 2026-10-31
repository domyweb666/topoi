import { useCardStore } from '../store/cardStore'

// 放手時把卡片座標取整(2026-11-01,docs/feel-audit-2026-10-31.md C2)。
// 拖曳、吸附、置中對齊都會留下 .5 這類小數位置;zoom 1 時世界層走整數平移
// (useWorldTransform),卡片自己的 left / top 一有小數,這張卡的字就比旁邊那張糊。
// 只在互動結束時呼叫一次;拖曳中間每幀照舊用小數,不然吸附會一格一格跳。
export function roundPlacements(ids: Iterable<string>): void {
  const placements = useCardStore.getState().placements
  const moves: { id: string; x: number; y: number }[] = []
  for (const id of ids) {
    const p = placements.get(id)
    if (!p) continue
    const x = Math.round(p.x)
    const y = Math.round(p.y)
    if (x !== p.x || y !== p.y) moves.push({ id, x, y })
  }
  if (moves.length > 0) useCardStore.getState().moveManyTo(moves)
}
