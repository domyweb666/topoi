import { useState } from 'react'
import { useCardStore } from '../store/cardStore'
import { useSelectionStore } from '../store/selectionStore'
import { applyMetadataBatch, type MetadataBatchEntry } from '../history/historyStore'
import { deleteCards } from '../card/deleteCards'
import { isAiReady, aiUnavailableHint } from '../ai/askAi'
import { summarizeSelection } from '../ai/summarizeSelection'
import { copyCombinedCards, exportCombinedCards } from '../persistence/combinedExport'
import {
  exportCardsAsPdf,
  exportCardsAsPng,
  exportSelectedCardsAsSeparateFiles,
} from '../persistence/export'
import { ColorSwatchRow } from '../card/ColorSwatchRow'
import { IconAi, IconCopy, IconImage, IconTrash } from '../card/icons'
import { IconDoc, IconFolder } from './toolbarIcons'
import { extractCardTags } from '../card/tags'
import { useTagStore } from '../tag/tagStore'
import { appConfirm, appToast } from './dialogStore'
import { failMessage } from './failMessage'

// 多選(≥2 張卡)的那一份選單 —— 浮動工具列的「⋯」和右鍵開的是同一份。
// 2026-09-12 多米:之前兩個入口各有一套、功能不同、名字也不同,看起來像兩套東西。
// 現在只有這裡一份,順序照「框選一堆卡之後會做的事」排:
//   帶出去(複製 / 匯出)→ 用 AI(摘要)→ 標記(tag / 染色)→ 刪掉
// 排版(對齊 / 均分)留在浮動工具列,那是看著版面才會做的事,不會從右鍵找。
//
// 這個元件只畫「內容」,外殼(定位、關閉)由呼叫端負責;
// 樣式沿用 .cardbox-context-menu 那套清單,綠色大按鈕不用了

type Props = {
  ids: string[]
  onClose: () => void
}

export function SelectionMenu({ ids, onClose }: Props) {
  const [tagInput, setTagInput] = useState('')
  const n = ids.length
  const aiOk = isAiReady()

  // 匯出動作:成功 / 取消 / 失敗都給 toast,避免桌面版「按了沒反應」
  const fire = (label: string, fn: () => Promise<{ ok: boolean; reason?: string }>) => {
    onClose()
    Promise.resolve()
      .then(fn)
      .then((r) => {
        if (r.ok) appToast(`已匯出${label}`, 'success')
        else if (r.reason && r.reason !== '已取消') appToast(failMessage('匯出', r.reason), 'error')
      })
      .catch((err) => {
        console.error('[selection export]', err)
        appToast(failMessage('匯出', undefined, '再試一次;還是不行,換一個存檔的位置試試。'), 'error')
      })
  }

  // 複製筆記:照版面 / 連結順序合併加編號,只取筆記、原文區剝掉,貼進 Word 就是成稿素材
  const copyNotes = async () => {
    onClose()
    const r = await copyCombinedCards(ids)
    if (r.ok) appToast(`已複製 ${r.count} 張卡的筆記,到 Word 直接貼上`, 'success')
    else if (r.reason) appToast(failMessage('複製', r.reason), 'error')
  }

  const summarize = () => {
    if (!aiOk) return
    onClose()
    void summarizeSelection(ids)
  }

  // 合併檔:格式每次問(使用者選「每次讓我選」):確定 = .md,取消 = .txt
  const exportMerged = async () => {
    onClose()
    const md = await appConfirm('要匯出成哪種格式?', {
      title: '匯出格式',
      confirmLabel: 'Markdown (.md)',
      cancelLabel: '純文字 (.txt)',
    })
    const r = await exportCombinedCards(ids, md ? 'md' : 'txt')
    if (r.ok) appToast(`已匯出合併檔(${r.count} 卡)`, 'success')
    else if (r.reason && r.reason !== '已取消') appToast(failMessage('匯出', r.reason), 'error')
  }
  const exportPdf = () => fire(` ${n} 頁 PDF`, () => exportCardsAsPdf(ids))
  const exportSeparate = () => fire(` ${n} 個 .md`, () => exportSelectedCardsAsSeparateFiles(ids))
  const exportPng = () => fire(` ${n} 張 PNG`, () => exportCardsAsPng(ids))

  // 批次加 tag:寫進每張卡的 metadata.tags(已有同 tag 跳過),一筆複合 history
  const addTag = (raw: string) => {
    const tag = raw.trim().replace(/^#+/, '').trim()
    if (!tag) return
    const cardStore = useCardStore.getState()
    useTagStore.getState().registerTag(tag)
    const entries: MetadataBatchEntry[] = []
    for (const id of ids) {
      const card = cardStore.cards.get(id)
      if (!card) continue
      const existing = extractCardTags(card)
      if (existing.includes(tag)) continue
      entries.push({ id, before: { tags: existing }, after: { tags: [...existing, tag] } })
    }
    applyMetadataBatch(entries)
    setTagInput('')
    appToast(`已把 #${tag} 加到 ${n} 張卡`, 'success')
    onClose()
  }
  const onTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // IME 守衛:注音 / 拼音按 Enter 選字不是提交
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') {
      e.preventDefault()
      addTag(tagInput)
    }
    if (e.key === 'Escape') onClose()
  }

  // 批次染色:一次批次 set + 一筆複合 history,Ctrl+Z 整批還原
  const setColor = (color: string | null) => {
    const cardStore = useCardStore.getState()
    const entries: MetadataBatchEntry[] = []
    for (const id of ids) {
      const card = cardStore.cards.get(id)
      if (!card) continue
      entries.push({ id, before: { color: card.metadata.color }, after: { color } })
    }
    applyMetadataBatch(entries)
    onClose()
  }

  const remove = () => {
    onClose()
    // 共用 helper:一筆複合 history,Ctrl+Z 或 toast 的「復原」一次整批回來;不跳確認框
    deleteCards(ids)
    useSelectionStore.getState().clear()
  }

  return (
    <>
      <div className="cardbox-context-menu-section-label">選中 {n} 張卡</div>
      <button
        type="button"
        onClick={() => void copyNotes()}
        title="照版面 / 連結順序合併加編號,只取標題與筆記、不含原文區,貼進 Word 直接用"
      >
        <span className="icon"><IconCopy /></span>
        <span className="label">複製筆記(不含原文)</span>
        <span className="shortcut">Ctrl+C</span>
      </button>
      <button
        type="button"
        onClick={summarize}
        disabled={!aiOk}
        title={aiOk ? `用 AI 摘要這 ${n} 張卡的共同主題,生成一張新卡` : aiUnavailableHint()}
        data-ai-button="summarize"
      >
        <span className="icon"><IconAi /></span>
        <span className="label">摘要成一張卡</span>
      </button>
      <div className="cardbox-context-menu-divider" />
      <div className="cardbox-context-menu-section-label">匯出</div>
      <button type="button" onClick={() => void exportMerged()} title="照版面 / 連結順序合成一個檔(含原文區),標題自動加流水號">
        <span className="icon"><IconDoc /></span>
        <span className="label">合併成一個檔(.md / .txt)</span>
      </button>
      <button type="button" onClick={exportPdf}>
        <span className="icon"><IconDoc /></span>
        <span className="label">PDF({n} 頁)</span>
      </button>
      <button type="button" onClick={exportSeparate} title="每張卡各存一個 .md,放進你選的資料夾">
        <span className="icon"><IconFolder /></span>
        <span className="label">每卡一個 .md(資料夾)</span>
      </button>
      <button type="button" onClick={exportPng}>
        <span className="icon"><IconImage /></span>
        <span className="label">每卡一張 PNG</span>
      </button>
      <div className="cardbox-context-menu-divider" />
      <div className="cardbox-context-menu-section-label">標記</div>
      <div className="cardbox-selmenu-tagrow">
        <input
          type="text"
          className="cardbox-mst-input"
          placeholder="加 tag 到這些卡(不用 #),Enter"
          value={tagInput}
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={onTagKeyDown}
          onMouseDown={(e) => e.stopPropagation()}
        />
      </div>
      <ColorSwatchRow className="cardbox-context-menu-colors" onPick={setColor} />
      <div className="cardbox-context-menu-divider" />
      <button type="button" className="danger" onClick={() => void remove()}>
        <span className="icon"><IconTrash /></span>
        <span className="label">刪除 {n} 張卡</span>
        <span className="shortcut">Del</span>
      </button>
    </>
  )
}
