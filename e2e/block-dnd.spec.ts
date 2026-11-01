import { test, expect, Page } from '@playwright/test'

// Block 拖曳重排 —— 涵蓋:各型別、整片拖(父 + 縮排子項)、連續兩次拖(過期 path 回歸)。
// 拖曳識別改用 DOM 元素 + 即時 DOM 順序(不再靠會過期的 slate path / data-block-path)。
// 用 dispatchEvent 直接送 PointerEvent — Playwright 的 page.mouse 在
// setPointerCapture + threshold 邏輯下不可靠(同 batch-a-dnd 慣例)。

// 右鍵空白 → 新卡片。新卡是 '# ' 標題並進編輯,游標在標題後。
async function newCard(page: Page) {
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
}

function editingCard(page: Page) {
  return page.locator('[data-card][data-editing="true"]')
}

async function blockTexts(page: Page): Promise<string[]> {
  return editingCard(page).locator('.cardbox-block-wrap').allInnerTexts()
}

// 拖 sourceIdx 這個 block 的 ⠿ 把手,落到 targetIdx 的 frac 高度處。
// frac 0.15 = 目標上緣(before target);frac 0.85 = 目標下緣(after target / 或最後一個之後)。
async function dragBlock(page: Page, sourceIdx: number, targetIdx: number, frac = 0.85) {
  await page.evaluate(
    async ({ sourceIdx, targetIdx, frac }) => {
      const wraps = Array.from(
        document.querySelectorAll<HTMLElement>('[data-card] .cardbox-block-wrap'),
      )
      const srcWrap = wraps[sourceIdx]
      const tgt = wraps[targetIdx]
      if (!srcWrap || !tgt) throw new Error('block not found')
      const handle = srcWrap.querySelector<HTMLElement>('.cardbox-block-handle')
      if (!handle) throw new Error('block handle not found')
      const sr = handle.getBoundingClientRect()
      const tr = tgt.getBoundingClientRect()
      const sx = sr.left + sr.width / 2
      const sy = sr.top + sr.height / 2
      const tx = tr.left + tr.width / 2
      const ty = tr.top + tr.height * frac
      const opts = (x: number, y: number, buttons = 1) =>
        ({
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: x,
          clientY: y,
        }) as PointerEventInit

      handle.dispatchEvent(new PointerEvent('pointerdown', opts(sx, sy)))
      handle.dispatchEvent(new PointerEvent('pointermove', opts(sx + 8, sy + 8))) // 過 threshold
      handle.dispatchEvent(new PointerEvent('pointermove', opts((sx + tx) / 2, (sy + ty) / 2)))
      handle.dispatchEvent(new PointerEvent('pointermove', opts(tx, ty)))
      handle.dispatchEvent(new PointerEvent('pointerup', opts(tx, ty, 0)))
      await new Promise((r) => setTimeout(r, 60))
    },
    { sourceIdx, targetIdx, frac },
  )
  await page.waitForTimeout(200)
}

// ── 連續兩次拖:第二次必須用即時索引,不能吃到第一次重排後的過期 path ──
// 第一行的 H1 是固定標題、沒有把手(2026-11-01 起),所以從第 1 塊開始拖
test('連續兩次拖曳都落在正確位置(過期 path 回歸)', async ({ page }) => {
  await newCard(page)
  await page.keyboard.type('TTT') // heading
  await page.keyboard.press('Enter')
  await page.keyboard.type('AAA')
  await page.keyboard.press('Enter')
  await page.keyboard.type('BBB')
  await page.keyboard.press('Enter')
  await page.keyboard.type('CCC')
  await page.waitForTimeout(150)
  await expect(editingCard(page).locator('.cardbox-block-wrap')).toHaveCount(4)

  // 第一次:AAA(1)→ 最後 → TTT BBB CCC AAA
  await dragBlock(page, 1, 3, 0.85)
  let texts = await blockTexts(page)
  expect(texts.map((t) => t.trim())).toEqual(['TTT', 'BBB', 'CCC', 'AAA'])

  // 第二次:緊接著把新的第 1(BBB)拖到最後 → TTT CCC AAA BBB
  // 舊 bug:第二次會吃到過期 path,搬錯 block。
  await dragBlock(page, 1, 3, 0.85)
  texts = await blockTexts(page)
  expect(texts.map((t) => t.trim())).toEqual(['TTT', 'CCC', 'AAA', 'BBB'])
})

test('第一行的 H1 標題沒有拖曳把手', async ({ page }) => {
  await newCard(page)
  await page.keyboard.type('TTT')
  await page.keyboard.press('Enter')
  await page.keyboard.type('AAA')
  await page.waitForTimeout(150)
  const wraps = editingCard(page).locator('.cardbox-block-wrap')
  await expect(wraps).toHaveCount(2)
  await expect(wraps.nth(0).locator('.cardbox-block-handle')).toHaveCount(0)
  await expect(wraps.nth(1).locator('.cardbox-block-handle')).toHaveCount(1)
})

// ── 整片拖:父清單項連同縮排子項一起搬 ──
test('整片拖:父 bullet 連同縮排子項一起移動', async ({ page }) => {
  await newCard(page)
  await page.keyboard.type('TOP') // heading
  await page.keyboard.press('Enter')
  await page.keyboard.type('XXX')
  await page.keyboard.press('Enter')
  await page.keyboard.type('- P') // "- " → bullet,內容 P
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab') // 縮排 → 子項
  await page.keyboard.type('C1')
  await page.waitForTimeout(150)
  await expect(editingCard(page).locator('.cardbox-block-wrap')).toHaveCount(4)

  // 抓父 bullet(index 2)拖到 XXX 上緣 → 群組 P+C1 一起到 XXX 前面
  await dragBlock(page, 2, 1, 0.15)
  const texts = (await blockTexts(page)).map((t) => t.trim())
  expect(texts).toEqual(['TOP', 'P', 'C1', 'XXX'])
})

// ── 拖到固定標題上面:落在標題正下方,標題還是第一行(2026-11-02)──
test('拖到固定標題上面會落在標題下方', async ({ page }) => {
  await newCard(page)
  await page.keyboard.type('TTT')
  await page.keyboard.press('Enter')
  await page.keyboard.type('AAA')
  await page.keyboard.press('Enter')
  await page.keyboard.type('BBB')
  await page.waitForTimeout(150)
  await expect(editingCard(page).locator('.cardbox-block-wrap')).toHaveCount(3)

  await dragBlock(page, 2, 0, 0.15)
  expect((await blockTexts(page)).map((t) => t.trim())).toEqual(['TTT', 'BBB', 'AAA'])
})

// ── 各型別混排重排(heading / paragraph / quote)──
test('各型別混排也能重排(heading / 段落 / 引言)', async ({ page }) => {
  await newCard(page)
  await page.keyboard.type('TTT') // 第一行 H1 是固定標題,拖的是後面的 H2
  await page.keyboard.press('Enter')
  await page.keyboard.type('## HHH') // "## " → heading-2
  await page.keyboard.press('Enter')
  await page.keyboard.type('PPP') // paragraph
  await page.keyboard.press('Enter')
  await page.keyboard.type('> QQQ') // "> " → quote
  await page.waitForTimeout(150)
  await expect(editingCard(page).locator('.cardbox-block-wrap')).toHaveCount(4)

  // heading-2(1)→ 最後 → TTT PPP QQQ HHH
  await dragBlock(page, 1, 3, 0.85)
  const texts = (await blockTexts(page)).map((t) => t.trim())
  const iH = texts.findIndex((t) => t.includes('HHH'))
  const iP = texts.findIndex((t) => t.includes('PPP'))
  const iQ = texts.findIndex((t) => t.includes('QQQ'))
  expect(iP).toBeLessThan(iH)
  expect(iQ).toBeLessThan(iH)
})

// ── toggle(特殊結構)也能拖 ──
test('toggle 可以整塊拖曳', async ({ page }) => {
  await newCard(page)
  await page.keyboard.type('AAA') // heading
  await page.keyboard.press('Enter')
  await page.keyboard.type('BBB')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/toggle')
  await page.waitForSelector('.cardbox-slash-menu')
  await page.keyboard.press('Enter') // 選 Toggle list
  await page.waitForSelector('.cardbox-toggle')
  await page.keyboard.type('TOG') // toggle summary
  await page.waitForTimeout(150)

  const wraps = editingCard(page).locator('.cardbox-block-wrap')
  await expect(wraps).toHaveCount(3) // heading + BBB + toggle(body 是巢狀,不算頂層 wrap)
  // toggle 一開始在 index 2;拖到 BBB 上緣
  await dragBlock(page, 2, 1, 0.15)
  // 標題固定第一,toggle 跑到第二
  await expect(wraps.nth(1).locator('.cardbox-toggle')).toBeVisible()
  await expect(wraps.nth(2)).toContainText('BBB')
})
