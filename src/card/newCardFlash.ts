import { create } from 'zustand'

// 剛建出來的卡要「彈」一下進場(2026-11-01,docs/feel-audit-2026-10-31.md E5)。
// 建卡的入口不只一個(右鍵 / 工具列、從卡片庫拖進來、框選文字拖出去、Ctrl+D),
// 各自呼叫 flash(ids);CardView 只訂閱自己在不在集合裡,動畫跑完就 done。
// 動畫沒跑完卡就被 unmount(鏡頭飛走)的話集合會留著 id,1 秒後自己清掉,免得之後再 mount 又彈一次。
type State = {
  ids: Set<string>
  flash: (ids: Iterable<string>) => void
  done: (id: string) => void
}

const CLEANUP_MS = 1000

export const useNewCardFlash = create<State>((set, get) => ({
  ids: new Set(),
  flash: (ids) => {
    const list = Array.from(ids)
    if (list.length === 0) return
    set((s) => {
      const next = new Set(s.ids)
      for (const id of list) next.add(id)
      return { ids: next }
    })
    // 全域 setTimeout 而非 window.setTimeout:dragOutCard 的單元測試在 node 環境跑,沒有 window
    setTimeout(() => {
      for (const id of list) get().done(id)
    }, CLEANUP_MS)
  },
  done: (id) =>
    set((s) => {
      if (!s.ids.has(id)) return s
      const next = new Set(s.ids)
      next.delete(id)
      return { ids: next }
    }),
}))
