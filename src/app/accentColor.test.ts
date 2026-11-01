import { describe, expect, it } from 'vitest'
import { contrast, pickAccent, type SystemAccent } from './accentColor'

// Windows 預設的藍(設定 → 個人化 → 色彩 → 自動挑選前的預設值)
const BLUE: SystemAccent = {
  accent: '#0078d4',
  light1: '#0091f8',
  light2: '#4cc2ff',
  light3: '#99ebff',
  dark1: '#0067c0',
  dark2: '#003e92',
  dark3: '#001a68',
}

// 亮黃:深 1 還是太亮,白字放不上去
const YELLOW: SystemAccent = {
  accent: '#ffd700',
  light1: '#ffe14d',
  light2: '#ffea80',
  light3: '#fff3b3',
  dark1: '#e6c200',
  dark2: '#ccad00',
  dark3: '#b39700',
}

describe('pickAccent', () => {
  it('淺色主題:底用深 1、字用深 2,底上白字', () => {
    const v = pickAccent(BLUE, 'light')
    expect(v).toMatchObject({ accent: '#0067c0', text: '#003e92', on: '#ffffff' })
    expect(v?.bg).toBe('rgba(0, 103, 192, 0.12)')
  })

  it('深色主題:底用淺 2、字用淺 3,底上黑字', () => {
    expect(pickAccent(BLUE, 'dark')).toMatchObject({ accent: '#4cc2ff', text: '#99ebff', on: '#000000' })
  })

  it('對比不夠的那個主題退回藕荷(null)', () => {
    expect(pickAccent(YELLOW, 'light')).toBeNull()
  })

  it('壞掉的色碼不套', () => {
    expect(pickAccent({ ...BLUE, dark1: 'oops' }, 'light')).toBeNull()
  })
})

describe('contrast', () => {
  it('黑白 21:1、同色 1:1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrast('#8b5a71', '#8b5a71')).toBeCloseTo(1, 5)
  })
})
