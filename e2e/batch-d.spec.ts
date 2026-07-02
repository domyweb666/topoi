import { test, expect } from '@playwright/test'

// 階段 6 批次 D 驗收(web 環境;Tauri 路徑無法在 e2e 跑)
// D2:右鍵「問 AI…」按鈕在 web 版 disabled,tooltip 顯示「僅 Tauri 桌面版」
// D3:多選 ≥ 2 → Toolbar 出現「摘要 N 卡」按鈕,但 web 版 disabled

test('D2:右鍵選單「問 AI」項在 web 版 disabled', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')

  // 右鍵第一張卡
  const card = page.locator('[data-card]').first()
  await card.click({ button: 'right' })
  await page.waitForTimeout(150)

  const askAiBtn = page.locator('[data-ai-button="ask"]')
  await expect(askAiBtn).toBeVisible()
  await expect(askAiBtn).toBeDisabled()
  // tooltip 提示需 Tauri
  const title = await askAiBtn.getAttribute('title')
  expect(title).toContain('Tauri')
})

test('D3:多選 2 張 → Toolbar 出現摘要按鈕(web 版 disabled)', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')

  // 退出可能的編輯
  await page.keyboard.press('Escape')

  // Ctrl+click 兩張多選
  const cards = page.locator('[data-card]')
  await cards.nth(0).click({ modifiers: ['Control'] })
  await cards.nth(1).click({ modifiers: ['Control'] })
  await page.waitForTimeout(100)

  // 「摘要」按鈕已改版:搬進 MultiSelectToolbar、改名「問 AI」、不再 disabled
  // (web 版點擊時 toast 提示改用桌面版)。斷言 repoint 到現行 UI。
  const askAiBtn = page.locator('.cardbox-mst-btn[title^="問 AI"]')
  await expect(askAiBtn).toBeVisible()
  const title = await askAiBtn.getAttribute('title')
  expect(title).toContain('2 張卡')
})

test('D3:沒選任何卡時 Toolbar 不顯示摘要按鈕', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')

  // 退出編輯 + 清選擇
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)

  // 一開始沒選,MultiSelectToolbar(含問 AI 鈕)不該存在
  await expect(page.locator('.cardbox-mst-btn')).toHaveCount(0)
})
