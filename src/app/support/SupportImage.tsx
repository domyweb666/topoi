import { IconImage } from '../toolbarIcons'
import { useAttachment, useBlobUrl } from './supportImages'
import { useSupportStore } from './supportStore'

// 對話裡的一張圖:點了放大看
export function SupportPicture({ blob }: { blob: Blob }) {
  const url = useBlobUrl(blob)
  return (
    <button
      type="button"
      className="cardbox-support-shot"
      aria-label="附上的截圖，放大來看"
      onClick={() => useSupportStore.setState({ viewer: blob })}
    >
      {url && <img src={url} alt="" />}
    </button>
  )
}

export function SupportAttachment({ path }: { path: string }) {
  const { blob, failed, retry } = useAttachment(path)
  if (blob) return <SupportPicture blob={blob} />
  if (failed) {
    return (
      <button type="button" className="cardbox-support-shot is-empty" onClick={retry}>
        圖片讀不出來，點一下再試
      </button>
    )
  }
  return (
    <span className="cardbox-support-shot is-empty" role="img" aria-label="截圖讀取中">
      <IconImage width={18} height={18} />
      截圖
    </span>
  )
}

export function SupportViewer({ blob }: { blob: Blob }) {
  const url = useBlobUrl(blob)
  const close = () => useSupportStore.setState({ viewer: null })
  return (
    <div className="cardbox-support-layer" role="dialog" aria-modal="true" aria-label="放大的截圖" onClick={close}>
      {url && <img className="cardbox-support-viewer" src={url} alt="附上的截圖" />}
      <button type="button" className="ui-action" autoFocus onClick={close}>
        關閉
      </button>
    </div>
  )
}
