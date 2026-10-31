import { describe, expect, it } from 'vitest'
import { parseStoredCamera } from './cameraMemory'

describe('parseStoredCamera', () => {
  it('正常記錄照收', () => {
    expect(parseStoredCamera('{"x":12.5,"y":-300,"zoom":0.8}')).toEqual({ x: 12.5, y: -300, zoom: 0.8 })
  })

  it('沒記錄、壞 JSON、缺欄位、非數字都回 null(開機改走對齊整板)', () => {
    expect(parseStoredCamera(null)).toBeNull()
    expect(parseStoredCamera('{oops')).toBeNull()
    expect(parseStoredCamera('{"x":1,"y":2}')).toBeNull()
    expect(parseStoredCamera('{"x":"1","y":2,"zoom":1}')).toBeNull()
    expect(parseStoredCamera('{"x":1,"y":null,"zoom":1}')).toBeNull()
  })

  it('zoom 超出 cameraStore 範圍不收,免得開機卡在不合法倍率', () => {
    expect(parseStoredCamera('{"x":0,"y":0,"zoom":0.001}')).toBeNull()
    expect(parseStoredCamera('{"x":0,"y":0,"zoom":9}')).toBeNull()
    expect(parseStoredCamera('{"x":0,"y":0,"zoom":"Infinity"}')).toBeNull()
  })
})
