// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { parseSeen, useCoachStore } from './coachStore'
import { useEditingStore } from '../store/editingStore'

const SEEN_KEY = 'cardbox.coach.v1.seen'

function mountTarget(): HTMLElement {
  const el = document.createElement('button')
  el.setAttribute('data-coach', 'timemachine.try')
  document.body.appendChild(el)
  return el
}

beforeEach(() => {
  document.body.replaceChildren()
  window.localStorage.clear()
  useEditingStore.setState({ editingCardId: null })
  useCoachStore.getState().resetAll()
})

describe('parseSeen', () => {
  it('壞資料一律當成沒看過任何提示', () => {
    expect(parseSeen(null).size).toBe(0)
    expect(parseSeen('{oops').size).toBe(0)
    expect(parseSeen('{"a":1}').size).toBe(0)
    expect([...parseSeen('["link.drag",3,"ai.privacy"]')]).toEqual(['link.drag', 'ai.privacy'])
  })
})

describe('offer 的把關', () => {
  it('目標在畫面上就顯示,關掉之後寫進看過紀錄', () => {
    mountTarget()
    useCoachStore.getState().offer('timemachine.try')
    expect(useCoachStore.getState().active).toBe('timemachine.try')
    useCoachStore.getState().dismiss()
    expect(useCoachStore.getState().active).toBeNull()
    expect(window.localStorage.getItem(SEEN_KEY)).toBe('["timemachine.try"]')
  })

  it('一次啟動只出現一個', () => {
    mountTarget()
    const second = document.createElement('button')
    second.setAttribute('data-coach', 'ai.privacy')
    document.body.appendChild(second)
    useCoachStore.getState().offer('timemachine.try')
    useCoachStore.getState().dismiss()
    useCoachStore.getState().offer('ai.privacy')
    expect(useCoachStore.getState().active).toBeNull()
    // 沒出現過的不算看過,下次啟動還有機會
    expect(useCoachStore.getState().isSeen('ai.privacy')).toBe(false)
  })

  it('編輯卡片中不出現', () => {
    mountTarget()
    useEditingStore.setState({ editingCardId: 'c1' })
    useCoachStore.getState().offer('timemachine.try')
    expect(useCoachStore.getState().active).toBeNull()
  })

  it('看過的不再出現;markSeen 不用先顯示', () => {
    mountTarget()
    useCoachStore.getState().markSeen('timemachine.try')
    useCoachStore.getState().offer('timemachine.try')
    expect(useCoachStore.getState().active).toBeNull()
  })

  it('目標不在畫面上就不顯示,也不算看過', () => {
    useCoachStore.getState().offer('timemachine.try')
    expect(useCoachStore.getState().active).toBeNull()
    expect(useCoachStore.getState().isSeen('timemachine.try')).toBe(false)
  })

  it('scope 把目標限定在某張卡裡', () => {
    const card = document.createElement('div')
    card.setAttribute('data-card', 'abc')
    const btn = document.createElement('button')
    btn.setAttribute('data-coach', 'link.drag')
    card.appendChild(btn)
    document.body.appendChild(card)
    useCoachStore.getState().offer('link.drag', '[data-card="zzz"]')
    expect(useCoachStore.getState().active).toBeNull()
    useCoachStore.getState().offer('link.drag', '[data-card="abc"]')
    expect(useCoachStore.getState().active).toBe('link.drag')
    expect(useCoachStore.getState().scope).toBe('[data-card="abc"]')
  })
})

describe('不再提示 / 重新顯示', () => {
  it('muteAll 之後所有提示(含之後新增的)都算看過', () => {
    mountTarget()
    useCoachStore.getState().muteAll()
    expect(useCoachStore.getState().isSeen('timemachine.try')).toBe(true)
    expect(useCoachStore.getState().isSeen('還沒做的提示')).toBe(true)
    useCoachStore.getState().offer('timemachine.try')
    expect(useCoachStore.getState().active).toBeNull()
  })

  it('resetAll 清掉看過紀錄,這次啟動也能再出現', () => {
    mountTarget()
    useCoachStore.getState().offer('timemachine.try')
    useCoachStore.getState().dismiss()
    useCoachStore.getState().resetAll()
    expect(window.localStorage.getItem(SEEN_KEY)).toBe('[]')
    useCoachStore.getState().offer('timemachine.try')
    expect(useCoachStore.getState().active).toBe('timemachine.try')
  })
})
