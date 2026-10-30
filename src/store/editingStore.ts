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
  // 剛開的新卡:游標要落在「標題行末」而不是文件最末。
  // 新卡套模板之後,文件最末是原文 toggle 裡面那個空段落,游標掉進去
  // 會變成「開了新卡打字打進原文區」。同樣 consume-once。
  caretAtTitle: boolean
  setEditing: (id: string | null, point?: EnterPoint) => void
  setEditingNewCard: (id: string) => void
  consumeEnterPoint: () => EnterPoint | null
  consumeCaretAtTitle: () => boolean
}

export const useEditingStore = create<EditingState>((set, get) => ({
  editingCardId: null,
  enterPoint: null,
  caretAtTitle: false,
  setEditing: (id, point) =>
    set({
      editingCardId: id,
      enterPoint: id !== null ? (point ?? null) : null,
      caretAtTitle: false,
    }),
  setEditingNewCard: (id) =>
    set({ editingCardId: id, enterPoint: null, caretAtTitle: true }),
  consumeEnterPoint: () => {
    const p = get().enterPoint
    if (p !== null) set({ enterPoint: null })
    return p
  },
  consumeCaretAtTitle: () => {
    const v = get().caretAtTitle
    if (v) set({ caretAtTitle: false })
    return v
  },
}))

// ── 關窗 flush(H5)──
// 編輯中卡片的最新內容可能還停在 Slate 裡(5 秒 checkpoint 未到,store 是舊的),
// 關窗時得先逼它寫回 store,autosave 的 flushNow 才有東西可存。
// CardEditor mount 時把自己的 flushIfDirty 註冊進來,unmount 解除;
// closeGuard(onCloseRequested / beforeunload)呼叫 flushActiveEditor。
// 放 module 變數而非 zustand state:這是 callback 不是資料,不需要訂閱與重渲染。
let activeEditorFlush: (() => void) | null = null

export function registerActiveEditorFlush(flush: () => void): void {
  activeEditorFlush = flush
}

// 帶參數比對:切卡時若新 register 先於舊 cleanup,亂序也不會把新的清掉
export function unregisterActiveEditorFlush(flush: () => void): void {
  if (activeEditorFlush === flush) activeEditorFlush = null
}

export function flushActiveEditor(): void {
  activeEditorFlush?.()
}

// ── 往編輯中的卡片插字(2026-10-31 語音輸入)──
// 跟上面的 flush 同一個模式:CardEditor mount 時註冊,unmount 解除。
// 語音轉完的文字要落在「正在編輯那張卡的游標處」,而外面的工具列拿不到
// 那個 Slate editor 實例 —— 它是 CardEditor 的區域狀態,也只該有一個。
// 記下 cardId:卡片工具列上的麥克風要知道「現在開著的編輯器是不是我這張」
type ActiveInsert = { cardId: string; insert: (text: string) => void }
let activeEditorInsert: ActiveInsert | null = null

export function registerActiveEditorInsert(cardId: string, insert: (text: string) => void): void {
  activeEditorInsert = { cardId, insert }
}

export function unregisterActiveEditorInsert(insert: (text: string) => void): void {
  if (activeEditorInsert?.insert === insert) activeEditorInsert = null
}

export function activeEditorCardId(): string | null {
  return activeEditorInsert?.cardId ?? null
}

export function insertIntoActiveEditor(text: string): void {
  activeEditorInsert?.insert(text)
}
