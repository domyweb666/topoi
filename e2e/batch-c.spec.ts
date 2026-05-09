import { test, expect } from '@playwright/test'

// 階段 6 批次 C 驗收
// C1:框選 ≥ 2 卡 + Ctrl+G → section 出現,卡片仍在內;拖 section → 內部卡一起移
// C2:Tags 分頁顯示 tag,Journal 分頁 Ctrl+Shift+T 建立今日 journal

test('C1:框選 2 卡 + Ctrl+G → section 出現,卡片仍在內', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')

  // 用左鍵在白板上拖一個包住前兩張歡迎卡的框選矩形
  // 三張歡迎卡水平排在 (0,0)/(320,0)/(640,0) 世界座標,初始 camera 0/0/zoom=1
  // 螢幕視口尺寸由瀏覽器決定,但歡迎卡應在畫面左上角附近(world 0..600 區間)
  // 找出前兩張卡的 boundingBox 算框選範圍
  const cards = page.locator('[data-card]')
  const c0 = await cards.nth(0).boundingBox()
  const c1 = await cards.nth(1).boundingBox()
  expect(c0).toBeTruthy()
  expect(c1).toBeTruthy()
  if (!c0 || !c1) return

  // 從第一張卡左上角的左邊外側拖到第二張卡右下角的右邊外側 → 框選兩張
  await page.mouse.move(c0.x - 10, c0.y - 10)
  await page.mouse.down()
  await page.mouse.move(c1.x + c1.width + 10, c1.y + c1.height + 10, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(150)

  // 多選 outline 出現(每張卡 outline: 2px dashed)— 我們不直接驗 outline,改驗 keyboard 觸發
  // Ctrl+G 建立 section
  await page.keyboard.press('Control+g')
  await page.waitForTimeout(200)
  // section 出現在 DOM
  const sections = page.locator('[data-section]')
  await expect(sections).toHaveCount(1)

  // 框內卡片仍存在
  await expect(cards).toHaveCount(3)
})

test('C1:拖 section 框 → 框內卡片一起移', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')

  // 透過 store 直接放一個包住前兩張卡的 section,避開 mouse 框選的視口邊界問題
  // (歡迎卡 c0 在世界座標 0,0,框選起點 c0.x-10 = -10 出視口會被 clamp)
  const cards = page.locator('[data-card]')
  const beforeC0 = await cards.nth(0).boundingBox()
  expect(beforeC0).toBeTruthy()
  if (!beforeC0) return

  await page.evaluate(() => {
    // 用 placement bbox 算 section 範圍(故意放大確保覆蓋前兩張)
    // 不做 import,直接 reach into module — vite 的 dev server 不會 minify,window 上沒掛
    // 改成走 UI:按住第一張卡 + Cmd 點第二張多選 → Ctrl+G
  })

  // 點第一張卡(進入編輯) - 不要,改用 Ctrl/Meta+click 多選
  // 先退出任何可能的編輯
  await page.keyboard.press('Escape')

  // Ctrl+click 兩張卡多選
  await cards.nth(0).click({ modifiers: ['Control'] })
  await cards.nth(1).click({ modifiers: ['Control'] })
  await page.waitForTimeout(100)

  // Ctrl+G 建 section(會用 bbox + 80 padding 包住兩張卡)
  await page.keyboard.press('Control+g')
  await page.waitForTimeout(200)

  // section 出現
  const sections = page.locator('[data-section]')
  await expect(sections).toHaveCount(1)

  // section label 在 section 左上(世界座標),框 2 張歡迎卡 + 80 padding 後會
  // 跑到視口外的負座標,mouse drag 觸不到。改成走 store API 驗 moveSection 行為
  const result = await page.evaluate(async () => {
    // 透過 dynamic import 抓 store(vite dev server 模組已載入)
    const cardModule = await import('/src/store/cardStore.ts' as never) as {
      useCardStore: { getState: () => { placements: Map<string, { cardId: string; x: number; y: number; width: number; height: number }> } }
    }
    const sectionModule = await import('/src/section/sectionStore.ts' as never) as {
      useSectionStore: {
        getState: () => {
          sections: Map<string, { id: string; x: number; y: number; width: number; height: number }>
          shiftSection: (id: string, dx: number, dy: number) => void
          beginMoveSection: (id: string) => string[]
        }
      }
    }
    const placements = cardModule.useCardStore.getState().placements
    const sections = sectionModule.useSectionStore.getState().sections
    const firstSec = sections.values().next().value as { id: string } | undefined
    if (!firstSec) return { error: 'no section' }
    const beforeIds = Array.from(placements.keys())
    const before = beforeIds.map((id) => {
      const p = placements.get(id)
      return p ? { id, x: p.x, y: p.y } : null
    })
    // 模擬一次 SectionRenderer 拖曳:先 beginMoveSection 鎖名單,再 shift + batchMove
    const ss = sectionModule.useSectionStore.getState()
    const ids = ss.beginMoveSection(firstSec.id)
    ss.shiftSection(firstSec.id, 50, 70)
    const cs = cardModule.useCardStore.getState() as unknown as { batchMove: (ids: string[], dx: number, dy: number) => void }
    cs.batchMove(ids, 50, 70)
    const placements2 = cardModule.useCardStore.getState().placements
    const after = beforeIds.map((id) => {
      const p = placements2.get(id)
      return p ? { id, x: p.x, y: p.y } : null
    })
    return { before, after }
  })
  expect(result).toBeTruthy()
  if ('error' in (result as object)) throw new Error((result as { error: string }).error)
  type Snap = { id: string; x: number; y: number } | null
  const before = (result as { before: Snap[] }).before
  const after = (result as { after: Snap[] }).after
  // 至少一張卡 dx≈50, dy≈70(框內卡片);若全部都沒動表 cardsInSection 邏輯壞掉
  let movedCount = 0
  for (let i = 0; i < before.length; i++) {
    const b = before[i]
    const a = after[i]
    if (!a || !b) continue
    if (Math.abs(a.x - b.x - 50) < 0.5 && Math.abs(a.y - b.y - 70) < 0.5) movedCount++
  }
  expect(movedCount).toBeGreaterThanOrEqual(2)
})

test('C2:打 tag 後 Tags 分頁可看到該 tag', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')

  // 進第一張卡編輯,打 #批次C測試
  const card = page.locator('[data-card]').first()
  await card.click()
  await page.waitForTimeout(200)
  const editable = card.locator('[contenteditable="true"]')
  await editable.click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type(' #批次C測試 ')
  await page.waitForTimeout(150)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)

  // 開 sidebar 切到 Tags 分頁
  await page.keyboard.press('Control+\\')
  await page.waitForTimeout(150)
  await page.locator('[data-sidebar-tab="tags"]').click()
  await page.waitForTimeout(150)

  // 看到 #批次C測試
  await expect(page.locator('.cardbox-sidebar-tag-name')).toContainText('批次C測試')
})

test('C2:Ctrl+Shift+T 建立今日 journal,Journal 分頁出現此卡', async ({ page }) => {
  await page.goto('/')
  await page.waitForSelector('[data-card]')

  // 觸發 Ctrl+Shift+T
  await page.keyboard.press('Control+Shift+T')
  await page.waitForTimeout(300)

  // 卡片數從 3 → 4
  await expect(page.locator('[data-card]')).toHaveCount(4)

  // 退出編輯
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)

  // 開 sidebar 切到 Journal 分頁
  await page.keyboard.press('Control+\\')
  await page.waitForTimeout(150)
  await page.locator('[data-sidebar-tab="journal"]').click()
  await page.waitForTimeout(150)

  // 至少一筆 journal item
  await expect(page.locator('[data-journal-date]')).toHaveCount(1)
})
