import type { Card, CardPlacement } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { saveSingleFile, saveFilesToFolder, type NamedFile } from './saveFile'

// Windows 保留裝置名:即使帶副檔名(con.md)也會被 OS 拒寫,
// 一張標題叫「con」的卡會讓整批資料夾匯出中止(2026-07-17 Windows 掃描)
const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

// 移除檔名不合法字元(Windows / macOS / Linux 都安全)
function sanitizeFilename(s: string): string {
  // 移除 < > : " / \ | ? * 與控制字元(這些是 OS 真的會拒絕的)
  // eslint-disable-next-line no-control-regex
  let cleaned = s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
  // 空白壓成底線
  cleaned = cleaned.replace(/\s+/g, '_')
  // 頭尾的點 / 底線 / 空白會讓 OS 困擾,去掉
  cleaned = cleaned.replace(/^[._\s]+|[._\s]+$/g, '')
  if (WIN_RESERVED.test(cleaned)) cleaned = `_${cleaned}`
  return cleaned.slice(0, 80)
}

// 卡片檔名主幹(不含副檔名):優先盧曼編號,否則第一行標題 + id 短碼
function pickFilename(card: Card): string {
  if (card.luhmannId) {
    const s = sanitizeFilename(card.luhmannId)
    if (s.length > 0) return s
  }
  const firstLine = card.md.split('\n')[0]?.trim() ?? ''
  const idShort = card.id.slice(0, 8)
  const titlePart = sanitizeFilename(firstLine)
  return titlePart.length > 0 ? `${titlePart}-${idShort}` : idShort
}

const today = () => new Date().toISOString().slice(0, 10)

// 依 id 清單(null = 全部)撈出卡片 + 位置
function collectTargets(
  cardIds: string[] | null,
): { card: Card; placement: CardPlacement }[] {
  const state = useCardStore.getState()
  const ids = cardIds ?? Array.from(state.cards.keys())
  const targets: { card: Card; placement: CardPlacement }[] = []
  for (const id of ids) {
    const c = state.cards.get(id)
    const p = state.placements.get(id)
    if (c && p) targets.push({ card: c, placement: p })
  }
  return targets
}

// PNG dataUrl(base64)→ bytes,for 存檔 / 打包 zip
function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

// 「分別匯出」:把指定卡片(null = 全部)各存成一個 .md 檔,落在使用者選的資料夾。
// 桌面版選資料夾直接寫;瀏覽器版用目錄選擇器或退成 zip。
async function exportCardsAsSeparateFiles(
  cardIds: string[] | null,
): Promise<{ ok: boolean; count: number; reason?: string }> {
  const cards =
    cardIds === null
      ? Array.from(useCardStore.getState().cards.values())
      : collectTargets(cardIds).map((t) => t.card)
  if (cards.length === 0) return { ok: false, count: 0, reason: '沒有卡片可匯出' }
  const files: NamedFile[] = cards.map((c) => ({ name: `${pickFilename(c)}.md`, content: c.md }))
  return saveFilesToFolder(files, `cardbox-${today()}.zip`)
}

// 匯出選中卡片成 .md(每卡一檔 → 資料夾 / zip)
// 若日後要做「匯出全部」,把 exportCardsAsSeparateFiles export 出來傳 null 即可
export function exportSelectedCardsAsSeparateFiles(
  cardIds: string[],
): Promise<{ ok: boolean; count: number; reason?: string }> {
  return exportCardsAsSeparateFiles(cardIds)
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
    "font-family: 'Inter','Noto Sans TC',-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang TC','Microsoft JhengHei',sans-serif",
    'box-shadow: 0 1px 2px rgba(15,15,30,.04), 0 8px 24px -12px rgba(15,15,30,.08)',
    'box-sizing: border-box',
    'white-space: pre-wrap',
    'word-break: break-word',
  ].join(';')
  div.textContent = card.md
  document.body.appendChild(div)
  return div
}

// 匯出選定卡片(或全部)為 PNG。單張 → 一張 PNG;多張 → zip
export async function exportCardsAsPng(
  cardIds: string[] | null,
): Promise<{ ok: boolean; count: number; reason?: string }> {
  const targets = collectTargets(cardIds)
  if (targets.length === 0) return { ok: false, count: 0, reason: '沒有卡片可匯出' }

  const { toPng } = await import('html-to-image')

  if (targets.length === 1) {
    const { card, placement } = targets[0]
    const div = renderCardOffscreen(card, placement)
    try {
      const dataUrl = await toPng(div, { pixelRatio: 2, backgroundColor: '#ffffff' })
      const bytes = base64ToBytes(dataUrl.replace(/^data:image\/png;base64,/, ''))
      const r = await saveSingleFile(
        bytes,
        `${pickFilename(card)}.png`,
        [{ name: 'PNG 圖片', extensions: ['png'] }],
        'image/png',
      )
      return r.ok ? { ok: true, count: 1 } : { ok: false, count: 0, reason: r.reason }
    } finally {
      div.remove()
    }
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
      zip.file(name, dataUrl.replace(/^data:image\/png;base64,/, ''), { base64: true })
    } finally {
      div.remove()
    }
  }
  const bytes = await zip.generateAsync({ type: 'uint8array' })
  const r = await saveSingleFile(
    bytes,
    `cardbox-png-${today()}.zip`,
    [{ name: 'Zip 壓縮檔', extensions: ['zip'] }],
    'application/zip',
  )
  return r.ok ? { ok: true, count: targets.length } : { ok: false, count: 0, reason: r.reason }
}

// 匯出選定卡片(或全部)為 PDF,每張卡一頁
export async function exportCardsAsPdf(
  cardIds: string[] | null,
): Promise<{ ok: boolean; count: number; reason?: string }> {
  const targets = collectTargets(cardIds)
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

  const bytes = new Uint8Array(pdf.output('arraybuffer') as ArrayBuffer)
  const r = await saveSingleFile(
    bytes,
    `cardbox-${today()}.pdf`,
    [{ name: 'PDF 文件', extensions: ['pdf'] }],
    'application/pdf',
  )
  return r.ok ? { ok: true, count: targets.length } : { ok: false, count: 0, reason: r.reason }
}

// 匯出單張卡片為 .md
export async function exportSingleCardAsMarkdown(
  card: Card,
): Promise<{ ok: boolean; reason?: string }> {
  return saveSingleFile(
    card.md,
    `${pickFilename(card)}.md`,
    [{ name: 'Markdown', extensions: ['md'] }],
    'text/markdown',
  )
}
