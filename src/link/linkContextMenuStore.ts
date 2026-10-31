import { create } from 'zustand'
import type { Link } from './linkStore'

// 反轉方向:同一個 id,from / to(含端點種類)對調
export function reverseLink(link: Link): Link {
  return {
    ...link,
    fromId: link.toId,
    toId: link.fromId,
    fromKind: link.toKind,
    toKind: link.fromKind,
  }
}

// 連線右鍵選單暫態(2026-11-01 D6)。以前連線上按右鍵什麼都不會發生:
// InfiniteCanvas 把 [data-link] 排除在白板右鍵外,LinkRenderer 自己又沒接
type State = {
  linkId: string | null
  screenX: number
  screenY: number
  show: (linkId: string, screenX: number, screenY: number) => void
  close: () => void
}

export const useLinkContextMenu = create<State>((set) => ({
  linkId: null,
  screenX: 0,
  screenY: 0,
  show: (linkId, screenX, screenY) => set({ linkId, screenX, screenY }),
  close: () => set((s) => (s.linkId === null ? s : { linkId: null })),
}))
