import { test, expect, Page } from '@playwright/test'

// 階段 6 批次 A2:Block 拖曳重排
// 用 dispatchEvent 直接送 PointerEvent — Playwright 的 page.mouse 在
// 我們的 setPointerCapture + threshold 邏輯下不可靠。

async function setupThreeBlocks(page: Page) {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  const card = page.locator('[data-card]').first()
  await card.dblclick() // 雙擊才進編輯(單擊改成選取,commit 8802dce)
  await page.waitForTimeout(300)
  const editable = card.locator('[contenteditable="true"]')
  await editable.click()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await page.keyboard.type('AAA-first')
  await page.keyboard.press('Enter')
  await page.keyboard.type('BBB-second')
  await page.keyboard.press('Enter')
  await page.keyboard.type('CCC-third')
  await page.waitForTimeout(200)
  return card
}

// 在 source block 中央按下,先送 5px move 過 threshold,再送到 target
// block 底部 80% 處(觸發 'after'),然後 up
async function dragBlock(page: Page, sourceIdx: number, targetIdx: number) {
  await page.evaluate(
    async ({ sourceIdx, targetIdx }) => {
      const blocks = Array.from(
        document.querySelectorAll<HTMLElement>('[data-card] .cardbox-block-wrap[data-block-path]')
      )
      const src = blocks[sourceIdx]
      const tgt = blocks[targetIdx]
      if (!src || !tgt) throw new Error('block not found')
      const sr = src.getBoundingClientRect()
      const tr = tgt.getBoundingClientRect()
      const sx = sr.left + sr.width / 2
      const sy = sr.top + sr.height / 2
      const tx = tr.left + tr.width / 2
      const ty = tr.top + tr.height * 0.85
      const opts = (x: number, y: number) =>
        ({
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 1,
          clientX: x,
          clientY: y,
        }) as PointerEventInit

      src.dispatchEvent(new PointerEvent('pointerdown', opts(sx, sy)))
      // 過 threshold(>4px)
      src.dispatchEvent(new PointerEvent('pointermove', opts(sx + 8, sy + 8)))
      // 再多送幾步往目標推進(讓 dropTargetAtPoint 在目標位置)
      src.dispatchEvent(new PointerEvent('pointermove', opts((sx + tx) / 2, (sy + ty) / 2)))
      src.dispatchEvent(new PointerEvent('pointermove', opts(tx, ty)))
      // pointerup 必須送在 source(因為 setPointerCapture 已把後續事件鎖在 src)
      src.dispatchEvent(new PointerEvent('pointerup', { ...opts(tx, ty), buttons: 0 }))
      await new Promise((r) => setTimeout(r, 50))
    },
    { sourceIdx, targetIdx }
  )
}

// block 拖曳重排功能已在後續重構移除(6e48af0 起 .cardbox-block-wrap /
// data-block-path 不存在於 src)。要不要重做這個功能由多米決定;
// 決定重做時把這兩條 skip 拿掉當驗收。
test.skip('批次 A2:block 拖曳重排(順序對換)', async ({ page }) => {
  const card = await setupThreeBlocks(page)
  const blocks = card.locator('.cardbox-block-wrap[data-block-path]')
  await expect(blocks).toHaveCount(3)

  await dragBlock(page, 0, 2)
  await page.waitForTimeout(200)

  const texts = await blocks.allInnerTexts()
  // 把第 0 拖到第 2 的後面 → 預期 BBB / CCC / AAA
  expect(texts[0]).toContain('BBB-second')
  expect(texts[1]).toContain('CCC-third')
  expect(texts[2]).toContain('AAA-first')
})

test.skip('批次 A2:block 拖曳重排 F5 後仍對', async ({ page }) => {
  await setupThreeBlocks(page)
  await dragBlock(page, 0, 2)
  await page.waitForTimeout(200)

  // 退出編輯觸發 unmount flush,等 autosave 1s debounce
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1500)

  await page.reload()
  await page.waitForSelector('[data-card]')
  // reload 後 [data-card] 順序可能變,鎖定有 AAA-first 字串的那張
  const cardAfter = page.locator('[data-card]', { hasText: 'AAA-first' }).first()
  await cardAfter.click()
  await page.waitForTimeout(400)
  const blocksAfter = cardAfter.locator('.cardbox-block-wrap[data-block-path]')
  const textsAfter = await blocksAfter.allInnerTexts()
  const idxAaa = textsAfter.findIndex((t) => t.includes('AAA-first'))
  const idxBbb = textsAfter.findIndex((t) => t.includes('BBB-second'))
  // AAA 應在 BBB 之後(順序對換已持久化)
  expect(idxBbb).toBeGreaterThanOrEqual(0)
  expect(idxAaa).toBeGreaterThan(idxBbb)
})
