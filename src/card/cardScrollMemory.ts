// Per-card scroll position memory(2026-05-11 多米要求方案 B)
// 編輯模式 cardbox-card-editor 的 scrollTop 在進預覽時記下,
// 預覽模式 MarkdownView 用 translateY(-N) 推上去,讓使用者看到剛才在編輯到的那段。
// 預覽本身仍 overflow:hidden 不能捲(下方溢出被裁掉,但使用者不會被「跳回最上面」嚇到)。
//
// 為什麼用 module 級 Map 而不是 zustand store:
//   - 不需要 React re-render 當 source(只在 mount 時讀一次)
//   - 不需要持久化(關 app 後重置可接受,目的只是同 session 體驗連續)

const scrolls = new Map<string, number>()

export function saveCardScroll(cardId: string, scrollTop: number): void {
  if (scrollTop <= 0) {
    scrolls.delete(cardId)
    return
  }
  scrolls.set(cardId, scrollTop)
}

export function getCardScroll(cardId: string): number {
  return scrolls.get(cardId) ?? 0
}
