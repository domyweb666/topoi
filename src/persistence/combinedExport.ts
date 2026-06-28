import { useCardStore } from '../store/cardStore'
import { useLinkStore } from '../link/linkStore'
import { isTauri } from './tauriEnv'

// 需求 2:把多選的卡片合併成「一個」檔案,順序照連結結構排。
// 使用情境:把一本書拆成卡片、寫完筆記後,一次匯出成 .md / .txt 貼進 Word 繼續編輯,
// 不用一張一張複製貼上。

// 依連結結構排序選中的卡片:
//  - 只看「兩端都在選取集合內」的連結,當作排序用的有向邊(from → to)
//  - 起點 = 選取集合裡沒有被其它選中卡連入的卡(in-degree 0)
//  - 從起點順著連結方向做前序 DFS(像章節一路展開);多個起點 / 分支用畫布位置 y→x 排序
//  - 有環、孤立、或走訪不到的卡,最後按畫布位置補在後面
export function orderCardIdsByLinks(ids: string[]): string[] {
  const sel = new Set(ids)
  const placements = useCardStore.getState().placements
  const links = useLinkStore.getState().links

  const byPos = (a: string, b: string): number => {
    const pa = placements.get(a)
    const pb = placements.get(b)
    const ay = pa?.y ?? 0
    const by = pb?.y ?? 0
    if (ay !== by) return ay - by
    return (pa?.x ?? 0) - (pb?.x ?? 0)
  }

  // 子圖鄰接表 + in-degree(只算選取集合內的邊)
  const out = new Map<string, string[]>()
  const indeg = new Map<string, number>()
  for (const id of ids) {
    out.set(id, [])
    indeg.set(id, 0)
  }
  links.forEach((l) => {
    if (l.fromId === l.toId) return
    if (!sel.has(l.fromId) || !sel.has(l.toId)) return
    const arr = out.get(l.fromId)!
    if (!arr.includes(l.toId)) {
      arr.push(l.toId)
      indeg.set(l.toId, (indeg.get(l.toId) ?? 0) + 1)
    }
  })

  const roots = ids.filter((id) => (indeg.get(id) ?? 0) === 0).sort(byPos)
  const visited = new Set<string>()
  const order: string[] = []

  // 前序 DFS(顯式 stack):children 依 byPos,push 反序讓走訪順序維持 byPos
  const dfs = (start: string): void => {
    const stack = [start]
    while (stack.length > 0) {
      const id = stack.pop()!
      if (visited.has(id)) continue
      visited.add(id)
      order.push(id)
      const children = (out.get(id) ?? []).filter((c) => !visited.has(c)).sort(byPos)
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i])
    }
  }
  for (const r of roots) dfs(r)

  // 補上環 / 孤立 / 走訪不到的卡
  const rest = ids.filter((id) => !visited.has(id)).sort(byPos)
  for (const id of rest) order.push(id)

  return order
}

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

export function buildCombined(orderedIds: string[], format: 'md' | 'txt'): string {
  const cards = useCardStore.getState().cards
  const parts: string[] = []
  // 標題前加流水號(1. 2. 3. …),讓合併檔一眼看出筆記斷點在哪、是第幾張卡。
  // 序號只算「真的有輸出」的卡(跳過找不到的 id),所以用 n 自己遞增而非 index。
  let n = 0
  for (const id of orderedIds) {
    const c = cards.get(id)
    if (!c) continue
    n++
    const { title, body } = titleAndBody(c.md)
    const numbered = `${n}. ${title}`
    if (format === 'md') {
      parts.push(body ? `# ${numbered}\n\n${body}` : `# ${numbered}`)
    } else {
      parts.push(body ? `${numbered}\n\n${body}` : numbered)
    }
  }
  return parts.join('\n\n')
}

function downloadText(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
}

// 匯出選中卡片合併檔。format 由 UI 先問使用者(.md / .txt)。
export async function exportCombinedCards(
  ids: string[],
  format: 'md' | 'txt',
): Promise<{ ok: boolean; count: number; reason?: string }> {
  if (ids.length === 0) return { ok: false, count: 0, reason: '沒有選取卡片' }
  const ordered = orderCardIdsByLinks(ids)
  const content = buildCombined(ordered, format)
  const defaultName = `卡片合併-${new Date().toISOString().slice(0, 10)}.${format}`
  const mime = format === 'md' ? 'text/markdown' : 'text/plain'

  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog')
    const { writeTextFile } = await import('@tauri-apps/plugin-fs')
    const path = await save({
      defaultPath: defaultName,
      filters: [
        { name: format === 'md' ? 'Markdown' : '純文字', extensions: [format] },
      ],
    })
    if (!path) return { ok: false, count: 0, reason: '已取消' }
    await writeTextFile(path, content)
    return { ok: true, count: ordered.length }
  }

  // 非 Tauri(瀏覽器):直接下載
  downloadText(content, defaultName, mime)
  return { ok: true, count: ordered.length }
}
