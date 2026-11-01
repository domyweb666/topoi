import { test, expect, type Page } from '@playwright/test'

// 右鍵空白 → 空白卡片。用空白卡片而不是新卡片:新卡片套三格筆記模板、會封頂在 720,
// 拉長拉短的行為要在「沒有原文區、會一路長高」的卡上測才看得出來。
// 空白卡片是標題帶版位,捲動的是第二格(contenteditable 本身),外框永遠 overflow:hidden
async function newCardViaMenu(page: Page, x = 600, y = 240): Promise<void> {
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x, y } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: '空白卡片' }).click()
  await page.waitForSelector('.cardbox-card-editor')
}

async function dragHandleBy(page: Page, handle: ReturnType<Page['locator']>, dy: number) {
  const box = (await handle.boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx, cy + dy, { steps: 12 })
  await page.mouse.up()
}

// 使用者主動把長卡拉短 → 進手動高度模式:卡片記住高度、卡內可捲動;
// 雙擊上/下把手 → 回到自動貼合內容高度。
test('拉下緣把手把長卡拉短:高度記住 + 卡內可捲動;雙擊回自動', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  // 建在偏上方:2026-11-02 卡片字級放大(內文 17 / 行高 1.8)後卡片長高,下緣把手要留在 720 高的視窗內
  await newCardViaMenu(page, 600, 150)

  const card = page.locator('[data-editing="true"]').first()
  const notes = card.locator('[contenteditable="true"]')

  // 打進內容把卡撐高,但控制在視窗內(下緣把手要拖得到)
  await page.keyboard.type('標題 5555')
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Enter')
    await page.keyboard.type(`第 ${i} 行 424242`)
  }
  const tallH = (await card.boundingBox())!.height
  expect(tallH).toBeGreaterThan(300)

  // 抓下緣把手往上拉 180px → 拉短
  const sHandle = card.locator('.cardbox-resize-s')
  await dragHandleBy(page, sHandle, -180)

  // 高度應明顯變短
  const shortH = (await card.boundingBox())!.height
  expect(shortH).toBeLessThan(tallH - 120)

  // 手動模式:內容格 overflow 是 auto,且內容超出 → 可捲動(scrollHeight > clientHeight)
  const manual = await notes.evaluate((el) => ({
    overflowY: getComputedStyle(el).overflowY,
    scrollable: el.scrollHeight > el.clientHeight + 2,
  }))
  expect(manual.overflowY).toBe('auto')
  expect(manual.scrollable).toBe(true)

  // auto-fit 不該把它撐回去:再等一下,高度維持拉短後的值
  await page.waitForTimeout(300)
  const stillShort = (await card.boundingBox())!.height
  expect(Math.abs(stillShort - shortH)).toBeLessThan(20)

  // 雙擊下緣把手 → 回自動高度,卡片長回貼合內容(明顯比拉短時高)
  await sHandle.dblclick()
  await expect
    .poll(async () => (await card.boundingBox())!.height)
    .toBeGreaterThan(shortH + 150)

  // 回自動後不再捲動(clientHeight 已涵蓋 scrollHeight)
  await expect
    .poll(() => notes.evaluate((el) => el.scrollHeight <= el.clientHeight + 2))
    .toBe(true)
})
