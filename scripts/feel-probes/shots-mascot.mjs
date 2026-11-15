// 吉祥物四個出現位置的截圖(淺色、深色各一組)。先 npm run dev,再
//   TOPOI_PORT=5174 node scripts/feel-probes/shots-mascot.mjs
// 只截圖不判斷:造型好不好看要人看。截圖放在系統暫存資料夾的 topoi-feel-probes/。
import { chromium } from 'playwright'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

const S = path.join(os.tmpdir(), 'topoi-feel-probes')
fs.mkdirSync(S, { recursive: true })
const URL = `http://localhost:${process.env.TOPOI_PORT ?? 5173}/`
const browser = await chromium.launch()

for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: scheme })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(URL)
  await page.waitForSelector('.cardbox-dock')
  const shot = (name, clip) => page.screenshot({ path: path.join(S, `mascot-${name}-${scheme}.png`), clip })
  const boxOf = async (sel, pad = 24) => {
    const b = await page.locator(sel).first().boundingBox()
    return { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + pad * 2, height: b.height + pad * 2 }
  }

  // 1. 時光機提示卡
  await page.click('[data-coach="timemachine.try"]')
  await page.waitForTimeout(900)
  await shot('timemachine', await boxOf('.cardbox-timemachine-hud'))

  // 2. 操作提示的頭像 + AI 回覆中
  await page.click('.cardbox-dock button:has-text("問 AI")')
  await page.waitForTimeout(900)
  await shot('coach', await boxOf('.cardbox-coach-card'))
  await page.keyboard.press('Escape')
  await page.evaluate(async () => {
    const { useChatStore, newChatMessage } = await import('/src/ai/chatStore.ts')
    const conv = [...useChatStore.getState().conversations.values()][0]
    useChatStore.getState().addMessage(conv.id, newChatMessage('user', '這幾張卡有什麼共通點?'))
    useChatStore.getState().addMessage(conv.id, newChatMessage('assistant', '', true))
  })
  await page.waitForTimeout(700)
  await shot('thinking', await boxOf('.cardbox-ai-panel-thread', 0))
  await page.click('.cardbox-ai-panel-collapse')

  // 3. 沒有標籤(左側卡片庫的標籤分頁)
  await page.click('.cardbox-toolbar-sidebar')
  await page.waitForTimeout(500)
  if (await page.locator('.cardbox-empty-illus').count()) await shot('empty-tags', await boxOf('.cardbox-empty-illus', 16))
  await page.click('.cardbox-toolbar-sidebar')

  // 4. 空白板:把卡片清光
  await page.evaluate(async () => {
    const { useCardStore } = await import('/src/store/cardStore.ts')
    const { useLinkStore } = await import('/src/link/linkStore.ts')
    useLinkStore.getState().hydrate([])
    useCardStore.getState().hydrate([], [])
  })
  await page.waitForTimeout(900)
  await shot('empty-board', await boxOf('.cardbox-empty-board-inner'))
  await page.screenshot({ path: path.join(S, `mascot-page-${scheme}.png`) })
  console.log(scheme, 'errors:', errors)
  await ctx.close()
}
await browser.close()
console.log('截圖在', S)
