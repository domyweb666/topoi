import { useEffect, useRef, useState } from 'react'
import { useSectionStore } from './sectionStore'
import { useLinkStore, linksForNode } from '../link/linkStore'
import { pushHistory, useHistoryStore, type HistoryAction } from '../history/historyStore'
import { appToast } from '../app/dialogStore'
import { SECTION_COLORS } from './sectionColors'

// Section 的「重新命名 / 換色 / 刪除」彈窗,雙擊 label 或右鍵框觸發
// 為什麼用 fixed 浮層而不就地編輯:
// 在 transform: scale 的 cardbox-world 內就地編輯會跟著縮放,
// 縮太遠時 input 字會小到看不見,fixed 浮層永遠在 1x 縮放下顯示

export function SectionEditor({
  sectionId,
  onClose,
}: {
  sectionId: string
  onClose: () => void
}) {
  const section = useSectionStore((s) => s.sections.get(sectionId))
  const inputRef = useRef<HTMLInputElement>(null)
  const [label, setLabel] = useState(section?.label ?? '')

  // 第一次掛上 focus 並全選,讓使用者直接打字蓋掉舊名
  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  // section 在外部被刪掉就自動關閉
  useEffect(() => {
    if (!section) onClose()
  }, [section, onClose])

  if (!section) return null

  const commit = () => {
    const trimmed = label.trim()
    if (trimmed !== section.label) {
      useSectionStore.getState().updateSection(sectionId, { label: trimmed })
    }
    onClose()
  }

  const setColor = (c: string) => {
    useSectionStore.getState().updateSection(sectionId, { color: c })
  }

  // 不跳確認框(2026-10-31 刪除一致化,跟 SectionContextMenu 同一條路):直接刪,toast 有「復原」
  const remove = () => {
    const section = useSectionStore.getState().sections.get(sectionId)
    // 先收 section 的連線快照,再級聯清線 + 刪框,一起推 history 供整組 undo
    const affectedLinks = linksForNode(sectionId)
    useLinkStore.getState().removeLinksForSection(sectionId)
    useSectionStore.getState().removeSection(sectionId)
    onClose()
    if (!section) return
    const action: HistoryAction = { kind: 'removeSection', section, affectedLinks }
    pushHistory(action)
    appToast('已刪除群組(框內卡片還在)', 'info', {
      action: { label: '復原', onClick: () => void useHistoryStore.getState().undoSpecific(action) },
    })
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        // 層級由 App.css :root 的 z-index 層級表統一管理(L16)
        zIndex: 'var(--z-canvas-menu)',
        background: 'var(--ap-surface)',
        border: '1px solid var(--ap-border)',
        borderRadius: 8,
        boxShadow: '0 8px 24px rgba(15, 15, 30, 0.15)',
        padding: 16,
        width: 280,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div style={{ fontSize: 'var(--fs-small)', color: 'var(--ap-text-2)', marginBottom: 6 }}>群組名稱</div>
      <input
        ref={inputRef}
        type="text"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => {
          // IME 守衛(M26):注音/拼音按 Enter 選字不是提交
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') onClose()
        }}
        style={{
          width: '100%',
          padding: '6px 8px',
          border: '1px solid var(--ap-border)',
          borderRadius: 4,
          fontSize: 'var(--fs-body)',
          fontFamily: 'inherit',
          color: 'var(--ap-text)',
          outline: 'none',
          boxSizing: 'border-box',
        }}
      />

      <div style={{ fontSize: 'var(--fs-small)', color: 'var(--ap-text-2)', margin: '12px 0 6px' }}>顏色</div>
      <div style={{ display: 'flex', gap: 6 }}>
        {SECTION_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setColor(c)}
            title={c}
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              background: c,
              border: section.color === c ? '2px solid #0f0f17' : '1px solid #e8e8ed',
              cursor: 'pointer',
              padding: 0,
            }}
          />
        ))}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14 }}>
        <button
          type="button"
          onClick={() => void remove()}
          style={{
            padding: '6px 10px',
            border: '1px solid var(--ap-border)',
            background: 'var(--ap-surface)',
            borderRadius: 4,
            cursor: 'pointer',
            color: 'var(--ap-danger)',
            fontSize: 'var(--fs-small)',
            fontFamily: 'inherit',
          }}
        >
          刪除
        </button>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '6px 10px',
              border: '1px solid var(--ap-border)',
              background: 'var(--ap-surface)',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 'var(--fs-small)',
              fontFamily: 'inherit',
              color: 'var(--ap-text-2)',
            }}
          >
            取消
          </button>
          <button
            type="button"
            onClick={commit}
            style={{
              padding: '6px 10px',
              border: '1px solid var(--ap-accent)',
              background: 'var(--ap-accent)',
              color: 'var(--ap-accent-on)',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 'var(--fs-small)',
              fontFamily: 'inherit',
            }}
          >
            完成
          </button>
        </div>
      </div>
    </div>
  )
}
