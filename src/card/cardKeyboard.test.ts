import { describe, expect, it } from 'vitest'
import { cardKeyAction, toolbarKeyAction } from './cardKeyboard'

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

  it('→ / ← 在卡上 → 進工具列第一顆 / 最後一顆(一張卡只佔一個 Tab 停點)', () => {
    expect(cardKeyAction({ ...base, key: 'ArrowRight' })).toBe('toolbarFirst')
    expect(cardKeyAction({ ...base, key: 'ArrowLeft' })).toBe('toolbarLast')
    expect(cardKeyAction({ ...base, key: 'ArrowRight', isEditing: true })).toBeNull()
  })
})

describe('toolbarKeyAction', () => {
  it('← → Home End 在工具列裡走,Esc 回卡,其他鍵不管', () => {
    expect(toolbarKeyAction('ArrowRight')).toBe('next')
    expect(toolbarKeyAction('ArrowLeft')).toBe('prev')
    expect(toolbarKeyAction('Home')).toBe('first')
    expect(toolbarKeyAction('End')).toBe('last')
    expect(toolbarKeyAction('Escape')).toBe('exit')
    expect(toolbarKeyAction('Enter')).toBeNull()
  })
})
