import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { createEditor } from 'slate'
import type { Descendant } from 'slate'
import { Editable, Slate, withReact } from 'slate-react'
import { withHistory } from 'slate-history'
import type { Card } from '../store/cardStore'
import { useCardStore } from '../store/cardStore'
import { useEditingStore } from '../store/editingStore'
import { mdToSlate, slateToMd } from './markdown'
import { useImeGuard } from './ime'

const SAVE_DEBOUNCE_MS = 500

export function CardEditor({ card }: { card: Card }) {
  // 每張編輯卡片只 mount 一次 editor instance
  const editor = useMemo(() => withHistory(withReact(createEditor())), [])
  const [value, setValue] = useState<Descendant[]>(() => mdToSlate(card.md))
  const ime = useImeGuard()

  // 保留最新 value 的 ref,讓退出編輯時能立刻 flush
  const valueRef = useRef(value)
  valueRef.current = value

  // 防抖儲存:value 變動 500ms 沒動才寫回 store
  // IME 組字中跳過,等 compositionend 後的最終 onChange 再存
  useEffect(() => {
    const handle = setTimeout(() => {
      if (ime.isComposing()) return
      const md = slateToMd(value)
      const current = useCardStore.getState().cards.get(card.id)
      if (current && current.md !== md) {
        useCardStore.getState().updateMd(card.id, md)
      }
    }, SAVE_DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [value, card.id, ime])

  // 退出編輯時 flush 最後一次儲存(避免「打完就點空白」遺失最後 < 500ms 的內容)
  useEffect(() => {
    return () => {
      if (ime.isComposing()) return
      const md = slateToMd(valueRef.current)
      const current = useCardStore.getState().cards.get(card.id)
      if (current && current.md !== md) {
        useCardStore.getState().updateMd(card.id, md)
      }
    }
  }, [card.id, ime])

  // pointerdown 在編輯器內不要冒泡到 InfiniteCanvas(那裡會把點空白當「退出編輯」)
  // 在卡片邊框內點擊也算編輯區
  const stopPropagation = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation()
  }, [])

  // Cmd/Ctrl+Enter 結束編輯(常見編輯器慣例)
  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      useEditingStore.getState().setEditing(null)
    }
  }, [])

  return (
    <div
      data-card-editor
      style={{ width: '100%', height: '100%', overflow: 'auto' }}
      onPointerDown={stopPropagation}
      onKeyDown={onKeyDown}
    >
      <Slate editor={editor} initialValue={value} onChange={setValue}>
        <Editable
          autoFocus
          placeholder="開始寫…"
          onCompositionStart={ime.handlers.onCompositionStart}
          onCompositionEnd={ime.handlers.onCompositionEnd}
          style={{
            outline: 'none',
            width: '100%',
            height: '100%',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        />
      </Slate>
    </div>
  )
}
