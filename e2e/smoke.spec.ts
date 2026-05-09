import { test, expect } from '@playwright/test'

// 每個 test 是獨立 browser context = 獨立 IndexedDB,
// 進站時會發現 DB 空 → 自動 seed 三張歡迎卡

test('app 載入,顯示三張歡迎卡', async ({ page }) => {
  await page.goto('/')
  // 等載入畫面消失
  await page.waitForSelector('[data-card]', { timeout: 10000 })
  await expect(page.locator('[data-card]')).toHaveCount(3)
})

test('HUD 顯示 cards 計數', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await expect(page.locator('.cardbox-hud')).toContainText('cards: 3')
})

test('Toolbar 三個匯出按鈕都在', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('.cardbox-toolbar button')
  // 階段 6 chunk C 後 Toolbar 多了「+ Section」「Today」前面兩顆,匯出按鈕從 index 2 開始
  const buttons = page.locator('.cardbox-toolbar button')
  await expect(buttons).toHaveCount(5)
  await expect(buttons.nth(2)).toContainText('.md')
  await expect(buttons.nth(3)).toContainText('PNG')
  await expect(buttons.nth(4)).toContainText('PDF')
})

test('SearchBar 全文搜尋找得到歡迎卡', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.locator('.cardbox-searchbar input').fill('歡迎')
  await expect(page.locator('.cardbox-search-result')).toHaveCount(1)
})

test('SearchBar 切到語意分頁徽章先顯示載模型', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  // 切到語意
  await page.locator('.cardbox-search-mode button', { hasText: '語意' }).click()
  // 第一次切會載模型,徽章該出現「載模型中…」
  await expect(page.locator('.cardbox-search-mode .badge')).toBeVisible()
})

test('Minimap 出現在右下', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('canvas.cardbox-minimap')
  await expect(page.locator('canvas.cardbox-minimap')).toBeVisible()
})

test('雙擊空白會新增一張卡片', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  // 雙擊一個遠離既有卡片的位置
  await page.locator('#cardbox-canvas-root').dblclick({ position: { x: 500, y: 500 } })
  await expect(page.locator('[data-card]')).toHaveCount(4)
})

test('點一下卡片 = 進入編輯模式', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.locator('[data-card]').first().click()
  await expect(page.locator('.cardbox-card-editor').first()).toBeVisible()
})

test('Slash menu:打 / 跳出選單', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  // 雙擊空白新增空白卡 + 進入編輯
  await page.locator('#cardbox-canvas-root').dblclick({ position: { x: 500, y: 500 } })
  await page.waitForSelector('.cardbox-card-editor')
  // 在編輯器內打 /
  await page.keyboard.type('/')
  await expect(page.locator('.cardbox-slash-menu')).toBeVisible()
  // 至少看到 Heading 1 / Bullet list 等項目
  await expect(page.locator('.cardbox-slash-menu')).toContainText('Heading 1')
  await expect(page.locator('.cardbox-slash-menu')).toContainText('Bullet list')
})

test('Esc 關閉 slash menu', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.locator('#cardbox-canvas-root').dblclick({ position: { x: 500, y: 500 } })
  await page.waitForSelector('.cardbox-card-editor')
  await page.keyboard.type('/')
  await expect(page.locator('.cardbox-slash-menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.cardbox-slash-menu')).not.toBeVisible()
})

test('編輯後 1 秒,F5 重整內容還在(autosave)', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  // 開新空白卡
  await page.locator('#cardbox-canvas-root').dblclick({ position: { x: 500, y: 500 } })
  await page.waitForSelector('.cardbox-card-editor')
  await page.keyboard.type('autosave-test-content')
  // 等防抖 + autosave debounce 完成
  await page.waitForTimeout(2000)
  // F5
  await page.reload()
  await page.waitForSelector('[data-card]')
  // 用搜尋找剛才打的字
  await page.locator('.cardbox-searchbar input').fill('autosave-test-content')
  await expect(page.locator('.cardbox-search-result')).toHaveCount(1)
})

test('Ctrl+K 全域聚焦搜尋框', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.keyboard.press('Control+k')
  // 搜尋輸入框應為 active element
  const isFocused = await page.locator('.cardbox-searchbar input').evaluate(
    (el) => document.activeElement === el,
  )
  expect(isFocused).toBe(true)
})
