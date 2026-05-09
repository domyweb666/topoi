import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'

// 移除檔名不合法字元(Windows / macOS / Linux 都安全)
function sanitizeFilename(s: string): string {
  // 移除 < > : " / \ | ? * 與控制字元(這些是 OS 真的會拒絕的)
  // eslint-disable-next-line no-control-regex
  let cleaned = s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
  // 空白壓成底線
  cleaned = cleaned.replace(/\s+/g, '_')
  // 頭尾的點 / 底線 / 空白會讓 OS 困擾,去掉
  cleaned = cleaned.replace(/^[._\s]+|[._\s]+$/g, '')
  return cleaned.slice(0, 80)
}

function makeFilename(card: Card): string {
  if (card.luhmannId) {
    const s = sanitizeFilename(card.luhmannId)
    if (s.length > 0) return `${s}.md`
  }
  const firstLine = card.md.split('\n')[0]?.trim() ?? ''
  const idShort = card.id.slice(0, 8)
  const titlePart = sanitizeFilename(firstLine)
  if (titlePart.length > 0) return `${titlePart}-${idShort}.md`
  return `${idShort}.md`
}

// 匯出全部卡片成 .md 檔。
// 優先用 File System Access API 直接寫入使用者選的資料夾(Chrome / Edge),
// fallback 下載 zip(Firefox / Safari)
export async function exportAllCardsAsMarkdown(): Promise<{
  ok: boolean
  count: number
  reason?: string
}> {
  const cards = Array.from(useCardStore.getState().cards.values())
  if (cards.length === 0) {
    return { ok: false, count: 0, reason: '沒有卡片可匯出' }
  }

  // 防同名衝突:同名會加 -2, -3...
  const used = new Set<string>()
  const finalName = (raw: string): string => {
    if (!used.has(raw)) {
      used.add(raw)
      return raw
    }
    const dot = raw.lastIndexOf('.')
    const stem = dot === -1 ? raw : raw.slice(0, dot)
    const ext = dot === -1 ? '' : raw.slice(dot)
    let n = 2
    let candidate = `${stem}-${n}${ext}`
    while (used.has(candidate)) {
      n++
      candidate = `${stem}-${n}${ext}`
    }
    used.add(candidate)
    return candidate
  }

  // File System Access API 路徑
  const w = window as Window & {
    showDirectoryPicker?: (opts?: {
      mode?: 'read' | 'readwrite'
    }) => Promise<FileSystemDirectoryHandle>
  }
  if (typeof w.showDirectoryPicker === 'function') {
    try {
      const dirHandle = await w.showDirectoryPicker({ mode: 'readwrite' })
      for (const card of cards) {
        const name = finalName(makeFilename(card))
        const fileHandle = await dirHandle.getFileHandle(name, { create: true })
        const writable = await fileHandle.createWritable()
        await writable.write(card.md)
        await writable.close()
      }
      return { ok: true, count: cards.length }
    } catch (err) {
      const e = err as Error
      if (e.name === 'AbortError') {
        return { ok: false, count: 0, reason: '已取消' }
      }
      console.warn('[export] showDirectoryPicker 失敗,改下載 zip', err)
    }
  }

  // Zip 下載 fallback — JSZip 走 lazy import,主 bundle 不背它的 ~30KB
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const card of cards) {
    zip.file(finalName(makeFilename(card)), card.md)
  }
  const blob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = `cardbox-${new Date().toISOString().slice(0, 10)}.zip`
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
  return { ok: true, count: cards.length }
}

// 把單張卡片在隱藏 DOM 渲染成跟畫布上同款的視覺,for html-to-image 截圖
function renderCardOffscreen(card: Card, placement: CardPlacement): HTMLDivElement {
  const div = document.createElement('div')
  div.className = 'cardbox-card cardbox-card-export'
  // 用畫布上一樣的尺寸 + 樣式;left -9999 讓它不可見但仍排版
  div.style.cssText = [
    'position: fixed',
    'left: -9999px',
    'top: 0',
    `width: ${placement.width}px`,
    `min-height: ${placement.height}px`,
    'background: #ffffff',
    'border: 0.5px solid #e8e8ed',
    'border-radius: 10px',
    'padding: 16px 18px',
    'font-size: 14px',
    'line-height: 1.7',
    'color: #3a3a45',
    "font-family: 'Inter','Noto Sans TC',-apple-system,BlinkMacSystemFont,sans-serif",
    'box-shadow: 0 1px 2px rgba(15,15,30,.04), 0 8px 24px -12px rgba(15,15,30,.08)',
    'box-sizing: border-box',
    'white-space: pre-wrap',
    'word-break: break-word',
  ].join(';')
  div.textContent = card.md
  document.body.appendChild(div)
  return div
}

function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function pickFilename(card: Card): string {
  if (card.luhmannId) {
    const s = sanitizeFilename(card.luhmannId)
    if (s) return s
  }
  const firstLine = card.md.split('\n')[0]?.trim() ?? ''
  const idShort = card.id.slice(0, 8)
  const titlePart = sanitizeFilename(firstLine)
  return titlePart.length > 0 ? `${titlePart}-${idShort}` : idShort
}

// 匯出選定卡片(或全部)為 PNG。單張 → 直接下載一張 PNG;多張 → zip
export async function exportCardsAsPng(
  cardIds: string[] | null,
): Promise<{ ok: boolean; count: number; reason?: string }> {
  const state = useCardStore.getState()
  const targets: { card: Card; placement: CardPlacement }[] = []
  const ids = cardIds ?? Array.from(state.cards.keys())
  for (const id of ids) {
    const c = state.cards.get(id)
    const p = state.placements.get(id)
    if (c && p) targets.push({ card: c, placement: p })
  }
  if (targets.length === 0) return { ok: false, count: 0, reason: '沒有卡片可匯出' }

  const { toPng } = await import('html-to-image')

  if (targets.length === 1) {
    const { card, placement } = targets[0]
    const div = renderCardOffscreen(card, placement)
    try {
      const dataUrl = await toPng(div, { pixelRatio: 2, backgroundColor: '#ffffff' })
      downloadDataUrl(dataUrl, `${pickFilename(card)}.png`)
    } finally {
      div.remove()
    }
    return { ok: true, count: 1 }
  }

  // 多張 → zip
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const used = new Set<string>()
  for (const { card, placement } of targets) {
    const div = renderCardOffscreen(card, placement)
    try {
      const dataUrl = await toPng(div, { pixelRatio: 2, backgroundColor: '#ffffff' })
      let name = `${pickFilename(card)}.png`
      while (used.has(name)) {
        const dot = name.lastIndexOf('.')
        const stem = name.slice(0, dot)
        const ext = name.slice(dot)
        let n = 2
        let candidate = `${stem}-${n}${ext}`
        while (used.has(candidate)) {
          n++
          candidate = `${stem}-${n}${ext}`
        }
        name = candidate
      }
      used.add(name)
      // 從 dataUrl 切出 base64 → JSZip
      const base64 = dataUrl.replace(/^data:image\/png;base64,/, '')
      zip.file(name, base64, { base64: true })
    } finally {
      div.remove()
    }
  }
  const blob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(blob)
  try {
    downloadDataUrl(url, `cardbox-png-${new Date().toISOString().slice(0, 10)}.zip`)
  } finally {
    URL.revokeObjectURL(url)
  }
  return { ok: true, count: targets.length }
}

// 匯出選定卡片(或全部)為 PDF,每張卡一頁
export async function exportCardsAsPdf(
  cardIds: string[] | null,
): Promise<{ ok: boolean; count: number; reason?: string }> {
  const state = useCardStore.getState()
  const targets: { card: Card; placement: CardPlacement }[] = []
  const ids = cardIds ?? Array.from(state.cards.keys())
  for (const id of ids) {
    const c = state.cards.get(id)
    const p = state.placements.get(id)
    if (c && p) targets.push({ card: c, placement: p })
  }
  if (targets.length === 0) return { ok: false, count: 0, reason: '沒有卡片可匯出' }

  const { toPng } = await import('html-to-image')
  const { default: jsPDF } = await import('jspdf')

  // A4 縱向 210×297mm。單張卡置中 + 留白邊距 20mm
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  const pageW = 210
  const pageH = 297
  const margin = 20

  for (let i = 0; i < targets.length; i++) {
    const { card, placement } = targets[i]
    const div = renderCardOffscreen(card, placement)
    try {
      const dataUrl = await toPng(div, { pixelRatio: 2, backgroundColor: '#ffffff' })
      // 卡片寬高比例 → fit 進 page 內邊距區
      const ratio = placement.width / placement.height
      const maxW = pageW - margin * 2
      const maxH = pageH - margin * 2
      let w = maxW
      let h = w / ratio
      if (h > maxH) {
        h = maxH
        w = h * ratio
      }
      const x = (pageW - w) / 2
      const y = (pageH - h) / 2
      if (i > 0) pdf.addPage()
      pdf.addImage(dataUrl, 'PNG', x, y, w, h)
    } finally {
      div.remove()
    }
  }

  pdf.save(`cardbox-${new Date().toISOString().slice(0, 10)}.pdf`)
  return { ok: true, count: targets.length }
}

// 匯出單張卡片為 .md(直接下載,不打包 zip)
export function exportSingleCardAsMarkdown(card: Card): void {
  const filename = `${pickFilename(card)}.md`
  const blob = new Blob([card.md], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    downloadDataUrl(url, filename)
  } finally {
    URL.revokeObjectURL(url)
  }
}
