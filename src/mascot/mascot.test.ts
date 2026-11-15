import { describe, expect, it } from 'vitest'
import { poseAt, STILL_T, type MascotAction } from './poses'
import { renderMascot } from './render'

const ACTIONS: MascotAction[] = ['idle', 'wave', 'point', 'think', 'shrug']

describe('吉祥物的姿勢與繪製', () => {
  it('每個動作在各個時間點都畫得出來,沒有 NaN', () => {
    for (const action of ACTIONS) {
      for (const t of [0, STILL_T, 1.7, 3.5, 60]) {
        const svg = renderMascot(poseAt(action, t), true)
        expect(svg).not.toMatch(/NaN|undefined|Infinity/)
        // 兩條腿各三段 + 軀幹 + 兩隻手各兩段 = 11 條身體線
        expect(svg.match(/class="mk-ink"/g)?.length).toBe(11)
      }
    }
  })

  it('輸出只有固定的標籤與數字,可以直接塞進 SVG(Mascot.tsx 每幀 innerHTML)', () => {
    for (const action of ACTIONS) {
      const svg = renderMascot(poseAt(action, 1.23), true)
      expect(svg).not.toMatch(/<script|on\w+=|href=|style=/i)
      expect(svg.replace(/<\/?(g|line|path|ellipse|circle|rect)\b[^<>]*>/g, '')).toBe('')
    }
  })

  it('只取頭的版本不畫地上的影子', () => {
    expect(renderMascot(poseAt('wave', 0), false)).not.toContain('mk-shadow')
    expect(renderMascot(poseAt('wave', 0), true)).toContain('mk-shadow')
  })

  it('思考有泡泡、嘴是平的;聳肩抬到最高時嘴是波浪', () => {
    expect(poseAt('think', 0).bubble).toBe(true)
    expect(poseAt('think', 0).mouth).toBe('flat')
    expect(poseAt('shrug', STILL_T).mouth).toBe('wavy')
    expect(poseAt('shrug', 2.3).mouth).toBe('smile')
  })

  it('待機會眨眼', () => {
    expect(poseAt('idle', 1).eyeH).toBe(12)
    expect(poseAt('idle', 3.5).eyeH).toBe(1.5)
  })
})
