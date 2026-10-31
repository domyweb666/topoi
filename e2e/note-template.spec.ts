import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// 2026-08-26 多米需求驗收:
//  1. 新卡套用「筆記區 / 虛線 / 原文區」預設模板
//  2. 粗體 + 螢光 round-trip 後仍是螢光,不會吐出字面的 ==
//  3. 螢光不改變排版寬度(畫重點不會把卡片撐高)
//  4. 原文區(source body)自己捲動,滑它不會縮放畫布、也不會動到上半部筆記

const NL = String.fromCharCode(10)

// 用 ?e2e=1 的測試鉤子把白板換成「只有這幾張測試卡」。
// 為什麼整個 hydrate 掉:歡迎卡會蓋在測試卡上面,滑鼠事件會打到別張卡;
// 而且 DOM 順序來自 rbush 查詢結果、不是插入順序,不能用 .last() 抓。
// 位置沿用第一張歡迎卡的世界座標,保證落在目前鏡頭看得到的地方。
async function useOnlyCards(page: Page, cards: { id: string; md: string }[]): Promise<void> {
  await page.evaluate((cards) => {
    const hook = (
      window as unknown as {
        __cardboxTest: {
          cardStore: {
            getState: () => {
              placements: Map<string, { x: number; y: number }>
              hydrate: (c: unknown[], p: unknown[]) => void
            }
          }
        }
      }
    ).__cardboxTest
    const st = hook.cardStore.getState()
    const first = [...st.placements.values()][0]
    const baseX = first?.x ?? 0
    const baseY = first?.y ?? 0
    const now = Date.now()
    st.hydrate(
      cards.map((c) => ({ id: c.id, md: c.md, metadata: {}, createdAt: now, updatedAt: now })),
      cards.map((c, i) => ({
        cardId: c.id,
        x: baseX + i * 620,
        y: baseY,
        width: 480,
        height: 340,
      })),
    )
  }, cards)
  await page.waitForTimeout(300)
}

// 找一個沒有卡片蓋住的螢幕座標,用來右鍵開白板選單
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

test('新卡套用預設模板:標題 + 子彈 + 原文區', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')
  const before = await page.locator('[data-card]').count()

  const spot = await blankSpot(page)
  await page.mouse.click(spot.x, spot.y, { button: 'right' })
  await expect(page.locator('.cardbox-canvas-menu')).toHaveCount(1)
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click()
  await page.waitForTimeout(400)

  await expect(page.locator('[data-card]')).toHaveCount(before + 1)
  const card = page.locator('[data-card][data-editing="true"]')
  await expect(card).toHaveCount(1)
  // 三區之間沒有可刪的分隔線 block,分隔全靠 CSS 畫
  await expect(card.locator('.cardbox-divider-line')).toHaveCount(0)
  await expect(card.locator('.cardbox-edit-li')).toHaveCount(1)
  // 原文區存在且是展開的(收合會加 is-collapsed)
  const source = card.locator('.cardbox-source')
  await expect(source).toHaveCount(1)
  await expect(source).not.toHaveClass(/is-collapsed/)
  await expect(card.locator('.cardbox-source-title')).toHaveText('原文')
  // 筆記格與原文區各自是獨立捲動區(2026-10-31 第二格也自己捲,所以是兩個)
  await expect(card.locator('[data-scroll-region]')).toHaveCount(2)
  await expect(card.locator('.cardbox-source-body[data-scroll-region]')).toHaveCount(1)
})

test('粗體 + 螢光:預覽是真的螢光,不是字面的 ==', async ({ page }) => {
  await page.goto('/?e2e=1')
  await page.waitForSelector('[data-card]')
  await useOnlyCards(page, [
    { id: 'hl-card', md: ['# 標題', '', '- **==你如何衡量渴望的程度？==**'].join(NL) },
  ])

  const card = page.locator('[data-card="hl-card"]')
  const mark = card.locator('mark')
  await expect(mark).toHaveCount(1)
  await expect(mark).toHaveText('你如何衡量渴望的程度？')
  // 粗體仍在(mark 被 strong 包住)
  await expect(card.locator('strong mark')).toHaveCount(1)
  // 卡片內完全沒有字面的 ==
  await expect(card).not.toContainText('==')
})

test('螢光不改變排版寬度(畫重點不會把卡片撐高)', async ({ page }) => {
  await page.goto('/?e2e=1')
  await page.waitForSelector('[data-card]')
  const line = '這是一段夠長的中文句子用來測試換行行為'.repeat(3)
  await useOnlyCards(page, [
    { id: 'plain-card', md: ['# a', '', line].join(NL) },
    { id: 'marked-card', md: ['# b', '', '==' + line + '=='].join(NL) },
  ])

  const plain = page.locator('[data-card="plain-card"] p').last()
  const marked = page.locator('[data-card="marked-card"] p').last()
  await expect(marked.locator('mark')).toHaveCount(1)
  const hPlain = (await plain.boundingBox())?.height ?? 0
  const hMarked = (await marked.boundingBox())?.height ?? 0
  expect(hPlain).toBeGreaterThan(0)
  expect(Math.abs(hPlain - hMarked)).toBeLessThanOrEqual(1)
})

test('原文區自己捲動:滑它不縮放畫布、不動到上半部筆記', async ({ page }) => {
  await page.goto('/?e2e=1')
  await page.waitForSelector('[data-card]')
  const body = Array.from(
    { length: 40 },
    (_, i) => '原文第 ' + (i + 1) + ' 段落,內容夠長讓它需要捲動。',
  ).join(NL + NL)
  await useOnlyCards(page, [
    {
      id: 'src-card',
      md: [
        '# 標題',
        '',
        '- 我的筆記',
        '',
        '---',
        '',
        '<details open data-topoi="source">',
        '<summary>原文</summary>',
        '',
        body,
        '',
        '</details>',
      ].join(NL),
    },
  ])

  const card = page.locator('[data-card="src-card"]')
  // 筆記格也是捲動區(2026-10-31),這條只看原文區那一格
  const region = card.locator('.cardbox-source-body[data-scroll-region]')
  await expect(region).toHaveCount(1)
  // 原文夠長,確實需要捲動
  const overflow = await region.evaluate((el) => el.scrollHeight - el.clientHeight)
  expect(overflow).toBeGreaterThan(50)

  const zoomBefore = await page.locator('.cardbox-hud').innerText()
  const noteTop = (await card.locator('.cardbox-edit-li').first().boundingBox())?.y ?? 0

  const box = await region.boundingBox()
  expect(box).toBeTruthy()
  if (!box) return
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, 300)
  await page.waitForTimeout(250)

  // 原文區自己捲下去了
  expect(await region.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  // 畫布沒有被縮放
  const zoomAfter = await page.locator('.cardbox-hud').innerText()
  expect(zoomAfter.match(/zoom: \d+%/)?.[0]).toBe(zoomBefore.match(/zoom: \d+%/)?.[0])
  // 上半部筆記沒有跟著動
  const noteTopAfter = (await card.locator('.cardbox-edit-li').first().boundingBox())?.y ?? 0
  expect(Math.abs(noteTopAfter - noteTop)).toBeLessThanOrEqual(1)
})
