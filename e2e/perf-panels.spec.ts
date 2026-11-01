import { test, expect, type Page } from '@playwright/test'

// 面板相關的多卡片壓測(2026-07-02)。perf-10000 只驗「面板全關」的平移,
// 這支補三個實際會卡的場景:
//   1. 10000 卡開卡片庫:牆鐘 + DOM tile 數(修復前 = 全量 render,會凍結數秒)
//   2. 卡片庫開著拖卡:每幀觸發面板全量重算,frame time 要守住
//   3. Tag 庫開著編輯打字:updateMd flush 觸發全量 tag 聚合,打字不能頓
//
// 跑法:npx playwright test perf-panels --project=chromium

const SEED = 10_000

async function startFrameSampler(page: Page): Promise<void> {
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
}

async function stopFrameSampler(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __sampling: boolean }
    w.__sampling = false
    const f = w.__frames.filter((d) => d > 0).sort((a, b) => a - b)
    const at = (p: number) => f[Math.min(f.length - 1, Math.floor(f.length * p))] ?? 0
    return { count: f.length, median: at(0.5), p95: at(0.95), max: f[f.length - 1] ?? 0 }
  })
}

async function gotoSeeded(page: Page): Promise<number> {
  const t0 = Date.now()
  await page.goto(`/?seed=${SEED}`)
  await page.waitForSelector('[data-card]', { timeout: 90_000 })
  await expect(page.locator('.cardbox-hud')).toContainText(`cards: ${SEED}`, { timeout: 10_000 })
  return Date.now() - t0
}

// 左側面板收合時從頂部工具列的側欄鈕打開;點開後預設落在 Tag 分頁
async function openLeftPanel(page: Page, tab: '標籤' | '所有卡片'): Promise<void> {
  await page.locator('.cardbox-toolbar-sidebar').click()
  await page.waitForSelector('.cardbox-left-sidebar', { timeout: 60_000 })
  await page.locator('.cardbox-left-sidebar nav button', { hasText: tab }).click()
}

test('10000 卡:開卡片庫不凍結,tile 有渲染上限', async ({ page }) => {
  test.setTimeout(180_000)
  await gotoSeeded(page)

  const t0 = Date.now()
  await openLeftPanel(page, '所有卡片')
  // grid 出現且至少畫出一批 tile 才算「可互動」
  await page.waitForSelector('.cardbox-library-grid [draggable], .cardbox-library-grid > div', {
    timeout: 120_000,
  })
  const openMs = Date.now() - t0
  const tileCount = await page.locator('.cardbox-library-grid > *').count()

  console.log(`[perf-panels] library open=${openMs}ms tiles=${tileCount}`)

  // 渲染上限:tile 數必須被 cap 住,不能把 10000 張全掛 DOM
  expect(tileCount).toBeLessThan(400)
  // 開面板要在 2 秒內可互動(headless 留餘裕)
  expect(openMs).toBeLessThan(2000)
})

test('10000 卡:卡片庫開著拖卡,frame time 守住', async ({ page }) => {
  test.setTimeout(180_000)
  await gotoSeeded(page)

  await openLeftPanel(page, '所有卡片')
  await page.waitForSelector('.cardbox-library-grid', { timeout: 120_000 })
  // 面板 render 完全穩定後再開始量
  await page.waitForTimeout(1000)

  // 找一張視口內的卡,從卡片中心往外拖(先動 5px 越過 DRAG_THRESHOLD)
  const card = page.locator('[data-card]').first()
  const box = await card.boundingBox()
  expect(box).not.toBeNull()
  if (!box) return
  const cx = box.x + box.width / 2
  const cy = box.y + Math.min(box.height / 2, 20)

  await startFrameSampler(page)
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 8, cy + 8, { steps: 2 })
  const t0 = Date.now()
  let i = 0
  while (Date.now() - t0 < 2000) {
    i++
    const x = cx + 8 + Math.round(Math.sin(i / 3) * 150)
    const y = cy + 8 + Math.round(Math.cos(i / 3) * 100)
    await page.mouse.move(x, y, { steps: 2 })
  }
  await page.mouse.up()
  const stats = await stopFrameSampler(page)

  console.log(
    `[perf-panels] drag-with-library frames=${stats.count} ` +
      `median=${stats.median.toFixed(1)}ms p95=${stats.p95.toFixed(1)}ms max=${stats.max.toFixed(1)}ms`,
  )
  expect(stats.median).toBeLessThan(32)
})

test('10000 卡:Tag 庫開著打字,updateMd flush 不卡頓', async ({ page }) => {
  test.setTimeout(180_000)
  await gotoSeeded(page)

  await openLeftPanel(page, '標籤')
  await page.waitForTimeout(500)

  // 雙擊進編輯(Slate lazy load,等 contenteditable 出現)。
  // 左側面板佔 360px,要挑一張完全在面板右邊的卡,不然 dblclick 被面板攔掉
  // 用滑鼠座標點卡片上半部,不用 locator.dblclick:卡高照三格貼合後(2026-11-02)常常比視窗還高,
  // locator 會先試著把整張卡捲進畫面,白板不能捲、被拉回原位,Playwright 就一直等不到「穩定」
  const cards = page.locator('[data-card]')
  const total = await cards.count()
  let at: { x: number; y: number } | null = null
  for (let i = 0; i < total; i++) {
    const b = await cards.nth(i).boundingBox()
    if (b && b.x > 420 && b.x + b.width < 1260 && b.y > 60 && b.y + 120 < 780) {
      at = { x: b.x + b.width / 2, y: b.y + 100 }
      break
    }
  }
  if (!at) throw new Error('找不到在左側面板右邊的卡')
  await page.mouse.dblclick(at.x, at.y)
  const editable = page.locator('[data-card] [contenteditable="true"]')
  await editable.waitFor({ timeout: 30_000 })
  await editable.click()

  await startFrameSampler(page)
  // 打字節奏:每 burst 打一小段,停 650ms 讓 500ms 防抖 flush → 觸發 tag 聚合。
  // 連續打字防抖不會 flush,量不到聚合成本,所以刻意留 pause。
  for (let burst = 0; burst < 4; burst++) {
    await page.keyboard.type(`效能壓測 #壓測tag${burst} 文字內容`, { delay: 30 })
    await page.waitForTimeout(650)
  }
  const stats = await stopFrameSampler(page)

  console.log(
    `[perf-panels] type-with-tagpane frames=${stats.count} ` +
      `median=${stats.median.toFixed(1)}ms p95=${stats.p95.toFixed(1)}ms max=${stats.max.toFixed(1)}ms`,
  )
  // flush 那幾幀是尖峰,看 p95;median 應該貼 16ms。
  // 100ms 的定位:修復前 tag 全量重聚合一次是數百 ms(p95 會爆),
  // 修復後實測 p95 ~67ms(Slate 每鍵正常工作 + headless 雜訊),取 100 留餘裕
  expect(stats.median).toBeLessThan(32)
  expect(stats.p95).toBeLessThan(100)
})
