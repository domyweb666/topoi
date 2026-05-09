import type { Card } from '../store/cardStore'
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
