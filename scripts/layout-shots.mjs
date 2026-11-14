// 版面重排的改前改後截圖。用法:node scripts/layout-shots.mjs <名字> [port]
// 拍 1280×800 與 500×700 兩種寬度,存到 .uiux-win/06-版面重排/截圖/<名字>-<寬>.png。
// 內建瀏覽器分頁只有 800 寬,拍不到 1280 的整個版面,所以另外用 Playwright 拍。
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const name = process.argv[2] ?? 'shot'
const port = process.argv[3] ?? '5173'
const dir = '.uiux-win/06-版面重排/截圖'
mkdirSync(dir, { recursive: true })

const browser = await chromium.launch()
for (const [w, h] of [[1280, 800], [500, 700]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  await page.goto(`http://localhost:${port}/`)
  await page.waitForSelector('.cardbox-toolbar')
  await page.waitForTimeout(800)
  // 歡迎卡在遠處,先整板塞進畫面,畫面上才有卡可以對照
  await page.mouse.click(w / 2, h / 2 + 150)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+Digit1')
  await page.waitForTimeout(900)
  if (process.argv[4] === 'panels') {
    await page.click('.cardbox-toolbar-sidebar')
    await page.click('.cardbox-dock button[aria-pressed]')
    await page.waitForTimeout(500)
  }
  await page.screenshot({ path: `${dir}/${name}-${w}.png` })
  await page.close()
}
await browser.close()
console.log(`[layout-shots] ${name} 拍好了`)
