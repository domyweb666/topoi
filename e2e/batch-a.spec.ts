import { test, expect } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// 階段 6 批次 A 驗收(自動截圖每條)
// 1. hover 卡片有頂工具列;v 摺疊只剩標題;↗ 居中放大
// 2. 卡片內任意處按住一個 block 拖到別處,順序對換,F5 後仍對
// 3. 純點擊 block 仍能正常進編輯、反白文字
// 4. Ctrl+\ 開 sidebar,看到 backlinks / outgoing
// 5. 卡內打 #深度工作,chip 出現

const SHOTS = path.resolve(__dirname, '..', 'playwright-report-shots')

test('批次 A1:hover 卡片頂部工具列 + 摺疊 + focus', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  const card = page.locator('[data-card]').first()
  await card.hover()
  await page.waitForTimeout(150)
  // 工具列出現
  const toolbar = card.locator('[data-card-toolbar]')
  await expect(toolbar).toBeVisible()
  // 二次重排:左群 2 (Fold/Open) + 右群 3 (More/AI/Connection) = 5
  await expect(toolbar.locator('button')).toHaveCount(5)
  await page.screenshot({ path: path.join(SHOTS, 'a1-toolbar.png'), fullPage: false })

  // 點 v 摺疊(直接 dispatch click 事件繞過 Toolbar 遮擋)
  await toolbar.locator('button').nth(0).dispatchEvent('click')
  await page.waitForTimeout(400)
  // collapsed 卡高 = CardView.COLLAPSED_HEIGHT(42px)。用 inline style 確認,
  // boundingBox 會包含 border / outline 故略有偏差
  await expect.poll(async () => {
    return await card.evaluate((el) => (el as HTMLElement).style.height)
  }, { timeout: 5000 }).toBe('42px')
  await page.screenshot({ path: path.join(SHOTS, 'a1-collapsed.png'), fullPage: false })

  // 再點工具列上的 v(現在符號是 ›)展開回去
  await toolbar.locator('button').nth(0).dispatchEvent('click')
  await page.waitForTimeout(300)
  const h2 = await card.evaluate((el) => (el as HTMLElement).style.height)
  expect(parseInt(h2, 10)).toBeGreaterThan(80)
})

test('批次 A3:Ctrl+\\ 開 sidebar 看到 backlinks / outgoing', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  // 雙擊一張卡進入編輯(歡迎卡有示範連結);單擊改成選取,commit 8802dce
  await page.locator('[data-card]').first().dblclick()
  await page.waitForTimeout(200)
  // Ctrl+\
  await page.keyboard.press('Control+\\')
  await page.waitForTimeout(150)
  await expect(page.locator('.cardbox-sidebar')).toBeVisible()
  // C2 後改成分頁式,Backlinks 是其中一個 tab 按鈕
  await expect(page.locator('[data-sidebar-tab="backlinks"]')).toContainText('Backlinks')
  await page.screenshot({ path: path.join(SHOTS, 'a3-sidebar.png'), fullPage: false })

  // Esc 直接關 sidebar(RightSidebar 自帶 Esc-close;
  // 舊寫法 Esc 後再 Ctrl+\ 等於又把它打開,斷言必紅)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  await expect(page.locator('.cardbox-sidebar')).toHaveCount(0)
})

// 卡面 tag chip 顯示已在後續重構移除(6e48af0 起 .cardbox-tag-chip 只剩 CSS 死碼);
// tag 功能現在走 Tag 庫 / tag 篩選(extractCardTags)。要不要恢復卡面 chip 由多米決定。
test.skip('批次 A4:打 #標籤 顯示 tag chip', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  // 進入第一張卡編輯,打一個 tag
  const card = page.locator('[data-card]').first()
  await card.dblclick() // 雙擊才進編輯(單擊改成選取,commit 8802dce)
  await page.waitForTimeout(300)
  // 在 Slate 編輯器裡輸入
  const editable = card.locator('[contenteditable="true"]')
  await editable.click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type(' #深度工作 ')
  await page.waitForTimeout(150)
  // 退出編輯
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  // 卡片改顯示 chip
  await expect(card.locator('.cardbox-tag-chip')).toContainText('深度工作')
  await page.screenshot({ path: path.join(SHOTS, 'a4-tag-chip.png'), fullPage: false })
})

test('批次 A2/A3:雙擊進入編輯,不誤觸 dnd', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  const card = page.locator('[data-card]').first()
  await card.dblclick() // 雙擊進編輯(單擊改成選取,commit 8802dce)
  await page.waitForTimeout(300)
  // 編輯器顯示
  await expect(card.locator('[contenteditable="true"]')).toBeVisible()
  await page.screenshot({ path: path.join(SHOTS, 'a2-dblclick-edits.png'), fullPage: false })
})
