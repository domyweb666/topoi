import { test, expect } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const SHOTS = path.resolve(__dirname, '..', 'playwright-report-shots')

// 階段 6 批次 B 驗收
// B1 numbered:打 1. + 空白 → 自動編號
// B2 todo:打 - [ ] + 空白 → checkbox,勾選後 F5 仍勾
// B3 table:slash → table 3×3 出現
// B4 highlight:==螢光== 變底色黃
// B5 wikilink:打 [[ → 搜尋選一張卡 → 紫 chip,點跳轉

// 右鍵空白 → 新卡片(雙擊建卡已移除,2026-06)。新卡是 '# ' 標題並進編輯,
// 按 Enter 移到空白內文行,markdown 快捷(1. / - [ ] / == / /table / [[)才會觸發。
async function newCardEnter(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x: 600, y: 500 } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click()
  await page.waitForSelector('.cardbox-card-editor')
  await page.keyboard.press('Enter')
}

test('B1:打 "1. " 觸發 numbered list,序號出現', async ({ page }) => {
  await newCardEnter(page)
  await page.keyboard.type('1. ')
  await page.keyboard.type('first')
  await page.waitForTimeout(120)
  // 確認 numbered marker 出現
  await expect(page.locator('.cardbox-numbered-marker').first()).toBeVisible()
  await expect(page.locator('.cardbox-numbered-marker').first()).toContainText('1.')
  await page.screenshot({ path: path.join(SHOTS, 'b1-numbered.png') })
})

test('B2:打 "- [ ] " 觸發 todo,可勾選', async ({ page }) => {
  await newCardEnter(page)
  await page.keyboard.type('- [ ] ')
  await page.keyboard.type('todo content')
  await page.waitForTimeout(120)
  // checkbox 出現
  const checkbox = page.locator('.cardbox-todo-checkbox input[type="checkbox"]').first()
  await expect(checkbox).toBeVisible()
  await expect(checkbox).not.toBeChecked()
  await checkbox.check()
  await expect(checkbox).toBeChecked()
  // 註:原本還測「F5 後仍勾」,但 e2e 跑瀏覽器記憶體 adapter,reload 必清空,
  // 持久化只有桌面 fs 版才有意義(同 smoke 的 autosave 測試),這段移到桌面手動驗收。
  await page.screenshot({ path: path.join(SHOTS, 'b2-todo.png') })
})

test('B3:slash menu 選 Table 3×3,table 元素出現', async ({ page }) => {
  await newCardEnter(page)
  await page.keyboard.type('/table')
  await page.waitForSelector('.cardbox-slash-menu')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(150)
  await expect(page.locator('.cardbox-table').first()).toBeVisible()
  // 預設模板有 3 個 th(空 cell 但 th 仍存在)
  await expect(page.locator('.cardbox-table thead th')).toHaveCount(3)
  await page.screenshot({ path: path.join(SHOTS, 'b3-table.png') })
})

test('B4:打 "==xxx==" 變綠底 mark(預設色)', async ({ page }) => {
  await newCardEnter(page)
  await page.keyboard.type('==重點==')
  await page.waitForTimeout(120)
  const mark = page.locator('.cardbox-card-editor mark').first()
  await expect(mark).toBeVisible()
  await expect(mark).toContainText('重點')
  const bg = await mark.evaluate((el) => getComputedStyle(el).backgroundColor)
  // 預設 highlight = green:#cbecdc ≈ rgb(203, 236, 220)
  expect(bg).toMatch(/203,\s*236,\s*220/)
  await page.screenshot({ path: path.join(SHOTS, 'b4-highlight.png') })
})

test('B5:打 "[[" 跳搜尋,選一張歡迎卡 → 綠 chip,點 chip 跳轉', async ({ page }) => {
  await newCardEnter(page)
  // 打 [[ → 開啟 cardref menu
  await page.keyboard.type('[[')
  await page.waitForTimeout(150)
  await expect(page.locator('.cardbox-cardref-menu')).toBeVisible()
  // Enter 選第一筆(預設 active=0,空 query 時是「最近 updatedAt」清單)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  // chip 出現(現在是品牌綠系,不是早期的紫色)
  const chip = page.locator('.cardbox-card-ref').first()
  await expect(chip).toBeVisible()
  // 移開 hover 避免抓到 :hover 的綠 #c8ecdb
  await page.mouse.move(0, 0)
  await page.waitForTimeout(50)
  const bg = await chip.evaluate((el) => getComputedStyle(el).backgroundColor)
  // 綠 chip:預設 var(--cb-accent-bg)=rgba(31,138,91,0.12),hover=#c8ecdb(200,236,219)
  expect(bg).toMatch(/(?:31,\s*138,\s*91)|(?:200,\s*236,\s*219)/)
  await page.screenshot({ path: path.join(SHOTS, 'b5-cardref-chip.png') })
  // 退出當前編輯,點 chip 應跳到目標卡
  // (chip 是 inline void 在 wrapper 內,直接 click)
  await chip.click()
  await page.waitForTimeout(300)
  // 應有編輯中的卡片(目標卡進入編輯)
  await expect(page.locator('.cardbox-card-editor').first()).toBeVisible()
})
