import { useEffect, useRef, useState } from 'react'
import { isMac } from '../platform'
import { IconImage } from '../toolbarIcons'
import { send } from './supportActions'
import { MAX_BODY } from './supportConfig'
import { IMAGE_TYPES, prepareImage, useBlobUrl } from './supportImages'
import { EMPTY_DRAFT, isBlocked, setDraft, useSupportStore } from './supportStore'

type Props = { ticketKey: string; placeholder: string; tall?: boolean }

export function SupportComposer({ ticketKey, placeholder, tall }: Props) {
  const draft = useSupportStore((s) => s.drafts[ticketKey] ?? EMPTY_DRAFT)
  const blocked = useSupportStore((s) => isBlocked(s, ticketKey))
  const preview = useBlobUrl(draft.image)
  const [problem, setProblem] = useState('')
  const [preparing, setPreparing] = useState(false)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // 只在焦點沒有主人時接手;用鍵盤在左邊分類走動的人不該被拉走
    const el = textRef.current
    if (!el || document.activeElement !== document.body) return
    el.focus()
    // 帶著草稿回來時接在最後面寫,瀏覽器預設停在開頭
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])

  const length = draft.text.trim().length
  const tooLong = length > MAX_BODY
  const canSend = (length > 0 || draft.image !== null) && !tooLong && !blocked && !preparing

  const attach = async (file: Blob | null | undefined) => {
    if (!file) return
    setProblem('')
    setPreparing(true)
    try {
      setDraft(ticketKey, { image: await prepareImage(file) })
    } catch (err) {
      setProblem(err instanceof Error ? err.message : '這張圖讀不進來，換一張試試。')
    } finally {
      setPreparing(false)
    }
  }

  return (
    <div className={'cardbox-support-composer' + (tall ? ' is-tall' : '')}>
      <textarea
        ref={textRef}
        aria-label="訊息內容"
        placeholder={placeholder}
        value={draft.text}
        onChange={(e) => setDraft(ticketKey, { text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return
          // 注音選字中的 Enter 是選字。Safari 系的 webview 在選完那一刻 isComposing 已經是 false,
          // 只剩 keyCode 229 認得出來
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
          e.preventDefault()
          if (canSend && !e.repeat) send(ticketKey)
        }}
        onPaste={(e) => {
          // 從網頁或 Word 複製文字時,剪貼簿常常同時有一張圖:有文字就照貼文字
          if (e.clipboardData.getData('text/plain')) return
          const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'))
          if (!file) return
          e.preventDefault()
          void attach(file)
        }}
      />
      {draft.image && (
        <div className="cardbox-support-attached">
          {preview && <img src={preview} alt="要附上的截圖" />}
          <button type="button" className="ui-btn is-sm" onClick={() => setDraft(ticketKey, { image: null })}>
            拿掉這張圖
          </button>
        </div>
      )}
      {(problem || tooLong) && (
        <p className="cardbox-support-error" role="alert">
          {tooLong ? `超過 ${MAX_BODY} 字了（現在 ${length} 字），分成兩則傳。` : problem}
        </p>
      )}
      <div className="cardbox-support-tools">
        <button type="button" className="ui-btn" disabled={preparing} onClick={() => fileRef.current?.click()}>
          <IconImage width={16} height={16} />
          {draft.image ? '換一張截圖' : '附上截圖'}
        </button>
        <span className="cardbox-support-hint">{preparing ? '圖片處理中…' : '也可以直接貼上'}</span>
        <span className="cardbox-support-gap" />
        <span className="cardbox-support-hint is-key">{isMac ? '⌘' : 'Ctrl'}+Enter</span>
        <button type="button" className="ui-action is-primary" disabled={!canSend} onClick={() => send(ticketKey)}>
          傳送
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        hidden
        accept={IMAGE_TYPES.join(',')}
        onChange={(e) => {
          const file = e.target.files?.[0]
          // 清掉才能連選同一個檔
          e.target.value = ''
          void attach(file)
        }}
      />
    </div>
  )
}
