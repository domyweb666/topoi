import { test, expect, type Page } from '@playwright/test'

// 右鍵空白 → 新卡片(同 smoke.spec 的建卡路徑)
async function newCardViaMenu(page: Page, x = 600, y = 300): Promise<void> {
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x, y } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click()
  await page.waitForSelector('.cardbox-card-editor')
}

// 回歸測試:編輯中的卡片不該冒出右側垂直捲軸(圖1 的 bug)。
// 內容變多時卡片自己長高(Heptabase 模式),而不是固定高度 + 內部捲動。
test('編輯卡片打多行:不出現右側捲軸,卡片改為長高', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page)

  const editor = page.locator('.cardbox-card-editor').first()
  const card = page.locator('[data-editing="true"]').first()

  const heightBefore = (await card.boundingBox())!.height

  // 打進遠多於一屏的內容
  await page.keyboard.type('標題 555')
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Enter')
    await page.keyboard.type(`第 ${i} 行內文 1111`)
  }

  // 高度應顯著長高(auto-fit 生效)
  await expect
    .poll(async () => (await card.boundingBox())!.height)
    .toBeGreaterThan(heightBefore + 200)

  // 編輯器的 computed overflow 應為 hidden(不再 auto)
  const overflowY = await editor.evaluate((el) => getComputedStyle(el).overflowY)
  expect(overflowY).toBe('hidden')

  // 核心斷言:內容沒有溢出容器 → 不會有可捲動的捲軸。
  // overflow:hidden 下 scrollHeight 仍可能 > clientHeight,但因為卡片已長高貼合內容,
  // 兩者應該幾乎相等(容忍 2px 次像素),代表沒有被藏起來的內容、也沒有捲軸。
  // 核心斷言:內容不會被藏在捲軸後面 — clientHeight 已涵蓋 scrollHeight,
  // 代表沒有可捲動的溢出(= 不會出現右側捲軸),卡片高度確實貼合了內容。
  const { scrollH, clientH } = await editor.evaluate((el) => ({
    scrollH: el.scrollHeight,
    clientH: el.clientHeight,
  }))
  expect(scrollH).toBeLessThanOrEqual(clientH)
})
