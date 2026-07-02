import { test, expect, type Page } from '@playwright/test'

// 連線負載壓測(2026-07-02)。perf-10000 的假資料是零連線,所以「10000 卡 60fps」
// 的結論不含 LinkRenderer / linkStore 的成本。這支補三個場景:
//   1. 10000 卡 + ~1.6 萬條連線:載入 + 視口內連線數有界 + 平移 frame time
//   2. 樞紐卡(220 條連線)進視口:一卡拖出幾百條線的極端情況,拖卡 frame time
//   3. linkStore mutation 耗時:目前 addLink 是 O(全部連線) 重算索引,量單次成本
//
// 跑法:npx playwright test perf-links --project=chromium
// 測試鉤子:?seed= 模式下 App 會掛 window.__cardboxTest(panToWorld / linkCount / timeAddLink)

const SEED = 10_000
// 跟 fakeData.ts 的樞紐卡公式一致:hubIdx = floor(n/5*h + n/10),取 h=0 → 1000
const HUB_IDX = Math.floor(SEED / 10)
const COLS = Math.ceil(Math.sqrt(SEED))
const STRIDE = 320
const HUB_WX = (HUB_IDX % COLS) * STRIDE + 140 // 卡寬 280 的中心
const HUB_WY = Math.floor(HUB_IDX / COLS) * STRIDE + 150

type TestHook = {
  __cardboxTest: {
    panToWorld: (wx: number, wy: number, zoom?: number) => void
    linkCount: () => number
    timeAddLink: () => number
  }
}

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

async function gotoSeededWithLinks(page: Page): Promise<number> {
  const t0 = Date.now()
  await page.goto(`/?seed=${SEED}&links=1`)
  await page.waitForSelector('[data-card]', { timeout: 90_000 })
  await expect(page.locator('.cardbox-hud')).toContainText(`cards: ${SEED}`, { timeout: 10_000 })
  // 測試鉤子在 initApp 尾端才掛上,HUD 出現不代表 init 全部完成 — 明確等鉤子
  await page.waitForFunction(
    () => Boolean((window as unknown as { __cardboxTest?: unknown }).__cardboxTest),
    undefined,
    { timeout: 30_000 },
  )
  return Date.now() - t0
}

// 在空白區來回拖曳平移 ~2 秒,持續觸發視口變化
async function panAround(page: Page, cx: number, cy: number): Promise<void> {
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  const t0 = Date.now()
  let i = 0
  while (Date.now() - t0 < 2000) {
    i++
    const x = cx + Math.round(Math.sin(i / 3) * 200)
    const y = cy + Math.round(Math.cos(i / 3) * 150)
    await page.mouse.move(x, y, { steps: 2 })
  }
  await page.mouse.up()
}

test('10000 卡 + 連線:載入 + 視口連線有界 + 平移 frame time', async ({ page }) => {
  test.setTimeout(180_000)
  const loadMs = await gotoSeededWithLinks(page)

  const linkTotal = await page.evaluate(() =>
    (window as unknown as TestHook).__cardboxTest.linkCount(),
  )
  // 1.5 條/卡的期望值(邊界卡少一點)+ 5×220 樞紐,至少要破萬
  expect(linkTotal).toBeGreaterThan(10_000)

  // 視口虛擬化:DOM 上的 [data-link] 只能是「視口相關」的連線,不是 1.6 萬全掛
  const domLinks = await page.locator('[data-link]').count()
  expect(domLinks).toBeLessThan(1000)

  await startFrameSampler(page)
  await panAround(page, 1000, 650)
  const stats = await stopFrameSampler(page)

  console.log(
    `[perf-links] load=${loadMs}ms links=${linkTotal} domLinks=${domLinks} ` +
      `pan frames=${stats.count} median=${stats.median.toFixed(1)}ms ` +
      `p95=${stats.p95.toFixed(1)}ms max=${stats.max.toFixed(1)}ms`,
  )
  expect(stats.median).toBeLessThan(32)
})

test('樞紐卡 220 連線進視口:拖卡 frame time', async ({ page }) => {
  test.setTimeout(180_000)
  await gotoSeededWithLinks(page)

  // 相機跳到樞紐卡正中,220 條線全部進渲染範圍
  await page.evaluate(
    ([wx, wy]) => (window as unknown as TestHook).__cardboxTest.panToWorld(wx, wy, 1),
    [HUB_WX, HUB_WY],
  )
  await page.waitForTimeout(500)

  const domLinks = await page.locator('[data-link]').count()
  // 樞紐卡在視口 → 它的 220 條線都要畫(即使另一端在視口外)
  expect(domLinks).toBeGreaterThan(200)

  // 拖樞紐卡本體:每幀 220 條貝茲曲線重算 + SVG 更新,是連線渲染的最壞情況
  const hubCard = page.locator(`[data-card="seed-${HUB_IDX}"]`)
  await expect(hubCard).toBeVisible()
  const box = await hubCard.boundingBox()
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
    `[perf-links] hub domLinks=${domLinks} drag frames=${stats.count} ` +
      `median=${stats.median.toFixed(1)}ms p95=${stats.p95.toFixed(1)}ms max=${stats.max.toFixed(1)}ms`,
  )
  expect(stats.median).toBeLessThan(32)
})

test('鳥瞰 zoom 0.05:視口罩住大半板子時的連線渲染', async ({ page }) => {
  test.setTimeout(180_000)
  await gotoSeededWithLinks(page)

  // 板子約 32000×32000(100×100 卡、stride 320)。跳到正中央、縮到最遠,
  // 視口世界範圍 25600×16000 → 約半數卡片可見。卡片走 Canvas LOD 不掛 DOM,
  // 但連線是 SVG 跨 tier 全畫 — 這裡是連線 DOM 數的最壞情況。
  await page.evaluate(() =>
    (window as unknown as TestHook).__cardboxTest.panToWorld(16_000, 16_000, 0.05),
  )
  await page.waitForTimeout(800)

  const domLinks = await page.locator('[data-link]').count()

  await startFrameSampler(page)
  await panAround(page, 640, 400)
  const stats = await stopFrameSampler(page)

  console.log(
    `[perf-links] zoom0.05 domLinks=${domLinks} pan frames=${stats.count} ` +
      `median=${stats.median.toFixed(1)}ms p95=${stats.p95.toFixed(1)}ms max=${stats.max.toFixed(1)}ms`,
  )
  expect(stats.median).toBeLessThan(32)
})

test('linkStore mutation:1.6 萬條連線時 addLink 單次耗時', async ({ page }) => {
  test.setTimeout(180_000)
  await gotoSeededWithLinks(page)

  // 量 10 次取中位數(第一次可能有 JIT 暖身)
  const times: number[] = []
  for (let i = 0; i < 10; i++) {
    const ms = await page.evaluate(() =>
      (window as unknown as TestHook).__cardboxTest.timeAddLink(),
    )
    times.push(ms)
  }
  times.sort((a, b) => a - b)
  const median = times[Math.floor(times.length / 2)]

  console.log(
    `[perf-links] addLink×10 median=${median.toFixed(2)}ms ` +
      `min=${times[0].toFixed(2)}ms max=${times[times.length - 1].toFixed(2)}ms`,
  )
  // 這是打字熱路徑(wikilink 同步)會走的成本,單次 > 16ms 就等於吃掉一整幀。
  // 先用寬鬆門檻記錄現況;若超標,修法是 linkStore 索引改增量更新。
  expect(median).toBeLessThan(100)
})
