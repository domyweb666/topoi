import { describe, expect, it } from 'vitest'
import { cardKeyAction } from './cardKeyboard'

const base = {
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  onCardItself: true,
  collapsed: false,
  isEditing: false,
}

describe('cardKeyAction', () => {
  it('Enter 在展開的卡上 → 進編輯', () => {
    expect(cardKeyAction({ ...base, key: 'Enter' })).toBe('edit')
  })

  it('Enter 在摺疊的卡上 → 先展開,不直接進編輯(跟雙擊一致)', () => {
    expect(cardKeyAction({ ...base, key: 'Enter', collapsed: true })).toBe('expand')
  })

  it('Space → 切選取', () => {
    expect(cardKeyAction({ ...base, key: ' ' })).toBe('toggleSelect')
  })

  it('Ctrl+Enter / Ctrl+Shift+Enter 讓給全域快捷鍵(全螢幕、摺疊)', () => {
    expect(cardKeyAction({ ...base, key: 'Enter', ctrlKey: true })).toBeNull()
    expect(cardKeyAction({ ...base, key: 'Enter', metaKey: true, shiftKey: true })).toBeNull()
  })

  it('編輯中不接管:Enter 是換行、Space 是打字', () => {
    expect(cardKeyAction({ ...base, key: 'Enter', isEditing: true })).toBeNull()
    expect(cardKeyAction({ ...base, key: ' ', isEditing: true })).toBeNull()
  })

  it('事件來自工具列按鈕或 badge 時不接管', () => {
    expect(cardKeyAction({ ...base, key: 'Enter', onCardItself: false })).toBeNull()
  })
})
