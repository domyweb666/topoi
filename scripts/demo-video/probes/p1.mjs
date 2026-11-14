// 探針:鳥瞰時群組標籤長怎樣、時光機提示、卡片庫
export default async function (page, { shot, sleep }) {
  await page.evaluate(() => {
    const s = window.__demo.snapshot()
    const cards = []; const placements = []; const sections = []
    const NAMES = ['思考模型', '投資', '寫作', '學習方法', '心理學', '產品設計']
    const now = Date.now()
    for (let c = 0; c < 6; c++) {
      const cx = c * 5200 - 12400, cy = -5200
      for (let i = 0; i < 300; i++) {
        const x = cx + (Math.random() - 0.5) * 4200, y = cy + (Math.random() - 0.5) * 3400
        const id = `nb-${c}-${i}`
        cards.push({ id, md: `# 測試 ${i}\n\n一段筆記。`, metadata: {}, createdAt: now, updatedAt: now })
        placements.push({ cardId: id, x, y, width: 280, height: 200 })
      }
      sections.push({ id: `sec-${c}`, label: NAMES[c], x: cx - 2300, y: cy - 1900, width: 4900, height: 4100, color: '', createdAt: now })
    }
    window.__demo.hydrate({ cards: [...s.cards, ...cards], placements: [...s.placements, ...placements], links: s.links, sections })
    window.__demo.pan(600, -3000, 0.05)
  })
  await sleep(2500)
  await shot('bird-sections')
  await page.evaluate(() => window.__demo.pan(-12400, -5200, 0.12))
  await sleep(2000)
  await shot('bird-sections-12')
  // 時光機
  await page.evaluate((scene) => { window.__demo.hydrate(scene); window.__demo.pan(660, 470, 0.62) }, (await import('../scene.mjs')).SCENE)
  await sleep(800)
  await page.locator('.cardbox-toolbar-btn', { hasText: '時光機' }).click()
  await sleep(2500)
  await shot('tm')
  await page.keyboard.press('Escape')
  await page.locator('.cardbox-toolbar-sidebar').click()
  await sleep(900)
  await shot('library')
}
