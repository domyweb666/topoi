import { test, expect, type Page } from '@playwright/test'

// M30:IME 守衛(src/card/ime.ts + useEditorCheckpoint)的 e2e 驗收。
// 真實中日韓輸入法沒辦法在自動化裡跑,用 CDP Input.imeSetComposition 模擬
// 組字中間態、Input.insertText 模擬選字 commit(觸發 compositionend)。
// 這裡測的是「現在的行為」,ime.ts 本體是 CLAUDE.md §5.4 的不可動邏輯:
//   1. 組字中間態(注音鍵序)不寫進卡片;commit 後的字才會存
//   2. 組字中 Ctrl+S 的 flushIfDirty 被守衛擋下(SaveIndicator 維持未存),
//      compositionend 後恢復可存
//   3. 組字中點空白退編輯:unmount flush(M14 刻意不守 IME)不丟已輸入的字
//      (不是按 Esc —— 組字中的 Esc 是「取消候選字」,useCanvasKeyboard 刻意放過,
//      2026-07-17 起就是這樣;舊版測試按 Esc 等的是舊行為,連紅四版才改)

async function newCardViaMenu(page: Page, x = 600, y = 450): Promise<void> {
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x, y } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click()
  await page.waitForSelector('.cardbox-card-editor')
}

// 模擬 IME 組字中間態:對焦點元素 fire compositionstart + compositionupdate,
// DOM 會顯示組字文字,但尚未 commit
async function setComposition(page: Page, text: string) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  })
  return cdp
}

test('IME:組字中間態不進卡片,commit 後的字才會存', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page)
  await page.keyboard.type('前綴')

  const cdp = await setComposition(page, 'ㄓㄨˋㄧㄣ')
  // 選字 commit:insertText 取代組字文字並觸發 compositionend
  await cdp.send('Input.insertText', { text: '注音' })

  await page.keyboard.press('Escape')
  await expect(page.locator('.cardbox-card-editor')).toHaveCount(0)

  const card = page.locator('[data-card]', { hasText: '前綴' })
  await expect(card).toContainText('注音')
  await expect(card).not.toContainText('ㄓㄨ')
})

test('IME:組字中 Ctrl+S 被守衛擋下,compositionend 後才存得進去', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page)
  await page.keyboard.type('守衛')
  // 打了字 → dirty 灰點
  await expect(page.locator('.cardbox-save-indicator.is-dirty')).toBeVisible()

  const cdp = await setComposition(page, 'ㄘㄜˋ')
  // 組字中 Ctrl+S:flushIfDirty 看到 isComposing() → 跳過,狀態仍是未存
  await page.keyboard.press('Control+s')
  await expect(page.locator('.cardbox-save-indicator.is-dirty')).toBeVisible()
  await expect(page.locator('.cardbox-save-indicator.is-saved')).toHaveCount(0)

  // commit(compositionend)後 Ctrl+S 恢復可存 → 綠勾
  await cdp.send('Input.insertText', { text: '測' })
  await page.keyboard.press('Control+s')
  await expect(page.locator('.cardbox-save-indicator.is-saved')).toBeVisible()
})

// 找一個沒有卡片蓋住的螢幕座標(點下去會被當「點空白」→ 退出編輯)
async function blankSpot(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll('[data-card]')].map((el) => el.getBoundingClientRect())
    for (let y = innerHeight - 60; y > 100; y -= 20) {
      for (let x = innerWidth - 400; x > 100; x -= 40) {
        const hit = boxes.some((b) => x >= b.left - 8 && x <= b.right + 8 && y >= b.top - 8 && y <= b.bottom + 8)
        if (!hit) return { x, y }
      }
    }
    return { x: 200, y: innerHeight - 40 }
  })
}

test('IME:組字中退編輯,已輸入的字不遺失(M14 unmount flush)', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await newCardViaMenu(page)
  await page.keyboard.type('不丟字')

  await setComposition(page, 'ㄕ')
  // 組字中按 Esc 是取消候選字,不會退編輯(useCanvasKeyboard 的 isComposing 守衛);
  // 先確認這件事,再用點空白讓編輯器 unmount
  await page.keyboard.press('Escape')
  await expect(page.locator('.cardbox-card-editor')).toHaveCount(1)

  const spot = await blankSpot(page)
  await page.mouse.click(spot.x, spot.y)

  await expect(page.locator('.cardbox-card-editor')).toHaveCount(0)
  // M14:unmount flush 刻意不守 IME(不 flush 等於整段遺失),已 commit 的字必須還在
  await expect(page.locator('[data-card]', { hasText: '不丟字' })).toBeVisible()
})
