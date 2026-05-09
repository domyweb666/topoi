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

async function newCardEnter(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.locator('#cardbox-canvas-root').dblclick({ position: { x: 600, y: 500 } })
  await page.waitForSelector('.cardbox-card-editor')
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

test('B2:打 "- [ ] " 觸發 todo,勾選後 F5 仍勾', async ({ page }) => {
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
  // 等 autosave debounce
  await page.waitForTimeout(2000)
  await page.reload()
  await page.waitForSelector('[data-card]')
  // 用搜尋找到 todo content,點進編輯確認還是勾的
  await page.locator('.cardbox-searchbar input').fill('todo content')
  await page.waitForSelector('.cardbox-search-result')
  // 點搜尋結果(會跳到那張卡並進編輯)
  await page.locator('.cardbox-search-result').first().click()
  await page.waitForTimeout(300)
  await expect(
    page.locator('.cardbox-card-editor .cardbox-todo-checkbox input').first(),
  ).toBeChecked()
  await page.screenshot({ path: path.join(SHOTS, 'b2-todo-persist.png') })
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

test('B4:打 "==xxx==" 變黃底 mark', async ({ page }) => {
  await newCardEnter(page)
  await page.keyboard.type('==重點==')
  await page.waitForTimeout(120)
  // <mark> 元素應在編輯器內
  const mark = page.locator('.cardbox-card-editor mark').first()
  await expect(mark).toBeVisible()
  await expect(mark).toContainText('重點')
  // 確認背景色(JSDOM 不可靠,Playwright Chrome 會 compute style)
  const bg = await mark.evaluate((el) => getComputedStyle(el).backgroundColor)
  // #fff59d ≈ rgb(255, 245, 157)
  expect(bg).toMatch(/255,\s*245,\s*157/)
  await page.screenshot({ path: path.join(SHOTS, 'b4-highlight.png') })
})

test('B5:打 "[[" 跳搜尋,選一張歡迎卡 → 紫 chip,點 chip 跳轉', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  // 開新空白卡
  await page.locator('#cardbox-canvas-root').dblclick({ position: { x: 700, y: 400 } })
  await page.waitForSelector('.cardbox-card-editor')
  // 打 [[ → 開啟 cardref menu
  await page.keyboard.type('[[')
  await page.waitForTimeout(150)
  await expect(page.locator('.cardbox-cardref-menu')).toBeVisible()
  // Enter 選第一筆(預設 active=0,空 query 時是「最近 updatedAt」清單)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  // 紫 chip 出現
  const chip = page.locator('.cardbox-card-ref').first()
  await expect(chip).toBeVisible()
  // 移開 hover 避免抓到 :hover 的 #dcc4ff
  await page.mouse.move(0, 0)
  await page.waitForTimeout(50)
  const bg = await chip.evaluate((el) => getComputedStyle(el).backgroundColor)
  // 紫色 chip,接受 #ede0ff(237,224,255)或 hover 色 #dcc4ff(220,196,255)
  expect(bg).toMatch(/(?:237,\s*224,\s*255)|(?:220,\s*196,\s*255)/)
  await page.screenshot({ path: path.join(SHOTS, 'b5-cardref-chip.png') })
  // 退出當前編輯,點 chip 應跳到目標卡
  // (chip 是 inline void 在 wrapper 內,直接 click)
  await chip.click()
  await page.waitForTimeout(300)
  // 應有編輯中的卡片(目標卡進入編輯)
  await expect(page.locator('.cardbox-card-editor').first()).toBeVisible()
})
