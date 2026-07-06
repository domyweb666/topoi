import { beforeEach, describe, expect, it } from 'vitest'
import { extractTags } from './tags'
import { useTagStore } from '../tag/tagStore'

// 純數字 tag 只認「手動建立過的」(tagStore 註冊),內文順手寫的 #1、#2 不自動變 tag。
// 註冊會清 tag 快取,所以同一段 md 註冊前後結果會不同。

describe('extractTags 數字 tag 規則', () => {
  beforeEach(() => {
    // 清掉可能殘留的註冊(直接操作 store)
    const reg = useTagStore.getState().registeredTags
    Array.from(reg).forEach((t) => useTagStore.getState().unregisterTag(t))
  })

  it('非數字 tag 一律照抓', () => {
    expect(extractTags('這是 #深度工作 跟 #GTD-2')).toEqual(['深度工作', 'GTD-2'])
  })

  it('未註冊的純數字不算 tag(內文 #1 #2 不誤抓)', () => {
    expect(extractTags('第 #1 章 跟 #2 節')).toEqual([])
  })

  it('註冊過的純數字才算 tag', () => {
    expect(extractTags('標記 #123 這張')).toEqual([])
    useTagStore.getState().registerTag('123')
    expect(extractTags('標記 #123 這張')).toEqual(['123'])
  })

  it('數字 tag 與一般 tag 混用', () => {
    useTagStore.getState().registerTag('2026')
    expect(extractTags('#專案 #2026 #3')).toEqual(['專案', '2026'])
  })
})
