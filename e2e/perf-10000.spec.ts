import { test, expect } from '@playwright/test'

// 10000 張卡壓測(2026-06-27)。CLAUDE.md 目標規模上限是 5000–10000 張,
// 階段 1 只驗到 5000,這支把規模拉到 10000 驗三件事:
//   1. 虛擬化:DOM 上的卡片數仍只有「視口內 + 緩衝」,不是 10000(否則必爆)
//   2. 平移 frame time:拖曳白板時 median frame < 一個合理門檻(60fps=16ms,留餘裕抓 32ms)
//   3. 載入時間:seed + hydrate + 首屏可互動的牆鐘
//
// 跑法:npx playwright test perf-10000 --project=chromium
// 注意:webServer 用 browserAdapter(記憶體),seed 走 ?seed=N flag,不碰 fs。

test('10000 張卡:虛擬化 + 平移 frame time', async ({ page }) => {
  test.setTimeout(120_000)

  const t0 = Date.now()
  await page.goto('/?seed=10000')
  await page.waitForSelector('[data-card]', { timeout: 90_000 })
  const loadMs = Date.now() - t0

  // HUD 應顯示 cards: 10000(全部在 store,只是沒全掛 DOM)
  await expect(page.locator('.cardbox-hud')).toContainText('cards: 10000', { timeout: 10_000 })

  // 虛擬化關卡:DOM 上的 [data-card] 遠少於 10000(視口內 + 緩衝)。
  // 1280×800 視口能塞的卡 + 200px 緩衝,抓 400 當天花板已很寬鬆。
  const domCards = await page.locator('[data-card]').count()
  expect(domCards).toBeLessThan(400)

  // frame time 取樣:先在頁面內開 rAF 取樣器,再用 Playwright 拖曳白板平移 ~2 秒。
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __sampling: boolean }
    w.__frames = []
    w.__sampling = true
    let last = performance.now()
    const loop = () => {
      const now = performance.now()
      w.__frames.push(now - last)
      last = now
      if (w.__sampling) requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  })

  // 在空白處按住左鍵拖曳 = 平移畫布(避開卡片,從右下空白區開始)
  await page.mouse.move(1000, 650)
  await page.mouse.down()
  const panStart = Date.now()
  let i = 0
  while (Date.now() - panStart < 2000) {
    i++
    // 來回畫圓式移動,持續觸發視口變化 → rbush 重查 + 重渲染
    const x = 1000 + Math.round(Math.sin(i / 3) * 200)
    const y = 650 + Math.round(Math.cos(i / 3) * 150)
    await page.mouse.move(x, y, { steps: 2 })
  }
  await page.mouse.up()

  const stats = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __sampling: boolean }
    w.__sampling = false
    const f = w.__frames.filter((d) => d > 0).sort((a, b) => a - b)
    const at = (p: number) => f[Math.min(f.length - 1, Math.floor(f.length * p))] ?? 0
    return { count: f.length, median: at(0.5), p95: at(0.95), max: f[f.length - 1] ?? 0 }
  })

  // 印出實際數字當驗收紀錄
  console.log(
    `[perf-10000] load=${loadMs}ms domCards=${domCards} ` +
      `frames=${stats.count} median=${stats.median.toFixed(1)}ms ` +
      `p95=${stats.p95.toFixed(1)}ms max=${stats.max.toFixed(1)}ms`,
  )

  // 平移 median frame < 32ms(至少 30fps)。headless 比真機略慢,門檻留餘裕。
  expect(stats.median).toBeLessThan(32)
})
