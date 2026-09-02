import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import { fromKindOf, toKindOf } from '../link/linkStore'
import { useSectionStore } from '../section/sectionStore'
import { saveSingleFile } from './saveFile'
import { readingRank, type OrderBox } from './readingOrder'
import { stripSourceSections } from '../card/markdown/stripSource'

// 需求 2:把多選的卡片合併成「一個」檔案,順序照連結結構排。
// 使用情境:把一本書拆成卡片、寫完筆記後,一次匯出成 .md / .txt 貼進 Word 繼續編輯,
// 不用一張一張複製貼上。
//
// 2026-07-21 加章節層(多米核准):section 當章節 ——
// 選中卡先按「所在 section」分組成單位(散卡各自一個單位),單位之間用
// 「升格連線」排序(卡→section、section→section、跨單位的卡→卡都算單位間的邊),
// 章節內部再用同一套演算法排。section label 輸出成章節標題。

// ---- 通用排序核心 ----------------------------------------------------------
// 依有向邊排序任意節點(卡片層與單位層共用同一套規則):
//  - 起點 = 沒有被連入的節點(in-degree 0),照版面閱讀順序排
//  - 從起點順著邊做前序 DFS(像章節一路展開);分支照版面閱讀順序
//  - 環(找不到 in-degree 0):挑「出線−入線」最大的當起點,同分照版面閱讀順序
//  - 孤立節點(完全沒邊)一律排最後 —— 使用者排的敘事是連線鏈,
//    散卡就算位置比鏈的起點高,也不該搶到前面的編號
//
// 「照位置」原本是全域 y→x 排,白板排成多直行時會左右跳(2026-08-26 多米回報)。
// 現在換成 readingOrder 的 XY-cut:先切行、行內再由上往下,跟眼睛看的順序一致。
// 單行排列時 XY-cut 的結果就等於 y→x,所以舊行為完全沒變。
function orderByEdges(
  keys: string[],
  edges: { from: string; to: string }[],
  boxOf: (k: string) => OrderBox,
): string[] {
  const rank = readingRank(keys.map(boxOf))
  const byPos = (a: string, b: string): number =>
    (rank.get(a) ?? 0) - (rank.get(b) ?? 0)

  const inSet = new Set(keys)
  const out = new Map<string, string[]>()
  const indeg = new Map<string, number>()
  for (const k of keys) {
    out.set(k, [])
    indeg.set(k, 0)
  }
  for (const e of edges) {
    if (e.from === e.to) continue
    if (!inSet.has(e.from) || !inSet.has(e.to)) continue
    const arr = out.get(e.from)!
    if (!arr.includes(e.to)) {
      arr.push(e.to)
      indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1)
    }
  }

  const outdeg = (k: string): number => out.get(k)?.length ?? 0
  const hasLinks = (k: string): boolean => outdeg(k) + (indeg.get(k) ?? 0) > 0

  const roots = keys.filter((k) => (indeg.get(k) ?? 0) === 0 && hasLinks(k)).sort(byPos)
  const visited = new Set<string>()
  const order: string[] = []

  const dfs = (start: string): void => {
    const stack = [start]
    while (stack.length > 0) {
      const k = stack.pop()!
      if (visited.has(k)) continue
      visited.add(k)
      order.push(k)
      const children = (out.get(k) ?? []).filter((c) => !visited.has(c)).sort(byPos)
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i])
    }
  }
  for (const r of roots) dfs(r)

  // 環上的節點:挑分數最高的當起點繼續順連線走
  const score = (k: string): number => outdeg(k) - (indeg.get(k) ?? 0)
  for (;;) {
    let best: string | null = null
    for (const k of keys) {
      if (visited.has(k) || !hasLinks(k)) continue
      if (best === null || score(k) > score(best)) best = k
      else if (score(k) === score(best) && byPos(k, best) < 0) best = k
    }
    if (best === null) break
    dfs(best)
  }

  const isolated = keys.filter((k) => !visited.has(k)).sort(byPos)
  for (const k of isolated) order.push(k)

  return order
}

// ---- 卡片層排序(原始行為,單元測試鎖定) -----------------------------------
export function orderCardIdsByLinks(ids: string[]): string[] {
  const sel = new Set(ids)
  const placements = useCardStore.getState().placements
  const links = useLinkStore.getState().links

  const edges: { from: string; to: string }[] = []
  links.forEach((l) => {
    // 只看卡片↔卡片、兩端都被選中的邊(section 端點在單位層處理)
    if (fromKindOf(l) !== 'card' || toKindOf(l) !== 'card') return
    if (!sel.has(l.fromId) || !sel.has(l.toId)) return
    edges.push({ from: l.fromId, to: l.toId })
  })

  const boxOf = (id: string): OrderBox => {
    const p = placements.get(id)
    return { id, x: p?.x ?? 0, y: p?.y ?? 0, width: p?.width ?? 0, height: p?.height ?? 0 }
  }
  return orderByEdges(ids, edges, boxOf)
}

// ---- 章節層(section 當章節) ----------------------------------------------

export type ExportUnit = {
  // section 單位帶 sectionId + label;散卡單位 sectionId 為 null
  sectionId: string | null
  label: string | null
  cardIds: string[]
}

// 卡片(中心)落在哪個 section:多個含它時挑面積最小的(最內層),對齊
// sectionGeometry.cardsInSection 的中心點語意
function smallestSectionOf(cardId: string): string | null {
  const p = useCardStore.getState().placements.get(cardId)
  if (!p) return null
  const cx = p.x + p.width / 2
  const cy = p.y + p.height / 2
  let best: string | null = null
  let bestArea = Infinity
  useSectionStore.getState().sections.forEach((s) => {
    if (cx < s.x || cx > s.x + s.width || cy < s.y || cy > s.y + s.height) return
    const area = s.width * s.height
    if (area < bestArea) {
      bestArea = area
      best = s.id
    }
  })
  return best
}

// 兩層排序:選中卡 → 章節單位序列(每個單位內的卡也排好)
export function orderCardIdsAsChapters(ids: string[]): ExportUnit[] {
  const sel = new Set(ids)
  const placements = useCardStore.getState().placements
  const sections = useSectionStore.getState().sections
  const links = useLinkStore.getState().links

  // 分組:section 單位 key = 's:<id>';散卡單位 key = 'c:<id>'(每張散卡自成單位,
  // 讓散卡之間的排序行為跟原始演算法一致)
  const unitOfCard = new Map<string, string>()
  const memberIds = new Map<string, string[]>() // unit key -> card ids
  for (const id of ids) {
    const secId = smallestSectionOf(id)
    const key = secId ? `s:${secId}` : `c:${id}`
    unitOfCard.set(id, key)
    const arr = memberIds.get(key)
    if (arr) arr.push(id)
    else memberIds.set(key, [id])
  }
  const unitKeys = Array.from(memberIds.keys())

  // 沒有任何卡落在 section 內 → 退化成原始平面排序(零行為差異)
  if (unitKeys.every((k) => k.startsWith('c:'))) {
    return [{ sectionId: null, label: null, cardIds: orderCardIdsByLinks(ids) }]
  }

  // 端點 → 單位 key。section 端點只認「有選中卡在裡面」的 section(空章節不參與);
  // 卡片端點只認被選中的卡
  const unitOfEnd = (id: string, kind: 'card' | 'section'): string | null => {
    if (kind === 'card') return sel.has(id) ? (unitOfCard.get(id) ?? null) : null
    return memberIds.has(`s:${id}`) ? `s:${id}` : null
  }

  // 升格連線成單位間的邊(同單位內的邊在這層自然變 self-edge 被丟掉)
  const edges: { from: string; to: string }[] = []
  links.forEach((l) => {
    const from = unitOfEnd(l.fromId, fromKindOf(l))
    const to = unitOfEnd(l.toId, toKindOf(l))
    if (!from || !to || from === to) return
    edges.push({ from, to })
  })

  // 單位位置:section 用整個框;散卡單位用卡的框
  const boxOf = (key: string): OrderBox => {
    if (key.startsWith('s:')) {
      const sec = sections.get(key.slice(2))
      return {
        id: key,
        x: sec?.x ?? 0, y: sec?.y ?? 0,
        width: sec?.width ?? 0, height: sec?.height ?? 0,
      }
    }
    const p = placements.get(key.slice(2))
    return {
      id: key,
      x: p?.x ?? 0, y: p?.y ?? 0,
      width: p?.width ?? 0, height: p?.height ?? 0,
    }
  }

  const orderedKeys = orderByEdges(unitKeys, edges, boxOf)

  // 章節內部:同一套演算法排成員(卡↔卡連線 → 位置)
  return orderedKeys.map((key) => {
    const members = memberIds.get(key) ?? []
    if (key.startsWith('s:')) {
      const sec = sections.get(key.slice(2))
      return {
        sectionId: key.slice(2),
        label: sec?.label || '未命名 Section',
        cardIds: orderCardIdsByLinks(members),
      }
    }
    return { sectionId: null, label: null, cardIds: members }
  })
}

// ---- 內容組裝 --------------------------------------------------------------

// 從卡片 md 抓「標題」=第一行非空白文字(去掉開頭的 markdown #),其餘當正文。
// 為什麼把第一行抽出來當標題:使用者選「各加一個標題」,讓合併檔回頭對照得出是哪張卡;
// 抽出後正文不重複那一行,避免「## 標題」下面又出現一模一樣的一行。
function titleAndBody(md: string): { title: string; body: string } {
  const lines = md.split('\n')
  let i = 0
  while (i < lines.length && lines[i].trim() === '') i++
  if (i >= lines.length) return { title: '(空白卡片)', body: '' }
  const title = lines[i].replace(/^#{1,6}\s*/, '').trim() || '(無標題)'
  const body = [...lines.slice(0, i), ...lines.slice(i + 1)].join('\n').trim()
  return { title, body }
}

export type CombineOptions = {
  // true = 剝掉每張卡的原文區(收在 toggle 裡的那半)+ 分隔線,只留自己寫的筆記
  stripSource?: boolean
}

export function buildCombined(
  orderedIds: string[],
  format: 'md' | 'txt',
  opts: CombineOptions = {},
): string {
  return buildCombinedUnits([{ sectionId: null, label: null, cardIds: orderedIds }], format, opts)
}

// 章節版組裝:section label 當章節標題(md 用 #,卡片標題降一級用 ##;
// txt 用【label】),流水號跨章節連續(維持「第幾張卡」的語意)
export function buildCombinedUnits(
  units: ExportUnit[],
  format: 'md' | 'txt',
  opts: CombineOptions = {},
): string {
  const cards = useCardStore.getState().cards
  const hasChapters = units.some((u) => u.sectionId !== null)
  const parts: string[] = []
  let n = 0
  for (const u of units) {
    if (u.label !== null) {
      parts.push(format === 'md' ? `# ${u.label}` : `【${u.label}】`)
    }
    for (const id of u.cardIds) {
      const c = cards.get(id)
      if (!c) continue
      n++
      const md = opts.stripSource ? stripSourceSections(c.md) : c.md
      const { title, body } = titleAndBody(md)
      const numbered = `${n}. ${title}`
      if (format === 'md') {
        // 有章節時卡片標題降一級(## );沒章節維持原本的 #(舊行為,測試鎖定)
        const h = hasChapters ? '##' : '#'
        parts.push(body ? `${h} ${numbered}\n\n${body}` : `${h} ${numbered}`)
      } else {
        parts.push(body ? `${numbered}\n\n${body}` : numbered)
      }
    }
  }
  return parts.join('\n\n')
}

// ---- 對外入口 --------------------------------------------------------------

// 複製選中卡片合併內容到剪貼簿(貼進 Word 的主流程)。
// 固定用 txt 格式:Word 不認 # 標記,貼 md 反而多出井字號要手動清。
// 固定剝掉原文區(2026-08-26 多米需求):貼進 Word 的是成稿素材,原文是查證用的,
// 要連原文一起帶走請改用「匯出合併檔」。
export async function copyCombinedCards(
  ids: string[],
): Promise<{ ok: boolean; count: number; reason?: string }> {
  if (ids.length === 0) return { ok: false, count: 0, reason: '沒有選取卡片' }
  const units = orderCardIdsAsChapters(ids)
  const content = buildCombinedUnits(units, 'txt', { stripSource: true })
  const count = units.reduce((acc, u) => acc + u.cardIds.length, 0)
  try {
    await navigator.clipboard.writeText(content)
    return { ok: true, count }
  } catch (err) {
    return {
      ok: false,
      count: 0,
      reason: err instanceof Error ? err.message : String(err),
    }
  }
}

// 匯出選中卡片合併檔。format 由 UI 先問使用者(.md / .txt)。
// 存檔走 saveSingleFile:桌面版由 Rust 端開對話框直接寫檔(dialogs.rs,路徑不經 webview;
// 舊版用 writeTextFile 寫使用者選的路徑會被收窄的 fs scope 擋掉丟錯 → 表面上「沒反應」)。
export async function exportCombinedCards(
  ids: string[],
  format: 'md' | 'txt',
): Promise<{ ok: boolean; count: number; reason?: string }> {
  if (ids.length === 0) return { ok: false, count: 0, reason: '沒有選取卡片' }
  const units = orderCardIdsAsChapters(ids)
  const content = buildCombinedUnits(units, format)
  const count = units.reduce((acc, u) => acc + u.cardIds.length, 0)
  const defaultName = `卡片合併-${new Date().toISOString().slice(0, 10)}.${format}`
  const mime = format === 'md' ? 'text/markdown' : 'text/plain'
  const filterName = format === 'md' ? 'Markdown' : '純文字'

  const r = await saveSingleFile(content, defaultName, [{ name: filterName, extensions: [format] }], mime)
  return r.ok ? { ok: true, count } : { ok: false, count: 0, reason: r.reason }
}
