// 從卡片庫拖卡到白板 — 用 dataTransfer 傳 cardId
// 自訂 MIME type 避免跟瀏覽器原生 text/html 拖曳衝突
export const LIBRARY_DRAG_MIME = 'application/x-cardbox-card-id'
