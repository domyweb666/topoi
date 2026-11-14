// 第一段:鳥瞰開場、飛進白板、寫卡片。
import { BIRD, NEW_CARD_AT, SCENE, VIEW } from './scene.mjs'
import { center, clickAt, dragTo, move, sleep, typeText } from './recorder.mjs'

export async function seg1(k) {
  const { page, rec, stage, card } = k
  const n = BIRD.cards.length
  console.log('鳥瞰卡片數', n)
  if (n < 5000) throw new Error(`講稿說五千多張,實際 ${n}`)

  // 開場就在鳥瞰:五千多張卡 + 十七個有名字的群組,鏡頭偏右,等一下往左平移回示範卡那一格
  await k.boot(BIRD, VIEW.x + 3200, VIEW.y + 300, 0.05)
  await move(page, 980, 430, 60)
  await sleep(1500)
  await rec.start(k.ctx, page)
  await sleep(400)

  await rec.beat('open1', async (at) => {
    await stage.title(true)
    await at(0.95)
  })
  await rec.beat('open2', async (at) => {
    await at(0.02)
    await stage.title(false)
    await at(0.12)
    await dragTo(page, 1120, 400, 2600, 'middle')
    await at(0.62)
    await dragTo(page, 1010, 452, 2200, 'middle')
  })
  await rec.beat('open3', async (at) => {
    await at(0.08)
    // 滑鼠先指著要去的那一格,鏡頭再飛進去
    const target = await page.evaluate(async ({ x, y }) => {
      const { useCameraStore } = await import('/src/store/cameraStore.ts')
      const c = useCameraStore.getState()
      return { x: x * c.zoom + c.x, y: y * c.zoom + c.y }
    }, VIEW)
    await move(page, target.x, target.y, 900)
    await at(0.3)
    await page.evaluate(({ x, y, z }) => window.__demo.fly(x, y, z, 2600), VIEW)
    await sleep(2700)
    await move(page, 720, 560, 700)
  })

  // 換成只有示範卡的白板:畫面上看到的卡一模一樣,藏在章節卡後面換
  await k.chapter('寫卡片', '一張卡,一個想法', async () => {
    await page.evaluate(({ scene, v }) => { window.__demo.hydrate(scene); window.__demo.pan(v.x, v.y, v.z) }, { scene: SCENE, v: VIEW })
    await move(page, 720, 600, 60)
    await sleep(300)
  })

  let newId = null
  await rec.beat('write1', async () => {
    const before = new Set(await page.locator('[data-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-card'))))
    // 在空位按右鍵建卡:卡片就開在按的地方,位置由你決定
    const at = { x: 720 + (NEW_CARD_AT.x - VIEW.x) * VIEW.z, y: 405 + (NEW_CARD_AT.y - VIEW.y) * VIEW.z }
    await move(page, at.x, at.y, 650)
    await sleep(150)
    await page.mouse.click(at.x, at.y, { button: 'right' })
    const item = page.locator('.label', { hasText: /^新卡片$/ })
    await item.waitFor({ state: 'visible', timeout: 3000 })
    await sleep(450)
    const it = await center(item)
    await clickAt(page, it.x, it.y, 400)
    await page.waitForSelector('.cardbox-card-editor')
    await sleep(250)
    await typeText(page, '間隔重複', 90)
    await page.keyboard.press('Enter')
    await typeText(page, '隔幾天再看一次,比連看三遍記得牢。', 45)
    const after = await page.locator('[data-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-card')))
    newId = after.find((id) => !before.has(id))
    if (!newId) throw new Error('新卡沒出現')
  }, { tail: 0.2 })

  await rec.beat('write2', async (at) => {
    // 筆記版型在摘要下面已經有一個空的子彈,往下一格接著寫
    await page.keyboard.press('ArrowDown')
    await typeText(page, '相關:', 80)
    await at(0.04)
    await typeText(page, '[[', 160)
    await at(0.3)
    await typeText(page, '讀完', 170)
    await at(0.45)
    await page.keyboard.press('Enter')
    await sleep(500)
    await page.keyboard.press('Escape')
    // 建卡時 app 會把鏡頭拉到 100%,飛回總覽才看得到新連上的那條線
    await page.evaluate((v) => window.__demo.fly(v.x, v.y, v.z), VIEW)
    await sleep(900)
    const linked = await page.evaluate((id) => window.__demo.snapshot().links.some((l) => l.fromId === id && l.toId === 'card-d1'), newId)
    if (!linked) throw new Error('[[ 沒連到 card-d1')
  }, { tail: 0.3 })

  await rec.beat('write3', async (at) => {
    // 拉近一點字才看得清楚,d1 和要放新卡的空位都在畫面裡
    await page.evaluate(() => window.__demo.fly(630, 380, 0.85))
    await sleep(900)
    const p = await center(card('card-d1').locator('p', { hasText: '複習不用排表' }))
    await at(0.2)
    await clickAt(page, p.x, p.y, 500)
    await page.waitForSelector('.cardbox-card-editor')
    await sleep(350)
    const q = await center(card('card-d1').locator('p', { hasText: '複習不用排表' }))
    await page.mouse.move(q.x, q.y)
    await page.mouse.click(q.x, q.y, { clickCount: 3 })
    const grip = page.locator('.cardbox-bubble-grip')
    await grip.waitFor({ state: 'visible', timeout: 3000 })
    await at(0.42)
    const g = await center(grip)
    await move(page, g.x, g.y, 450)
    await sleep(250)
    // 放手點:新卡以這一點水平置中、上緣在它上方 80,落在 d1 正下方的空位
    await dragTo(page, 756, 405 + (520 - 380) * 0.85, 1400)
    await sleep(600)
    await page.keyboard.press('Escape')
  }, { tail: 0.3 })

  await rec.beat('write4', async (at) => {
    await page.evaluate((v) => window.__demo.fly(v.x, v.y, v.z), VIEW)
    await sleep(900)
    const a1 = (await center(card('card-a1'))).box
    const a2 = (await center(card('card-a2'))).box
    await move(page, a1.x - 24, a1.y - 14, 600)
    await at(0.2)
    await dragTo(page, a2.x + a2.width + 14, a2.y + a2.height + 16, 1000)
    await sleep(200)
    await stage.keys(['Ctrl', 'G'])
    await page.keyboard.press('Control+g')
    await sleep(700)
    const label = await center(page.locator('[data-section-label]'))
    await move(page, label.x, label.y, 450)
    await page.mouse.dblclick(label.x, label.y)
    await sleep(350)
    await page.keyboard.press('Control+a')
    await typeText(page, '卡片盒方法', 80)
    await page.keyboard.press('Enter')
    await sleep(300)
    await move(page, 720, 640, 500)
  })

  k.boardState = await page.evaluate(() => window.__demo.snapshot())
  const ids = k.boardState.cards.map((c) => c.id)
  if (ids.length !== SCENE.cards.length + 2) throw new Error(`卡片數不對:${ids.join(',')}`)
  if (k.boardState.sections[0]?.label !== '卡片盒方法') throw new Error(`群組名稱不對:${k.boardState.sections[0]?.label}`)
  await page.screenshot({ path: 'dist-video/probe/seg1-end.png' })
  await sleep(300)
  await stage.show(k.CH('找卡片', '用詞不一樣,也找得到'))
  await sleep(550 + k.CHAPTER_HOLD / 2)
  await rec.stop()
}
