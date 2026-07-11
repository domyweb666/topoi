import { describe, expect, it } from 'vitest'
import { isSafeUrl } from './openExternal'

// M24:markdown 連結 URL 的 scheme allowlist。
// render 端(MarkdownView / renderElement)靠它決定要不要設 href / 放行點擊。

describe('isSafeUrl(M24)', () => {
  it('放行 http / https / mailto', () => {
    expect(isSafeUrl('http://example.com')).toBe(true)
    expect(isSafeUrl('https://example.com/path?q=1#frag')).toBe(true)
    expect(isSafeUrl('mailto:someone@example.com')).toBe(true)
  })

  it('擋掉 javascript: / data: / file: 等 scheme', () => {
    expect(isSafeUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeUrl('data:text/html,<script>1</script>')).toBe(false)
    expect(isSafeUrl('file:///C:/Windows/system32')).toBe(false)
    expect(isSafeUrl('vbscript:msgbox(1)')).toBe(false)
  })

  it('大小寫混寫與前置空白不能繞過', () => {
    expect(isSafeUrl('JaVaScRiPt:alert(1)')).toBe(false)
    expect(isSafeUrl('  javascript:alert(1)')).toBe(false)
    expect(isSafeUrl('HTTPS://EXAMPLE.COM')).toBe(true)
  })

  it('無 scheme 的相對位址不放行(webview 內相對導航沒有意義)', () => {
    expect(isSafeUrl('example.com/foo')).toBe(false)
    expect(isSafeUrl('/local/path')).toBe(false)
  })
})
