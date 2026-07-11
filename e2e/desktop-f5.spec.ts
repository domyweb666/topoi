import { test, expect, chromium, type Browser, type Page } from '@playwright/test'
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
//
// 2026-07-11 調查後的兩條硬教訓(改動時不要退回舊寫法):
// 1. 還原必須放 afterEach,不能放 test 本體的 finally —— test timeout 後
//    所有 playwright 呼叫直接 reject,finally 裡的還原根本跑不完,
//    造成 dataDir 卡在已刪除的臨時資料夾(真 app 開起來變空白板)。
// 2. locator.click 預設沒有 timeout(吃滿整個 test timeout):hit-target
//    有東西擋住時會靜默卡 120 秒,錯誤訊息只剩「Test timeout exceeded」。
//    這裡的 click 一律給明確 timeout,卡住時 10 秒內就報出真正原因。

const CDP_PORT = process.env.TOPOI_CDP_PORT

async function newCardViaMenu(page: Page, x = 600, y = 450): Promise<void> {
  await page
    .locator('#cardbox-canvas-root')
    .click({ button: 'right', position: { x, y }, timeout: 10_000 })
  await page.waitForSelector('.cardbox-canvas-menu', { timeout: 10_000 })
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click({ timeout: 10_000 })
  await page.waitForSelector('.cardbox-card-editor', { timeout: 10_000 })
}

async function waitAppReady(page: Page): Promise<void> {
  await page.waitForSelector('#cardbox-canvas-root', { timeout: 30_000 })
}

let browser: Browser | undefined
let page: Page | undefined
let tmpDir: string | undefined
let origDataDir: string | null = null

test.afterEach(async () => {
  // 無論成敗(含 test timeout)都把 app 還原回真資料。
  // afterEach 有自己的時間預算,test 本體超時也照樣跑得完
  if (page) {
    await page.evaluate((orig) => {
      if (orig === null) localStorage.removeItem('cardbox.dataDir')
      else localStorage.setItem('cardbox.dataDir', orig)
    }, origDataDir)
    await page.reload({ timeout: 30_000 })
    await waitAppReady(page)
  }
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true })
  await browser?.close()
  browser = undefined
  page = undefined
  tmpDir = undefined
  origDataDir = null
})

test('桌面版:編輯後 F5 重整內容還在(fs adapter autosave)', async () => {
  test.skip(!CDP_PORT, '需要真桌面 app:npm run test:e2e:desktop')
  test.setTimeout(120_000)

  browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`)
  const ctx = browser.contexts()[0]
  page = ctx.pages().find((p) => p.url().includes('localhost:5173'))
  if (!page) throw new Error('CDP 連上了,但找不到 localhost:5173 的 app 頁面')

  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'topoi-e2e-'))
  const rawOrig = await page.evaluate(() => localStorage.getItem('cardbox.dataDir'))
  // 之前 timeout 沒還原成功的 run 會把 dataDir 卡在它的臨時資料夾;
  // 這種 stale 值視為「預設位置」(null → Roaming 真資料),不再把毒往下傳
  origDataDir = rawOrig !== null && /topoi-(e2e|dbg)/.test(rawOrig) ? null : rawOrig

  // 轉到臨時資料夾,確保不碰真資料
  await page.evaluate((dir) => localStorage.setItem('cardbox.dataDir', dir), tmpDir)
  await page.reload({ timeout: 30_000 })
  await waitAppReady(page)
  // 紅燈根因(2026-07-11):#cardbox-canvas-root 出現 ≠ 卡片 hydrate 完成,
  // seed 還在跑時右鍵不會開 canvas menu。跟 smoke 一樣等到歡迎卡出現再互動
  await page.waitForSelector('[data-card]', { timeout: 15_000 })

  const marker = `F5-持久化-${Date.now()}`
  await newCardViaMenu(page)
  await page.keyboard.type(marker)
  await page.keyboard.press('Escape')

  // L19:原本固定睡 3000ms 等「autosave 1s debounce + index.json 節流 + fs 寫入」,
  // 機器慢會假紅、機器快白等。改成直接輪詢磁碟:含 marker 的 .md 檔落地、
  // 且 index.json 已寫入該卡的 placement,才算存好(這正是驗收目標本身)。
  // 兩者缺一不可:調查中實測過「.md 已落地但 index 還沒」時 reload,
  // 卡片檔在但沒 placement,畫面上看不到 → 假紅
  const cardsDir = path.join(tmpDir, 'cardbox', 'cards')
  const indexPath = path.join(tmpDir, 'cardbox', 'index.json')
  await expect
    .poll(
      () => {
        if (!fs.existsSync(cardsDir) || !fs.existsSync(indexPath)) return 'not-yet'
        const mdFile = fs
          .readdirSync(cardsDir)
          .filter((f) => f.endsWith('.md'))
          .find((f) => fs.readFileSync(path.join(cardsDir, f), 'utf8').includes(marker))
        if (!mdFile) return 'md-not-written'
        const cardId = mdFile.replace(/\.md$/, '')
        return fs.readFileSync(indexPath, 'utf8').includes(cardId) ? 'saved' : 'index-stale'
      },
      { timeout: 15_000 },
    )
    .toBe('saved')

  await page.reload({ timeout: 30_000 })
  await waitAppReady(page)
  await expect(page.locator('[data-card]', { hasText: marker })).toBeVisible({
    timeout: 15_000,
  })
})
