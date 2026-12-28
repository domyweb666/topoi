import { useEffect, useState } from 'react'
import { fetchAttachment } from './supportApi'
import { MAX_IMAGE_BYTES } from './supportConfig'
import { existingToken } from './supportIdentity'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const MAX_SIDE = 2400

// 一律重畫成 JPEG:縮小,順便把 EXIF(拍攝位置)丟掉。透明底補白,GIF 只留第一格
export async function prepareImage(file: Blob): Promise<Blob> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('只收 PNG、JPG、WebP、GIF，換一張試試。')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('這張圖讀不進來，換一張試試。')
  })
  try {
    let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    // 正常一次就過;超過 5MB 才再縮
    for (let i = 0; i < 5; i++, scale *= 0.7) {
      const blob = await draw(bitmap, scale)
      if (blob && blob.size <= MAX_IMAGE_BYTES) return blob
    }
  } finally {
    bitmap.close()
  }
  throw new Error('這張圖太大了，截小一點再附。')
}

function draw(bitmap: ImageBitmap, scale: number): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
}

// 這次開著的對話裡讀過的圖。離開對話就清掉,不佔記憶體
const blobs = new Map<string, Blob>()
export const rememberImage = (path: string, blob: Blob) => void blobs.set(path, blob)
export const forgetImages = () => blobs.clear()

export function useBlobUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) return
    const next = URL.createObjectURL(blob)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 網址要跟 effect 的清除成對,才放得掉
    setUrl(next)
    return () => {
      URL.revokeObjectURL(next)
      setUrl(null)
    }
  }, [blob])
  return url
}

// 附圖要帶 Authorization,不能把網址直接給 <img>
export function useAttachment(path: string): { blob: Blob | null; failed: boolean; retry: () => void } {
  const [blob, setBlob] = useState<Blob | null>(() => blobs.get(path) ?? null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (blobs.has(path)) return
    let alive = true
    void (async () => {
      try {
        const token = await existingToken()
        if (!token) return
        const got = await fetchAttachment(token, path)
        if (!alive) return
        blobs.set(path, got)
        setBlob(got)
      } catch {
        if (alive) setFailed(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [path, attempt])
  return {
    blob,
    failed,
    retry: () => {
      setFailed(false)
      setAttempt((n) => n + 1)
    },
  }
}
