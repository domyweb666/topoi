import { describe, expect, it } from 'vitest'
import { finalizeImport } from './dedupeAndReport'
import type { ParsedCard } from './parsers'

let n = 0
function card(md: string): ParsedCard {
  return { id: 'c' + n++, md, metadata: {}, createdAt: 0, updatedAt: 0 }
}

describe('finalizeImport 去重 + 報告', () => {
  it('過濾空白卡', () => {
    const r = finalizeImport([card('內容 A'), card('   '), card('')], [], [])
    expect(r.cards.length).toBe(1)
    expect(r.report.empties).toBe(2)
    expect(r.report.toImport).toBe(1)
  })

  it('同批內重複只留一張', () => {
    const r = finalizeImport([card('重複內容'), card('重複內容'), card('不同')], [], [])
    expect(r.cards.length).toBe(2)
    expect(r.report.duplicates).toBe(1)
  })

  it('跟現有卡重複的被略過', () => {
    const existing = [card('已存在')]
    const r = finalizeImport([card('已存在'), card('新的')], [], existing)
    expect(r.cards.map((c) => c.md)).toEqual(['新的'])
    expect(r.report.duplicates).toBe(1)
  })

  it('trim 後相同視為重複', () => {
    const r = finalizeImport([card('同一段'), card('  同一段  ')], [], [])
    expect(r.cards.length).toBe(1)
    expect(r.report.duplicates).toBe(1)
  })

  it('parser 的 warnings 併進報告', () => {
    const r = finalizeImport([card('A')], [{ name: 'x.md', reason: '編碼可能有誤' }], [])
    expect(r.report.warnings).toBe(1)
    expect(r.report.records.some((rec) => rec.reason.includes('編碼'))).toBe(true)
  })
})
