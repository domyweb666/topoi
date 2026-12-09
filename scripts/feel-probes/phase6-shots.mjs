// 第 6 期截圖探針(2026-12-09):時光機偶遇卡 + 鳥瞰地名。先開 vite,再
//   TOPOI_PORT=5185 node scripts/feel-probes/phase6-shots.mjs <輸出資料夾>
// seed=400 的格子上補六個群組、把卡片改舊、讓一小撮卡是昨天寫的(圖釘)
import { chromium } from 'playwright'
const out = process.argv[2] ?? '.'
const port = process.env.TOPOI_PORT ?? 5173
const browser = await chromium.launch()

async function setup(page, tries = 3) {
  try {
    await seed(page)
  } catch (e) {
    // 剛改完檔的 vite 第一次載入可能整頁重載(重新打包依賴),重來一次
    if (tries <= 1) throw e
    await setup(page, tries - 1)
  }
}

async function seed(page) {
  await page.goto(`http://localhost:${port}/?seed=400`)
  await page.waitForSelector('.cardbox-hud')
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(800)
  await page.evaluate(async () => {
    const { useSectionStore } = await import('/src/section/sectionStore.ts')
    const { useCardStore } = await import('/src/store/cardStore.ts')
    const names = ['卡片盒方法', '思考模型', '寫作', '投資', '閱讀筆記', '產品設計']
    // 20×20 格(stride 320):切成 3×2 塊,最後一塊故意做小,疊在「閱讀筆記」裡測撞名
    const boxes = [
      [-40, -40, 2080, 3160], [2200, -40, 2080, 3160], [4440, -40, 1960, 3160],
      [-40, 3240, 2080, 3160], [2200, 3240, 4200, 3160], [2600, 4400, 700, 700],
    ]
    boxes.forEach(([x, y, w, h], i) =>
      useSectionStore.getState().addSection({ id: `sec-${i}`, label: names[i], x, y, width: w, height: h, color: '#c7e6d2', createdAt: 0 }),
    )
    const day = 86400000
    const now = Date.now()
    const cards = new Map(useCardStore.getState().cards)
    cards.forEach((c, id) => {
      const i = Number(id.slice(5))
      const col = i % 20
      const row = Math.floor(i / 20)
      // 右上那塊(寫作)靠中間的幾張是昨天寫的
      const fresh = col >= 15 && col <= 16 && row >= 4 && row <= 5
      cards.set(id, {
        ...c,
        updatedAt: fresh ? now - day - (i % 5) * 60000 : now - (40 + (i % 30)) * day,
        luhmannId: i % 3 === 0 ? `${1 + (i % 9)}/${i % 7}a` : undefined,
        metadata: { ...c.metadata, tags: i % 2 === 0 ? ['投資', '長期主義'] : [] },
      })
    })
    useCardStore.setState({ cards })
  })
}

for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme })
  const page = await ctx.newPage()
  await setup(page)
  for (const z of [0.05, 0.12, 0.2]) {
    await page.evaluate((z) => window.__cardboxTest.panToWorld(3200, 3200, z), z)
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${out}/phase6-birdseye-${String(z).replace('.', '')}-${scheme}.png` })
  }
  await page.evaluate(() => window.__cardboxTest.panToWorld(3200, 3200, 0.6))
  await page.waitForTimeout(600)
  // 抽到哪張是隨機的;固定 Math.random 讓兩個主題拍到同一張
  await page.evaluate(() => { Math.random = () => 0.37 })
  await page.getByRole('button', { name: /時光機/ }).first().click()
  await page.waitForSelector('.cardbox-tm-sheet')
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${out}/phase6-timemachine-${scheme}.png` })
  // 鍵盤:Space 換一張、Esc 關、Enter 飛過去
  const before = await page.textContent('.cardbox-tm-title')
  await page.keyboard.press('Space')
  await page.waitForTimeout(200)
  const after = await page.textContent('.cardbox-tm-title')
  const camBefore = await page.evaluate(async () => (await import('/src/store/cameraStore.ts')).useCameraStore.getState().x)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(900)
  const open = await page.$('.cardbox-tm-sheet')
  const camAfter = await page.evaluate(async () => (await import('/src/store/cameraStore.ts')).useCameraStore.getState().x)
  await page.getByRole('button', { name: /時光機/ }).first().click()
  await page.waitForSelector('.cardbox-tm-sheet')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  const closedByEsc = (await page.$('.cardbox-tm-sheet')) === null
  // 別再翻到:旗標寫進 metadata、池子排除
  await page.getByRole('button', { name: /時光機/ }).first().click()
  await page.waitForSelector('.cardbox-tm-sheet')
  const skippedTitle = await page.textContent('.cardbox-tm-title')
  await page.getByRole('button', { name: '這張先別再翻到' }).click()
  await page.waitForTimeout(200)
  const flagged = await page.evaluate(async () => {
    const { useCardStore } = await import('/src/store/cardStore.ts')
    return [...useCardStore.getState().cards.values()].filter((c) => c.metadata.timeMachineSkip === true).length
  })
  const mascot = await page.$('.cardbox-tm-sheet .cardbox-mascot-avatar, .cardbox-tm-sheet canvas, .cardbox-tm-sheet img')
  console.log(JSON.stringify({ scheme, swapped: before !== after, flewAndClosed: open === null && camAfter !== camBefore, closedByEsc, skippedTitle, flagged, mascotInSheet: mascot !== null }))
  await ctx.close()
}
await browser.close()
