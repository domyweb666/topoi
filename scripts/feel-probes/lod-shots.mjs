// 中景外觀截圖(docs/lod-redesign-2026-11-01.md 第 1 期驗收):seed=400,固定幾個 zoom 各拍一張。
//   TOPOI_PORT=5177 SHOT_DIR=<資料夾> node scripts/feel-probes/lod-shots.mjs <label>
// 改前改後各跑一次(label 不同),並排看中景標題讀不讀得到;HUD 文字一起印出來看 DOM / canvas 張數
import { chromium } from 'playwright'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
const label = process.argv[2] ?? 'shot'
const port = process.env.TOPOI_PORT ?? 5173
// TOPOI_QUERY='&links=1' 加連線負載;ZOOMS='0.3,0.1' 換要拍的倍率
const extra = process.env.TOPOI_QUERY ?? ''
const zooms = (process.env.ZOOMS ?? '0.5,0.3,0.2,0.15').split(',').map(Number)
const dir = process.env.SHOT_DIR ?? path.join(os.tmpdir(), 'topoi-feel-probes')
fs.mkdirSync(dir, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
await page.goto(`http://localhost:${port}/?seed=400${extra}`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(800)
const out = {}
for (const z of zooms) {
  await page.evaluate(([z]) => window.__cardboxTest.panToWorld(3200, 3200, z), [z])
  await page.waitForTimeout(1500)
  out[z] = await page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
  await page.screenshot({ path: path.join(dir, `${label}-${z}.png`) })
}
// 中央 400×300 放大看一張卡的細節
await page.evaluate(() => window.__cardboxTest.panToWorld(3200, 3200, 0.3))
await page.waitForTimeout(1200)
await page.screenshot({ path: path.join(dir, `${label}-0.3-crop.png`), clip: { x: 440, y: 250, width: 400, height: 300 } })
console.log(JSON.stringify({ label, dir, ...out }, null, 1))
await browser.close()
