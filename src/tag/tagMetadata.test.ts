import { describe, expect, it, beforeEach } from 'vitest'
import { consumeInlineTags } from './tagOps'
import { extractCardTags } from '../card/tags'
import { useTagStore } from './tagStore'

// 2026-07-06:tag 改存 metadata。consumeInlineTags 把內文 #tag 抽出並剝掉;
// extractCardTags 直接讀 metadata.tags。

describe('consumeInlineTags', () => {
  beforeEach(() => {
    Array.from(useTagStore.getState().registeredTags).forEach((t) =>
      useTagStore.getState().unregisterTag(t),
    )
  })

  it('把 inline #tag 抽出來,並從內文剝掉', () => {
    const { md, tags } = consumeInlineTags('模仿權威的重點 #乖寶寶 #很棒')
    expect(tags).toEqual(['乖寶寶', '很棒'])
    expect(md).toBe('模仿權威的重點')
  })

  it('沒有 tag 時原樣回傳', () => {
    const { md, tags } = consumeInlineTags('這段沒有標籤')
    expect(tags).toEqual([])
    expect(md).toBe('這段沒有標籤')
  })

  it('內文的 #1 #2(未註冊數字)不當 tag,不剝', () => {
    const { md, tags } = consumeInlineTags('第 #1 章 #2 節')
    expect(tags).toEqual([])
    expect(md).toBe('第 #1 章 #2 節')
  })

  // M15:偵測有 fence/inline-code/url 保護,剝除必須對稱,不能改壞程式碼與連結
  it('連結 url 裡的 #fragment 不被剝掉,內文同名 tag 照剝', () => {
    const { md, tags } = consumeInlineTags('#api\n[docs](https://example.com/#api)')
    expect(tags).toEqual(['api'])
    expect(md).toContain('https://example.com/#api')
    expect(md.startsWith('#api')).toBe(false)
  })

  it('code fence 裡的 #tag 不被剝掉', () => {
    const { md, tags } = consumeInlineTags('```\n# comment #api\n```\n#api')
    expect(tags).toEqual(['api'])
    expect(md).toContain('# comment #api')
    expect(md.endsWith('#api')).toBe(false)
  })

  it('行內 `code` 裡的 #tag 不被剝掉', () => {
    const { md, tags } = consumeInlineTags('`#api` 的說明 #api')
    expect(tags).toEqual(['api'])
    expect(md).toContain('`#api`')
    expect(md.endsWith('#api')).toBe(false)
  })
})

describe('extractCardTags 讀 metadata', () => {
  it('回傳 metadata.tags', () => {
    expect(extractCardTags({ metadata: { tags: ['a', 'b'] } })).toEqual(['a', 'b'])
  })
  it('沒有 tags 時回空陣列', () => {
    expect(extractCardTags({ metadata: {} })).toEqual([])
    // 模擬磁碟 frontmatter 被手改壞(tags 不是陣列),cast 繞過 CardMetadata 型別
    expect(
      extractCardTags({ metadata: { tags: 'not-array' as unknown as string[] } }),
    ).toEqual([])
  })
})
