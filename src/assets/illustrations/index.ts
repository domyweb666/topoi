// 藕記插圖(2026-10-29,多米用 ChatGPT 依 docs 裡的提示詞生成)。
// 原圖 1254px PNG 已裁邊、縮成顯示尺寸的 2 倍並轉 WebP(每張 8–27KB),
// 原檔不進 repo;宣傳用的大圖在 docs/brand/marketing/,不進 App bundle。
import emptyBoard from './empty-board.webp'
import emptyTags from './empty-tags.webp'
import emptyLinks from './empty-links.webp'
import timeMachine from './time-machine.webp'
import sinSpace from './sin-space.webp'
import sinSerendipity from './sin-serendipity.webp'
import sinLinks from './sin-links.webp'
// 新手上路三張是不透明的照片場景,深色模式換另一組(2026-11-03 多米生的深色桌面版)
import sinSpaceDark from './sin-space-dark.webp'
import sinSerendipityDark from './sin-serendipity-dark.webp'
import sinLinksDark from './sin-links-dark.webp'

export const ILLUSTRATIONS = {
  emptyBoard,
  emptyTags,
  emptyLinks,
  timeMachine,
  sinSpace,
  sinSerendipity,
  sinLinks,
  sinSpaceDark,
  sinSerendipityDark,
  sinLinksDark,
} as const
