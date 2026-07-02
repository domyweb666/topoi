import { test, expect, type Page } from '@playwright/test'

// 打字手感診斷(2026-07-02):面板全關、10000 卡,單卡編輯連續打字。
// 量兩件事:
//   1. frame time 分布(median / p95 / max)
//   2. CDP CPU profile → 各函式 self time 排行,直接指出熱點
// 這支是診斷工具,平常 suite 跑到它也只驗 median < 32ms 的低標。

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

type ProfileNode = {
  id: number
  callFrame: { functionName: string; url: string; lineNumber: number }
}
type Profile = {
  nodes: ProfileNode[]
  samples?: number[]
  timeDeltas?: number[]
}

function topSelfTime(profile: Profile, topN: number): string[] {
  const selfMicros = new Map<number, number>()
  const samples = profile.samples ?? []
  const deltas = profile.timeDeltas ?? []
  for (let i = 0; i < samples.length; i++) {
    const id = samples[i]
    selfMicros.set(id, (selfMicros.get(id) ?? 0) + (deltas[i] ?? 0))
  }
  const byId = new Map(profile.nodes.map((n) => [n.id, n]))
  return Array.from(selfMicros.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([id, micros]) => {
      const n = byId.get(id)
      const fn = n?.callFrame.functionName || '(anonymous)'
      const url = n?.callFrame.url.split('/').slice(-2).join('/') || ''
      const line = n != null ? `:${n.callFrame.lineNumber}` : ''
      return `${(micros / 1000).toFixed(1).padStart(8)}ms  ${fn}  ${url}${line}`
    })
}

test('10000 卡:面板全關純打字 — frame 分布 + CPU 熱點', async ({ page }) => {
  test.setTimeout(240_000)
  await page.goto(`/?seed=${SEED}`)
  await page.waitForSelector('[data-card]', { timeout: 90_000 })
  await expect(page.locator('.cardbox-hud')).toContainText(`cards: ${SEED}`, { timeout: 10_000 })
  // 等預載 chunk / 背景初始化沉澱
  await page.waitForTimeout(2500)

  // 挑一張視口中間的卡,單擊直接進編輯(新語意)
  const cards = page.locator('[data-card]')
  const total = await cards.count()
  let card = cards.first()
  for (let i = 0; i < total; i++) {
    const b = await cards.nth(i).boundingBox()
    if (b && b.x > 100 && b.x + b.width < 1200 && b.y > 80 && b.y + 60 < 700) {
      card = cards.nth(i)
      break
    }
  }
  await card.click()
  const editable = page.locator('[data-card] [contenteditable="true"]')
  await editable.waitFor({ timeout: 30_000 })

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
  await cdp.send('Profiler.start')
  await startFrameSampler(page)

  // 連續打字 ~5 秒:一般文字 + 換行(觸發 auto-fit 長高)+ 行內 markdown
  for (let i = 0; i < 3; i++) {
    await page.keyboard.type(`打字手感診斷第${i}輪,量測每一鍵的主執行緒成本。`, { delay: 30 })
    await page.keyboard.press('Enter')
    await page.keyboard.type(`加一點 **粗體** 與 inline 內容連續輸入不停頓。`, { delay: 30 })
  }

  const stats = await stopFrameSampler(page)
  const { profile } = (await cdp.send('Profiler.stop')) as { profile: Profile }

  console.log(
    `[perf-typing] frames=${stats.count} median=${stats.median.toFixed(1)}ms ` +
      `p95=${stats.p95.toFixed(1)}ms max=${stats.max.toFixed(1)}ms`,
  )
  console.log('[perf-typing] CPU self-time top 20:')
  for (const line of topSelfTime(profile, 20)) console.log('  ' + line)

  expect(stats.median).toBeLessThan(32)
})
