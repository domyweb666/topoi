import { create } from 'zustand'

// 「目前選中的 link」暫態,for 鍵盤刪除 / 視覺強調
type State = {
  selectedLinkId: string | null
  select: (id: string | null) => void
}

export const useLinkSelection = create<State>((set) => ({
  selectedLinkId: null,
  select: (id) => set({ selectedLinkId: id }),
}))
