// 支援對話的設定(2026-12-28)。契約:官網 repo 的 docs/支援對話-API.md
export const APP_SLUG = 'ouji'
const SITE = 'https://domyweb.org'

// 開發時可以用 VITE_SUPPORT_BASE_URL 指到本機的假伺服器或本機官網。
// 打包時 DEV 是 false,整段會被 vite 拿掉,正式版一定連 domyweb.org
export const SUPPORT_BASE: string =
  (import.meta.env.DEV && (import.meta.env.VITE_SUPPORT_BASE_URL as string | undefined)) || SITE

// 指到本機時,代碼、同意、草稿都另存一份:不然在本機試傳一次,
// 之後用正式網址開 app 就會以為「傳過訊息了」而開始連網
export const IS_DEV_SITE = SUPPORT_BASE !== SITE
export const LS_PREFIX = IS_DEV_SITE ? 'cardbox.supportDev.' : 'cardbox.support.'

export const MAX_BODY = 4000
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const POLL_MS = 20_000
export const UNREAD_THROTTLE_MS = 60_000
