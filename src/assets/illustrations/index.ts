// 藕記插圖(2026-10-29,多米用 ChatGPT 依 docs 裡的提示詞生成)。
// 原圖 1254px PNG 已裁邊、縮成顯示尺寸的 2 倍並轉 WebP(每張 8–27KB),
// 原檔不進 repo;宣傳用的大圖在 docs/brand/marketing/,不進 App bundle。
// 空白板、沒有標籤、沒有連結、時光機這四張 2026-11-15 換成會動的吉祥物(src/mascot/),
// 不再 import,所以不進 bundle;webp 檔還留在這個資料夾,要換回來把 import 加回去就好
import sinSpace from './sin-space.webp'
import sinSerendipity from './sin-serendipity.webp'
import sinLinks from './sin-links.webp'
// 新手上路三張是不透明的照片場景,深色模式換另一組(2026-11-03 多米生的深色桌面版)
import sinSpaceDark from './sin-space-dark.webp'
import sinSerendipityDark from './sin-serendipity-dark.webp'
import sinLinksDark from './sin-links-dark.webp'

export const ILLUSTRATIONS = {
  sinSpace,
  sinSerendipity,
  sinLinks,
  sinSpaceDark,
  sinSerendipityDark,
  sinLinksDark,
} as const
