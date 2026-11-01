import { test, expect, Page } from '@playwright/test'

// 階段 6 批次 A2:Block 拖曳重排
// 用 dispatchEvent 直接送 PointerEvent — Playwright 的 page.mouse 在
// 我們的 setPointerCapture + threshold 邏輯下不可靠。

// 右鍵空白 → 新卡片(同 batch-b 慣例),空卡直接打三行,
// 不再清種子卡 — Ctrl+A 全選會跟 enterPoint 游標落點(d8ba45f)非同步賽跑,不穩
async function setupThreeBlocks(page: Page) {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x: 600, y: 500 } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click()
  await page.waitForSelector('.cardbox-card-editor')
  // 新卡會套用預設模板(標題 / 子彈 / 虛線 / 原文區,2026-08-26)。
  // 這幾個測試要的是「空白卡」的行為,先清空再重建一個空標題,
  // 讓起始狀態跟模板出現前一致。
  // 等 toggle 出現(模板整棵掛好)再動手。Ctrl+A 仍可能早於編輯器拿到焦點,
  // 所以重試幾次直到真的清空 —— 見 batch-a-dnd 早年就踩過的同一個賽跑。
  await page.locator('[data-editing="true"] .cardbox-source').waitFor()
  const blocks = page.locator('[data-editing="true"] .cardbox-block-wrap')
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Backspace')
    if ((await blocks.count()) <= 1) break
    await page.waitForTimeout(200)
  }
  await expect(blocks).toHaveCount(1)
  await page.keyboard.type('# ')
  // 第一行的 H1 是固定標題、沒有把手(2026-11-01 起),拖的是後面三段
  await page.keyboard.type('TTT-title')
  await page.keyboard.press('Enter')
  await page.keyboard.type('AAA-first')
  await page.keyboard.press('Enter')
  await page.keyboard.type('BBB-second')
  await page.keyboard.press('Enter')
  await page.keyboard.type('CCC-third')
  await page.waitForTimeout(200)
  return page.locator('[data-card][data-editing="true"]')
}

// 在 source block 的 ⠿ 把手上按下(重做版只有把手能啟動拖曳),
// 先送 8px move 過 threshold,再送到 target block 底部 80% 處(觸發 'after'),然後 up
async function dragBlock(page: Page, sourceIdx: number, targetIdx: number) {
  await page.evaluate(
    async ({ sourceIdx, targetIdx }) => {
      const blocks = Array.from(
        document.querySelectorAll<HTMLElement>('[data-card] .cardbox-block-wrap')
      )
      const srcWrap = blocks[sourceIdx]
      const tgt = blocks[targetIdx]
      if (!srcWrap || !tgt) throw new Error('block not found')
      const src = srcWrap.querySelector<HTMLElement>('.cardbox-block-handle')
      if (!src) throw new Error('block handle not found')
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

test('批次 A2:block 拖曳重排(順序對換)', async ({ page }) => {
  const card = await setupThreeBlocks(page)
  const blocks = card.locator('.cardbox-block-wrap')
  await expect(blocks).toHaveCount(4)

  await dragBlock(page, 1, 3)
  await page.waitForTimeout(200)

  const texts = await blocks.allInnerTexts()
  // 把第 1 拖到第 3 的後面 → 預期 TTT / BBB / CCC / AAA
  expect(texts[0]).toContain('TTT-title')
  expect(texts[1]).toContain('BBB-second')
  expect(texts[2]).toContain('CCC-third')
  expect(texts[3]).toContain('AAA-first')
})

// 原本測「F5 後仍對」,但 e2e 跑瀏覽器記憶體 adapter,reload 必清空(同 smoke.spec 註記)。
// 改測「退出編輯 → 預覽順序對 → 再進編輯順序仍對」:驗 moveNodes 有觸發 slateToMd
// 寫回 cardStore;桌面版持久化由 autosave 對 cardStore 的訂閱接手,屬同一條路徑。
test('批次 A2:block 拖曳重排退出編輯後仍對', async ({ page }) => {
  await setupThreeBlocks(page)
  await dragBlock(page, 1, 3)
  await page.waitForTimeout(200)

  // 退出編輯觸發 unmount flush
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)

  // 預覽(MarkdownView)順序應已是 BBB / CCC / AAA
  const card = page.locator('[data-card]', { hasText: 'AAA-first' }).first()
  const previewText = await card.innerText()
  const idxA = previewText.indexOf('AAA-first')
  const idxB = previewText.indexOf('BBB-second')
  expect(idxB).toBeGreaterThanOrEqual(0)
  expect(idxA).toBeGreaterThan(idxB)

  // 再進編輯,block 順序也對(mdToSlate round-trip)
  await card.dblclick()
  await page.waitForTimeout(400)
  const blocks = card.locator('.cardbox-block-wrap')
  const texts = await blocks.allInnerTexts()
  const idxAaa = texts.findIndex((t) => t.includes('AAA-first'))
  const idxBbb = texts.findIndex((t) => t.includes('BBB-second'))
  expect(idxBbb).toBeGreaterThanOrEqual(0)
  expect(idxAaa).toBeGreaterThan(idxBbb)
})
