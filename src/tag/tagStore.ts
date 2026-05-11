import { create } from 'zustand'

// Tag 一級實體 store(2026-05-10)
//
// 為什麼要這個 store:
// 原本 tag 純粹從卡片 md 抽取(useCardStore + extractTags),
// 但這樣不能「先建一個還沒有任何卡片用到的 tag」。
// 升級後 UI 看到的 tag = 卡片裡實際出現的 ∪ 使用者註冊過的。
//
// 為什麼用 localStorage 不走 storageAdapter:
// registeredTags 是 workspace meta(< 1KB 字串陣列),
// 不是 CLAUDE.md §0 講的「卡片內容真相」,丟失也只是少幾個空 tag,
// 走 adapter 要動 fsAdapter / dexieAdapter / autosave 三層,殺雞用牛刀。

const STORAGE_KEY = 'cardbox.registeredTags'

function loadFromStorage(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return new Set()
    const arr = JSON.parse(raw) as unknown
    if (!Array.isArray(arr)) return new Set()
    return new Set(arr.filter((x): x is string => typeof x === 'string'))
  } catch {
    return new Set()
  }
}

function saveToStorage(set: Set<string>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set)))
  } catch (err) {
    console.error('[tagStore] persist 失敗', err)
  }
}

type TagState = {
  registeredTags: Set<string>
  registerTag: (name: string) => void
  unregisterTag: (name: string) => void
  renameTag: (oldName: string, newName: string) => void
}

export const useTagStore = create<TagState>((set, get) => ({
  registeredTags: loadFromStorage(),

  registerTag: (name) => {
    const cur = get().registeredTags
    if (cur.has(name)) return
    const next = new Set(cur)
    next.add(name)
    saveToStorage(next)
    set({ registeredTags: next })
  },

  unregisterTag: (name) => {
    const cur = get().registeredTags
    if (!cur.has(name)) return
    const next = new Set(cur)
    next.delete(name)
    saveToStorage(next)
    set({ registeredTags: next })
  },

  renameTag: (oldName, newName) => {
    if (oldName === newName) return
    const cur = get().registeredTags
    const next = new Set(cur)
    next.delete(oldName)
    next.add(newName)
    saveToStorage(next)
    set({ registeredTags: next })
  },
}))
