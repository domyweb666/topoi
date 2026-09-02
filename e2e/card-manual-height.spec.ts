import { test, expect, type Page } from '@playwright/test'

async function newCardViaMenu(page: Page, x = 600, y = 240): Promise<void> {
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x, y } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click()
  await page.waitForSelector('.cardbox-card-editor')
  // 新卡會套用預設模板(標題 / 子彈 / 虛線 / 原文 toggle,2026-08-26)。
  // 這幾個測試要的是「空白卡」的行為,先清空再重建一個空標題,
  // 讓起始狀態跟模板出現前一致。
  // 等 toggle 出現(模板整棵掛好)再動手。Ctrl+A 仍可能早於編輯器拿到焦點,
  // 所以重試幾次直到真的清空 —— 見 batch-a-dnd 早年就踩過的同一個賽跑。
  await page.locator('[data-editing="true"] .cardbox-toggle').waitFor()
  const blocks = page.locator('[data-editing="true"] .cardbox-block-wrap')
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Backspace')
    if ((await blocks.count()) <= 1) break
    await page.waitForTimeout(200)
  }
  await expect(blocks).toHaveCount(1)
  await page.keyboard.type('# ')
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
  await newCardViaMenu(page)

  const card = page.locator('[data-editing="true"]').first()
  const editor = page.locator('.cardbox-card-editor').first()

  // 打進內容把卡撐高,但控制在視窗內(下緣把手要拖得到)
  await page.keyboard.type('標題 5555')
  for (let i = 0; i < 12; i++) {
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

  // 手動模式:編輯器 overflow 變 auto,且內容超出 → 可捲動(scrollHeight > clientHeight)
  const manual = await editor.evaluate((el) => ({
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
  const backAuto = await editor.evaluate((el) => el.scrollHeight <= el.clientHeight + 2)
  expect(backAuto).toBe(true)
})
