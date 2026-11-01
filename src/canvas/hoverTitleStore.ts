import { create } from 'zustand'

// 懸停提示(2026-11-01,第 4 期):游標停在一張窄到標題只剩一兩個字或沒畫標題的卡上,顯示完整標題。
// useCanvasTierPointer 的 hover 命中查詢 set 這裡,HoverTitle 畫出來(2026-11-02 結構層拿掉後只剩這個用途)。
// x / y 是游標在畫布容器裡的螢幕座標
type State = {
  id: string | null
  x: number
  y: number
  set: (id: string | null, x?: number, y?: number) => void
}

export const useHoverTitle = create<State>((set) => ({
  id: null,
  x: 0,
  y: 0,
  set: (id, x = 0, y = 0) =>
    set((s) => {
      if (id === null) return s.id === null ? s : { id: null }
      if (s.id === id && s.x === x && s.y === y) return s
      return { id, x, y }
    }),
}))
