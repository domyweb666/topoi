import { create } from 'zustand'

// 卡片最後互動順序:剛碰過(pointerdown / 進編輯 / resize)的卡片,
// 即使現在已經沒在編輯,也維持比其他卡高的 z-index,確保它疊在最上面。
//
// 設計:Map<cardId, number>,bringToFront 把計數器自增後寫進去。
// 沒被碰過的卡 z = 0;最新動過的最大。讀的時候 O(1)。
//
// 為什麼不用 array 維護順序:n 張卡互動 n 次 = O(n²) 操作;
// 計數器寫死遞增 + Map 是 O(1)。
//
// 計數器溢位:JS Number safe integer 是 2^53,每秒互動 1000 次也要 28 萬年才到上限,不擔心。

interface State {
  order: Map<string, number>
  counter: number
  bringToFront: (cardId: string) => void
  getZ: (cardId: string) => number
  reset: () => void
}

export const useCardZOrderStore = create<State>((set, get) => ({
  order: new Map(),
  counter: 0,
  bringToFront: (cardId) =>
    set((s) => {
      const next = s.counter + 1
      // 為什麼 new Map:Zustand shallow 比對需要新 reference;
      // 訂閱單一 cardId 的 component 不會因為其他卡 bringToFront 受影響(因為它讀 getZ 而非整個 Map)
      const order = new Map(s.order)
      order.set(cardId, next)
      return { order, counter: next }
    }),
  getZ: (cardId) => get().order.get(cardId) ?? 0,
  reset: () => set({ order: new Map(), counter: 0 }),
}))
