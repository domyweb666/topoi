// 面板開著時白板的成本(2026-11-15 版面重排第 3 片)。先 npm run dev,再
//   node scripts/feel-probes/panel-cost.mjs [seed=5000] [label] [port=5173]
// 開卡片庫與 AI 助理後量兩件事:DOM 上掛了幾張卡、平移時的幀間隔。
// 面板改成浮動之後 InfiniteCanvas 的可見寬度不再扣面板寬,這支用來看多畫的卡要付多少。
// 改前改後要交錯跑(memory:LOD 效能量測方法);vsync 關掉,幀間隔才等於每幀工作量。
import { chromium } from 'playwright'
const seed = Number(process.argv[2] ?? 5000)
const label = process.argv[3] ?? ''
const port = process.argv[4] ?? '5173'
const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${port}/?seed=${seed}`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(1200)
await page.click('.cardbox-toolbar-sidebar')
await page.click('.cardbox-dock button[aria-pressed]')
await page.waitForTimeout(600)

const hud = await page.textContent('.cardbox-hud')
const dom = await page.locator('.cardbox-card').count()

await page.evaluate(() => {
  window.__frames = []
  let last = performance.now()
  const tick = (now) => {
    window.__frames.push(now - last)
    last = now
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})
// 中鍵拖著白板來回平移 3 秒
await page.mouse.move(640, 400)
await page.mouse.down({ button: 'middle' })
const t0 = Date.now()
let i = 0
while (Date.now() - t0 < 3000) {
  i++
  await page.mouse.move(640 + Math.sin(i / 12) * 300, 400 + Math.cos(i / 9) * 150)
}
await page.mouse.up({ button: 'middle' })
const f = (await page.evaluate(() => window.__frames)).slice(5).sort((a, b) => a - b)
const q = (p) => f[Math.floor(f.length * p)].toFixed(1)
console.log(
  `[panel-cost] ${label} seed=${seed} DOM卡=${dom} 幀數=${f.length} p50=${q(0.5)}ms p90=${q(0.9)}ms 最慢=${f[f.length - 1].toFixed(1)}ms | ${hud}`,
)
await browser.close()
