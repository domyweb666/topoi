import { test, expect, type Page } from '@playwright/test'

// 右鍵空白 → 選單項(同 smoke.spec 的建卡路徑)
async function newCardViaMenu(page: Page, label: string, x = 600, y = 300): Promise<void> {
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x, y } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: label }).click()
  await page.waitForSelector('.cardbox-card-editor')
}

async function typeLines(page: Page, n: number, text: string): Promise<void> {
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Enter')
    await page.keyboard.type(`第 ${i} 行${text}`)
  }
}

// 回歸測試:編輯中的卡片不該冒出右側垂直捲軸(圖1 的 bug)。
// 內容變多時卡片自己長高(Heptabase 模式),而不是固定高度 + 內部捲動。
// 11-01 起新卡套三格筆記模板、會封頂,所以這條改用沒有原文區的「空白卡片」:
// 它是標題帶版位,第二格是捲動框(contenteditable 本身),但卡片會長高讓它不必捲
test('編輯卡片打多行:不出現右側捲軸,卡片改為長高', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page, '空白卡片')

  const card = page.locator('[data-editing="true"]').first()
  const editor = card.locator('.cardbox-card-editor')
  const notes = card.locator('[contenteditable="true"]')

  const heightBefore = (await card.boundingBox())!.height

  // 打進遠多於一屏的內容
  await page.keyboard.type('標題 555')
  await typeLines(page, 40, '內文 1111')

  // 高度應顯著長高(auto-fit 生效)
  await expect
    .poll(async () => (await card.boundingBox())!.height)
    .toBeGreaterThan(heightBefore + 200)

  // 外框永遠不捲
  const overflowY = await editor.evaluate((el) => getComputedStyle(el).overflowY)
  expect(overflowY).toBe('hidden')

  // 核心斷言:內容格的 clientHeight 已涵蓋 scrollHeight → 沒有被藏起來的內容、
  // 也不會出現捲軸,卡片高度確實貼合了內容(容忍 2px 次像素)
  await expect
    .poll(() => notes.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeLessThanOrEqual(2)
})

// 筆記卡(新卡片,有原文區):三格各有自己的高(2026-11-01 多米:區塊二、三分開)。
// 筆記格沒拖過時照內容長高,但封頂在 NOTES_AUTO_MAX_H(480),再長就自己捲;
// 原文格維持它自己的高,不會被筆記推出去
test('筆記卡打多行:筆記格封頂後自己捲,原文格不被擠掉', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page, '新卡片')

  const card = page.locator('[data-editing="true"]').first()
  const notes = card.locator('[contenteditable="true"]')
  await card.locator('.cardbox-source').waitFor()

  // 游標停在標題;往下一格(子彈)才開始打
  await page.keyboard.type('標題 777')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.type('子彈 0')
  await typeLines(page, 40, '子彈 2222')

  await expect
    .poll(() => notes.evaluate((el) => el.scrollHeight > el.clientHeight + 2))
    .toBe(true)
  expect((await notes.boundingBox())!.height).toBeLessThanOrEqual(480 + 2)
  expect(await notes.evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto')
  // 原文格還在卡片裡看得到,沒被筆記推出去
  const src = (await card.locator('.cardbox-source').boundingBox())!
  const box = (await card.boundingBox())!
  expect(src.y + 20).toBeLessThan(box.y + box.height)
})
