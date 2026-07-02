import { test, expect, chromium, type Page } from '@playwright/test'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

// 桌面版 F5 持久化驗收 —— 補上 smoke 那條「僅桌面 fs 版適用」的缺口。
// 跑法:npm run test:e2e:desktop(scripts/desktop-e2e.mjs 會啟動 tauri:dev 並帶
// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port,再帶 TOPOI_CDP_PORT 跑本檔)。
// 沒設 TOPOI_CDP_PORT(一般 npm run test:e2e)整組直接 skip,不影響瀏覽器版全綠。
//
// 資料安全:桌面 app 連的是多米的真實資料。測試第一步就把 cardbox.dataDir
// 指到臨時資料夾再 reload,全程只寫臨時資料夾;結束(含失敗)一定還原並 reload 回真資料。

const CDP_PORT = process.env.TOPOI_CDP_PORT

async function newCardViaMenu(page: Page, x = 600, y = 450): Promise<void> {
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x, y } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click()
  await page.waitForSelector('.cardbox-card-editor')
}

async function waitAppReady(page: Page): Promise<void> {
  await page.waitForSelector('#cardbox-canvas-root', { timeout: 30_000 })
}

test('桌面版:編輯後 F5 重整內容還在(fs adapter autosave)', async () => {
  test.skip(!CDP_PORT, '需要真桌面 app:npm run test:e2e:desktop')
  test.setTimeout(120_000)

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`)
  const ctx = browser.contexts()[0]
  const page = ctx.pages().find((p) => p.url().includes('localhost:5173'))
  if (!page) throw new Error('CDP 連上了,但找不到 localhost:5173 的 app 頁面')

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'topoi-e2e-'))
  const origDataDir = await page.evaluate(() => localStorage.getItem('cardbox.dataDir'))

  try {
    // 轉到臨時資料夾,確保不碰真資料
    await page.evaluate((dir) => localStorage.setItem('cardbox.dataDir', dir), tmpDir)
    await page.reload()
    await waitAppReady(page)

    const marker = `F5-持久化-${Date.now()}`
    await newCardViaMenu(page)
    await page.keyboard.type(marker)
    await page.keyboard.press('Escape')
    // autosave 1s debounce + index.json 50ms 節流 + fs 寫入,多留餘裕
    await page.waitForTimeout(3000)

    await page.reload()
    await waitAppReady(page)
    await expect(page.locator('[data-card]', { hasText: marker })).toBeVisible({
      timeout: 15_000,
    })

    // 臨時資料夾裡真的有 .md 檔(不是只靠記憶體撐過 reload)
    const cardsDir = path.join(tmpDir, 'cardbox', 'cards')
    const mdFiles = fs.existsSync(cardsDir)
      ? fs.readdirSync(cardsDir).filter((f) => f.endsWith('.md'))
      : []
    expect(mdFiles.length).toBeGreaterThan(0)
  } finally {
    // 無論成敗都把 app 還原回真資料
    await page.evaluate((orig) => {
      if (orig === null) localStorage.removeItem('cardbox.dataDir')
      else localStorage.setItem('cardbox.dataDir', orig)
    }, origDataDir)
    await page.reload()
    await waitAppReady(page)
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
