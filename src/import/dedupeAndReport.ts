import type { ParsedCard, ImportRecord } from './parsers'

// 匯入前的最後一關:去掉空白卡、去掉跟現有卡 / 同批重複的卡,並產出一份報告。
// 純函式,好測;parser 的編碼警告一起併進報告。

export type ImportReport = {
  toImport: number // 實際會匯入幾張
  duplicates: number // 內容跟現有卡 / 同批重複而略過
  empties: number // 空白卡略過
  warnings: number // 匯入了但有警告(如編碼疑慮)
  records: ImportRecord[] // 逐項明細(去重 / 空白 / 警告),上限 RECORD_CAP
}

export type FinalizedImport = { cards: ParsedCard[]; report: ImportReport }

const RECORD_CAP = 50

// FNV-1a:拿來當內容去重鍵夠用(不需密碼學強度)
function hashMd(md: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < md.length; i++) {
    h ^= md.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

// 取第一行去掉 # 當作項目名字(報告顯示用)
function firstLine(md: string): string {
  const l = md.split('\n').find((x) => x.trim()) ?? ''
  return l.replace(/^#+\s*/, '').trim().slice(0, 30) || '(空白)'
}

export function finalizeImport(
  parsed: ParsedCard[],
  warnings: ImportRecord[],
  existing: Iterable<{ md: string }>,
): FinalizedImport {
  const seen = new Set<string>()
  for (const c of existing) seen.add(hashMd(c.md.trim()))

  const cards: ParsedCard[] = []
  const records: ImportRecord[] = [...warnings]
  let duplicates = 0
  let empties = 0

  for (const card of parsed) {
    const md = card.md.trim()
    if (!md) {
      empties++
      if (records.length < RECORD_CAP) records.push({ name: firstLine(card.md), reason: '空白卡,已略過' })
      continue
    }
    const h = hashMd(md)
    if (seen.has(h)) {
      duplicates++
      if (records.length < RECORD_CAP) records.push({ name: firstLine(md), reason: '內容重複,已略過' })
      continue
    }
    seen.add(h)
    cards.push(card)
  }

  return {
    cards,
    report: {
      toImport: cards.length,
      duplicates,
      empties,
      warnings: warnings.length,
      records,
    },
  }
}
