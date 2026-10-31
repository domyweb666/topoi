import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { Editor, Point } from 'slate'
import { filterSlashItems, type SlashItem } from '../slashItems'
import { searchCardRef, type CardRefHit } from '../cardRefSearch'
import type { SlashCallbacks } from './createCardEditor'
import { applyCardRefHit as doApplyCardRefHit, applySlashItem as doApplySlashItem } from './SlashApply'
import { computeRefFilter, computeSlashFilter } from './menuFilter'

// Slash 選單(打 `/`)與卡片連結選單(打 `[[`)的狀態與鍵盤處理。
// 從 CardEditor 抽出來(2026-10-31,那個檔貼到 400 行上限):兩個選單長得一樣 ——
// 開 / 關、位置、過濾字、反白項,打字時重算過濾字、↑↓ Enter Esc 由選單吃掉。
// anchor 用 ref 不用 state:它只在套用的那一刻被讀,不需要觸發 render。

type MenuPos = { x: number; y: number }

export function useEditorMenus(editor: Editor, setCallbacks: (cb: SlashCallbacks) => void) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<MenuPos>({ x: 0, y: 0 })
  const [menuFilter, setMenuFilter] = useState('')
  const [menuActive, setMenuActive] = useState(0)
  const slashAnchorRef = useRef<Point | null>(null)

  // refAnchor 指向「第一個 [」前的位置,選定後從這裡到 cursor 全部刪掉換成 card-ref void
  const [refMenuOpen, setRefMenuOpen] = useState(false)
  const [refMenuPos, setRefMenuPos] = useState<MenuPos>({ x: 0, y: 0 })
  const [refMenuQuery, setRefMenuQuery] = useState('')
  const [refMenuActive, setRefMenuActive] = useState(0)
  const refAnchorRef = useRef<Point | null>(null)

  // 連結 plugin 與 React state(放 useEffect 內,使用最新的 setter)
  useEffect(() => {
    setCallbacks({
      onSlashTyped: (slashPoint, domRect) => {
        slashAnchorRef.current = slashPoint
        setMenuPos({ x: domRect ? domRect.left : 0, y: domRect ? domRect.bottom + 4 : 0 })
        setMenuFilter('')
        setMenuActive(0)
        setMenuOpen(true)
      },
      onWikilinkOpen: (anchor, domRect) => {
        refAnchorRef.current = anchor
        setRefMenuPos({ x: domRect ? domRect.left : 0, y: domRect ? domRect.bottom + 4 : 0 })
        setRefMenuQuery('')
        setRefMenuActive(0)
        setRefMenuOpen(true)
      },
    })
  }, [setCallbacks])

  const closeMenu = useCallback(() => {
    setMenuOpen(false)
    slashAnchorRef.current = null
  }, [])

  const closeRefMenu = useCallback(() => {
    setRefMenuOpen(false)
    refAnchorRef.current = null
  }, [])

  const applyCardRefHit = useCallback(
    (hit: CardRefHit) => {
      const anchor = refAnchorRef.current
      if (anchor) doApplyCardRefHit(editor, anchor, hit.id)
      closeRefMenu()
    },
    [editor, closeRefMenu],
  )

  const applySlashItem = useCallback(
    (item: SlashItem) => {
      const slash = slashAnchorRef.current
      if (slash) doApplySlashItem(editor, slash, item)
      closeMenu()
    },
    [editor, closeMenu],
  )

  // 每次 Slate value 變動時:若 menu 開著,重新計算 filter
  const onValueChange = useCallback(
    () => {
      if (menuOpen) {
        const slash = slashAnchorRef.current
        const r = slash ? computeSlashFilter(editor, slash) : { close: true as const }
        if ('close' in r) {
          closeMenu()
        } else {
          setMenuFilter(r.filter)
          setMenuActive(0)
        }
      }
      if (refMenuOpen) {
        const anchor = refAnchorRef.current
        const r = anchor ? computeRefFilter(editor, anchor) : { close: true as const }
        if ('close' in r) {
          closeRefMenu()
        } else {
          setRefMenuQuery(r.filter)
          setRefMenuActive(0)
        }
      }
    },
    [menuOpen, refMenuOpen, editor, closeMenu, closeRefMenu],
  )

  // 選單開著時 ↑↓ Enter Esc 給選單;回傳 true 表示事件已處理
  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>): boolean => {
      if (menuOpen) {
        const items = filterSlashItems(menuFilter)
        if (e.key === 'Escape') {
          e.preventDefault()
          closeMenu()
          return true
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setMenuActive((i) => Math.min(i + 1, Math.max(0, items.length - 1)))
          return true
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setMenuActive((i) => Math.max(0, i - 1))
          return true
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          const item = items[menuActive]
          if (item) applySlashItem(item)
          return true
        }
      }
      if (refMenuOpen) {
        const items = searchCardRef(refMenuQuery, 8)
        if (e.key === 'Escape') {
          e.preventDefault()
          closeRefMenu()
          return true
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setRefMenuActive((i) => Math.min(i + 1, Math.max(0, items.length - 1)))
          return true
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setRefMenuActive((i) => Math.max(0, i - 1))
          return true
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          const hit = items[refMenuActive]
          if (hit) applyCardRefHit(hit)
          return true
        }
      }
      return false
    },
    [
      menuOpen,
      menuFilter,
      menuActive,
      applySlashItem,
      closeMenu,
      refMenuOpen,
      refMenuQuery,
      refMenuActive,
      applyCardRefHit,
      closeRefMenu,
    ],
  )

  return {
    slash: { open: menuOpen, pos: menuPos, filter: menuFilter, active: menuActive, setActive: setMenuActive, apply: applySlashItem },
    ref: { open: refMenuOpen, pos: refMenuPos, query: refMenuQuery, active: refMenuActive, setActive: setRefMenuActive, apply: applyCardRefHit },
    onValueChange,
    onKeyDown,
  }
}
