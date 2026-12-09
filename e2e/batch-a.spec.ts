import { test, expect } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// 階段 6 批次 A 驗收(自動截圖每條)
// 1. 選取卡片才浮出頂工具列(2026-12-09 方向 A 第 5 期:滑過不再出現);v 摺疊只剩標題;↗ 居中放大
// 2. 卡片內任意處按住一個 block 拖到別處,順序對換,F5 後仍對
// 3. 純點擊 block 仍能正常進編輯、反白文字
// 4. Ctrl+\ 開 sidebar,看到 backlinks / outgoing
// 5. 卡內打 #深度工作,tag 出現在卡片資訊面板(17b903b 起卡面不再顯示 chip)

const SHOTS = path.resolve(__dirname, '..', 'playwright-report-shots')

test('批次 A1:選取卡片浮出頂部工具列 + 摺疊 + focus', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  const card = page.locator('[data-card]').first()
  const toolbar = card.locator('[data-card-toolbar]')
  const pill = toolbar.locator('.cardbox-card-ctool')
  // 只滑過不選:工具列不出現
  await card.hover()
  await page.waitForTimeout(150)
  await expect(pill).toHaveCSS('opacity', '0')
  // 單擊 = 選取,工具列浮出
  await card.click()
  await page.waitForTimeout(150)
  await expect(pill).toHaveCSS('opacity', '1')
  // 摺疊 / 全螢幕 / 語音 | 拉連線 / 問 AI / 更多 = 6
  // (Palette 已移到右鍵選單,對應 L17 刪掉的 .cardbox-card-toolbar-color;
  //  麥克風 2026-10-31 語音輸入加進來)
  await expect(toolbar.locator('button')).toHaveCount(6)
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
  // 2026-12-09 第 2 期:分頁拿掉,改成一欄往下捲,反向連結是「被這些卡連到」那一區
  await expect(page.locator('[data-info-section="backlinks"]')).toContainText('被這些卡連到')
  await page.screenshot({ path: path.join(SHOTS, 'a3-sidebar.png'), fullPage: false })

  // 側欄貼邊常駐後(第 2 期),編輯中按 Esc 只退出編輯,第二下才關側欄
  // (舊寫法 Esc 後再 Ctrl+\ 等於又把它打開,斷言必紅)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  await expect(page.locator('.cardbox-sidebar')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  await expect(page.locator('.cardbox-sidebar')).toHaveCount(0)
})

test('批次 A4:打 #標籤,卡片資訊面板顯示 tag', async ({ page }) => {
  // 17b903b 起卡面不再顯示 tag chip(.cardbox-tag-chip 已刪,L17),
  // tag 只在「卡片資訊」面板看得到 — 改斷言那裡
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
  // 右鍵 → 卡片資訊 → tag pill 出現(卡片可能本來就有其他 tag,用 hasText 過濾)
  await card.click({ button: 'right' })
  await page.locator('.cardbox-context-menu button', { hasText: '卡片資訊' }).click()
  await expect(page.locator('.cardbox-card-info-tag-pill', { hasText: '深度工作' })).toBeVisible()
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
