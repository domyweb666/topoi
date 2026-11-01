import { test, expect, type Page } from '@playwright/test'

// 右鍵空白 → 選單 → 「新卡片」:2026-06 後唯一的建卡路徑(雙擊建卡已移除,commit 189717)。
// 建出來的卡 md 預設 '# ' 並立刻進編輯,所以回傳前等到 .cardbox-card-editor 出現。
async function newCardViaMenu(page: Page, x = 600, y = 450): Promise<void> {
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x, y } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click()
  await page.waitForSelector('.cardbox-card-editor')
}

// 瀏覽器版走記憶體 adapter,每個 test 的獨立 context 一進站都是空資料
// → 自動 seed 四張歡迎卡

test('app 載入,顯示四張歡迎卡', async ({ page }) => {
  await page.goto('/')
  // 等載入畫面消失
  await page.waitForSelector('[data-card]', { timeout: 10000 })
  await expect(page.locator('[data-card]')).toHaveCount(4)
})

test('HUD 顯示 cards 計數', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await expect(page.locator('.cardbox-hud')).toContainText('cards: 4')
})

// (移除)舊的「Toolbar 三個匯出按鈕都在」:頂部 Toolbar 已不再掛載(Toolbar.tsx 變死碼),
// .md/PNG/PDF 匯出按鈕從 UI 拿掉了。測一個不存在的 UI 沒意義 → 整條劃掉。
// 註:Toolbar.tsx 是否該刪是另一個清理議題,不在這次「對齊測試」範圍。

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
  await expect(page.locator('.cardbox-searchbar .badge')).toBeVisible()
})

test('Minimap 在內容超出視口時出現', async ({ page }) => {
  // minimap 只在「縮太遠」或「內容範圍大於視口」時顯示(Minimap.tsx shouldShow)。
  // 3 張歡迎卡塞得進視口 → 不顯示;seed 一堆卡讓內容鋪滿超出視口 → 才會出現。
  // 11-01 起預設收合,只露一顆地圖鈕;點開才有 canvas
  await page.goto('/?seed=500')
  await page.waitForSelector('[data-card]')
  await expect(page.locator('canvas.cardbox-minimap')).toHaveCount(0)
  await page.locator('.cardbox-minimap-toggle').click()
  await expect(page.locator('canvas.cardbox-minimap')).toBeVisible()
})

test('右鍵空白 → 新卡片 會新增一張卡', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page)
  await expect(page.locator('[data-card]')).toHaveCount(5)
})

test('單擊卡片 = 直接進編輯(2026-07-02 反轉 8802dce)', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.locator('[data-card]').first().click()
  await expect(page.locator('.cardbox-card-editor').first()).toBeVisible()
})

test('單擊卡片,游標落在點擊的那一行(不是文末)', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page)
  await page.keyboard.type('落點測試標題')
  await page.keyboard.press('Enter')
  await page.keyboard.type('第二行內文,游標不該跑來這裡')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cardbox-card-editor')).toHaveCount(0)

  // 點第一行的字 → 進編輯後游標應落在第一行;
  // 若 enterPoint 沒生效,fallback 會把游標放到文末(第二行)→ 測試失敗
  await page.locator('[data-card]').getByText('落點測試標題').click()
  await page.waitForSelector('.cardbox-card-editor')
  await expect
    .poll(async () =>
      page.evaluate(() => window.getSelection()?.anchorNode?.textContent ?? ''),
    )
    .toContain('落點測試標題')
})

test('雙擊卡片 = 進入編輯模式', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.locator('[data-card]').first().dblclick()
  await expect(page.locator('.cardbox-card-editor').first()).toBeVisible()
})

test('Slash menu:打 / 跳出選單', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page)
  // 新卡是 '# ' 標題,游標在標題;換到空白內文行再打 / 才會觸發 slash menu
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await expect(page.locator('.cardbox-slash-menu')).toBeVisible()
  await expect(page.locator('.cardbox-slash-menu')).toContainText('標題 1')
  await expect(page.locator('.cardbox-slash-menu')).toContainText('項目清單')
})

test('Esc 關閉 slash menu', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page)
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await expect(page.locator('.cardbox-slash-menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.cardbox-slash-menu')).not.toBeVisible()
})

// 持久化(autosave + F5 還在)只有桌面 fs adapter 才有意義 —— e2e 跑的瀏覽器版用
// 記憶體 adapter(browserAdapter.ts),reload 一定清空,沒得測。
// 桌面版持久化已有真測試:e2e/desktop-f5.spec.ts(npm run test:e2e:desktop 對真 app 跑)。

test('按 ? 開快捷鍵總表,Esc 關閉;編輯中打 ? 不觸發', async ({ page }) => {
  // 2026-07-05 快捷鍵表收編進設定 modal 的「快捷鍵」分頁,
  // 舊獨立浮層 .cardbox-shortcuts-panel 已不存在,改斷言表格本體
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.keyboard.press('?')
  await expect(page.locator('.cardbox-shortcuts-body')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.cardbox-shortcuts-body')).toHaveCount(0)

  // 編輯器內打 ? 是正常打字,不該彈面板
  await newCardViaMenu(page)
  await page.keyboard.type('?')
  await expect(page.locator('.cardbox-shortcuts-body')).toHaveCount(0)
})

// M31:「全域只有一個 Slate 編輯器 + 切卡時 flush 前一張」兩條資料安全不變量的直接測試。
// CLAUDE.md §3.2:切換編輯卡片時先觸發前一張的儲存,再切換 editingCardId;
// 多編輯器並存正是 Heptabase 卡 100 張的根因,flush 漏了則是掉字。
test('切卡編輯:不等 checkpoint 直接點卡 B,卡 A 的字有存住且全頁只有一個編輯器', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page)
  const marker = `單編輯器flush驗證${Date.now()}`
  await page.keyboard.type(marker)
  // 不按 Esc、不等 5 秒 checkpoint,直接點另一張卡(單擊即進編輯,8802dce)
  await page.locator('[data-card]', { hasText: '歡迎' }).first().click()
  // 卡 A 的 unmount flush 要把剛打的字寫回 store → 靜態視圖看得到
  await expect(page.locator('[data-card]', { hasText: marker })).toBeVisible()
  // 全頁面同時只能有一個 Slate 編輯器(含 contenteditable 實例)
  await expect(page.locator('.cardbox-card-editor')).toHaveCount(1)
  await expect(page.locator('[contenteditable="true"]')).toHaveCount(1)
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

// 2026-10-29:打完字立刻開放大編輯,剛打的字不能消失。
// 以前放大編輯 mount 時從 store 讀內容,小卡編輯器還沒過 5 秒 checkpoint,
// 讀到舊內容;關掉放大編輯後白板上也看不到那些字。修法在 uiStore.setFullscreenCardId 先 flush。
test('打字後立刻開放大編輯:字有帶過去,關掉後白板上也還在', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  // 用頂部工具列的「新卡片」:建在可見白板中央,不會像右鍵那樣點到既有卡片
  await page.locator('.cardbox-toolbar-btn.is-primary').click()
  await page.waitForSelector('.cardbox-card-editor')
  const marker = `放大編輯不吃字${Date.now()}`
  await page.keyboard.type(marker)
  // 不等 checkpoint,直接按卡片工具列的「開啟為全螢幕」
  await page.locator('[data-editing="true"] [title^="開啟為全螢幕"]').click()
  await expect(page.locator('.cardbox-fullscreen-body')).toContainText(marker)
  // 放大編輯裡在標題後面再補一段,立刻關掉,兩段都要留在白板上
  await page.locator('.cardbox-fullscreen-body', { hasText: marker }).getByText(marker).click()
  await page.keyboard.press('End')
  // 編輯器剛掛上會自己把游標擺到定位,等它落定再打,字才不會被拆到兩處
  await page.waitForTimeout(400)
  await page.keyboard.press('End')
  await page.keyboard.type('又一段')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cardbox-fullscreen')).toHaveCount(0)
  await expect(page.locator('#cardbox-canvas-root')).toContainText(marker)
  await expect(page.locator('#cardbox-canvas-root')).toContainText('又一段')
})
