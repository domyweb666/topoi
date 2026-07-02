import { create } from 'zustand'

// 全域唯一的編輯中卡片 ID(CLAUDE.md §3.2 鐵則)
// 同一時間只能有一張卡片掛 Slate,這個 store 是判斷依據

// 進編輯當下的點擊座標(screen px)。CardEditor 掛載後用它把游標放到
// 使用者點的那個字上(Heptabase 手感),用完即清(consume-once),
// 避免之後別的入口(搜尋、全螢幕)誤用過期座標。
type EnterPoint = { x: number; y: number }

type EditingState = {
  editingCardId: string | null
  enterPoint: EnterPoint | null
  setEditing: (id: string | null, point?: EnterPoint) => void
  consumeEnterPoint: () => EnterPoint | null
}

export const useEditingStore = create<EditingState>((set, get) => ({
  editingCardId: null,
  enterPoint: null,
  setEditing: (id, point) =>
    set({ editingCardId: id, enterPoint: id !== null ? (point ?? null) : null }),
  consumeEnterPoint: () => {
    const p = get().enterPoint
    if (p !== null) set({ enterPoint: null })
    return p
  },
}))
