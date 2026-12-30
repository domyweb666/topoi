import { useCardStore, type Card, type CardPlacement } from '../store/cardStore'
import { useLinkStore, type Link } from '../link/linkStore'
import { useSectionStore, type Section } from '../section/sectionStore'
import { generateWelcomeData } from '../app/fakeData'

// 「這台有沒有改過」的內容指紋,以及同步用的整庫快照來源。
// 直接拿 store 裡的 Map:都是不可變更新,抓住參考就等於抓住那一刻的完整內容,
// 不必回頭讀幾千個檔,也不會讀到存檔寫到一半的狀態。

export type Library = {
  cards: Map<string, Card>
  placements: Map<string, CardPlacement>
  links: Map<string, Link>
  sections: Map<string, Section>
}

export function currentLibrary(): Library {
  const { cards, placements } = useCardStore.getState()
  return {
    cards,
    placements,
    links: useLinkStore.getState().links,
    sections: useSectionStore.getState().sections,
  }
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function byId<T>(map: Map<string, T>): [string, T][] {
  return [...map].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}

function lines(lib: Library): string {
  const out: string[] = []
  for (const [id, c] of byId(lib.cards)) {
    // updatedAt 不算:內容沒變就不是使用者的改動。
    // md 開頭的換行不算:卡片檔讀回來會少一個(cardFileCodec),不是使用者刪的
    out.push(JSON.stringify(['c', id, c.md.replace(/^\n+/, ''), c.luhmannId ?? '', c.metadata ?? {}]))
  }
  for (const [id, p] of byId(lib.placements)) {
    // 自動貼合的卡高不算:卡片光是被畫出來就會重量一次高度,兩台字型不同量出來也不同,
    // 算進去的話打開看一眼就會被當成改過,輪流用會一直誤報衝突。手動拉的高度才算
    const manual = lib.cards.get(id)?.metadata?.manualHeight === true
    out.push(JSON.stringify(['p', id, manual ? p : { ...p, height: 0 }]))
  }
  for (const [, l] of byId(lib.links)) out.push(JSON.stringify(['l', l]))
  for (const [, s] of byId(lib.sections)) out.push(JSON.stringify(['s', s]))
  return out.join('\n')
}

let cached: { lib: Library; fp: string } | null = null

// 背景每分鐘問一次:四個 Map 都沒換過就不重算
export async function fingerprint(lib: Library): Promise<string> {
  if (
    cached &&
    cached.lib.cards === lib.cards &&
    cached.lib.placements === lib.placements &&
    cached.lib.links === lib.links &&
    cached.lib.sections === lib.sections
  ) {
    return cached.fp
  }
  const fp = await sha256Hex(lines(lib))
  cached = { lib, fp }
  return fp
}

// 新電腦第一次打開會先放四張歡迎卡。只有這幾張、內容沒動過,就當成空的,直接載入另一台的即可
export function isEmptyLibrary(lib: Library): boolean {
  if (lib.cards.size === 0) return true
  const welcome = new Set(generateWelcomeData().cards.map((c) => c.md))
  return lib.cards.size <= welcome.size && [...lib.cards.values()].every((c) => welcome.has(c.md))
}
