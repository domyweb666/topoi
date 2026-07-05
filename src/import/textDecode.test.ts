import { describe, expect, it } from 'vitest'
import { decodeBytes, fixMojibake } from './textDecode'

describe('decodeBytes 編碼偵測', () => {
  it('合法 UTF-8 原樣還原,lossy false', () => {
    const bytes = new TextEncoder().encode('你好,世界')
    const r = decodeBytes(bytes)
    expect(r.text).toBe('你好,世界')
    expect(r.lossy).toBe(false)
  })

  it('Big5 位元組偵測成中文(不是 UTF-8 亂碼)', () => {
    // 中=A4A4、文=A4E5(Big5)。這串不是合法 UTF-8,會走 big5 / gb 候選挑分數最高的
    const bytes = new Uint8Array([0xa4, 0xa4, 0xa4, 0xe5])
    const r = decodeBytes(bytes)
    expect(r.text).toBe('中文')
  })
})

describe('fixMojibake 雙重編碼修復', () => {
  it('把 UTF-8 被當 latin-1 的中文亂碼修回來', () => {
    // 「你好」的 UTF-8 位元組 E4 BD A0 E5 A5 BD,被誤解成 latin-1 後的字串
    const mojibake = String.fromCharCode(0xe4, 0xbd, 0xa0, 0xe5, 0xa5, 0xbd)
    expect(fixMojibake(mojibake)).toBe('你好')
  })

  it('正常中文不動', () => {
    expect(fixMojibake('你好世界')).toBe('你好世界')
  })

  it('正常英文(含重音)不誤傷', () => {
    expect(fixMojibake('café résumé naïve')).toBe('café résumé naïve')
  })
})
