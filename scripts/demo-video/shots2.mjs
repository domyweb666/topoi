// 第二段:搜尋、時光機、資料存在哪、收尾。
// 另開一次頁面:語意模型要先在鏡頭外載好、把卡片算完,不然觀眾要看進度條
import { VIEW } from './scene.mjs'
import { center, clickAt, move, sleep, typeText } from './recorder.mjs'

const HERO = (sub) => `<div class="hero"></div><div class="hero-text"><h1>藕記</h1><p>${sub}</p></div>`

export async function seg2(k) {
  const { page, rec, stage } = k
  await k.boot(k.boardState, VIEW.x, VIEW.y, VIEW.z)
  await page.locator('.cardbox-search-mode button', { hasText: '語意' }).click()
  await page.waitForFunction(async () => {
    const { useSemanticStatus } = await import('/src/search/semantic.ts')
    const s = useSemanticStatus.getState()
    return s.modelReady && s.queueRemaining === 0
  }, null, { timeout: 600000, polling: 1000 })
  await sleep(3000)
  await page.locator('.cardbox-search-mode button', { hasText: '全文' }).click()
  await move(page, 720, 640, 60)
  // 接上一段結尾那張章節卡,兩段錄影之間看不出接縫
  await stage.show(k.CH('找卡片', '用詞不一樣,也找得到'), true)
  await sleep(300)
  await rec.start(k.ctx, page)
  await sleep(k.CHAPTER_HOLD / 2)
  await stage.hide()
  await sleep(600)

  await rec.beat('search1', async (at) => {
    await at(0.2)
    await stage.keys(['Ctrl', 'K'])
    await page.keyboard.press('Control+k')
    await at(0.42)
    await typeText(page, '第一性原理', 130)
    await page.waitForSelector('.cardbox-search-result')
    await sleep(300)
    const nFull = await page.locator('.cardbox-search-result').count()
    if (nFull !== 1) throw new Error(`講稿說全文找到一張,實際 ${nFull}`)
    const r = await center(page.locator('.cardbox-search-result').first())
    await move(page, r.x, r.y, 500)
  }, { tail: 0.3 })

  await rec.beat('search2', async (at) => {
    const tab = await center(page.locator('.cardbox-search-mode button', { hasText: '語意' }))
    await clickAt(page, tab.x, tab.y, 550)
    await page.waitForSelector('.cardbox-search-result')
    await at(0.2)
    const ranked = await page.locator('.cardbox-search-result').allInnerTexts()
    if (!ranked[1]?.includes('成本最底層')) throw new Error(`講稿說排第二,實際:${ranked.map((x) => x.slice(0, 12)).join(' / ')}`)
    const hit = await center(page.locator('.cardbox-search-result', { hasText: '成本最底層' }))
    await move(page, hit.x, hit.y, 500)
    await at(0.44)
    await clickAt(page, hit.x, hit.y, 200)
    // 收掉結果列,觀眾才看得到卡片內容;點結果後焦點離開輸入框,要先對焦 Esc 才收得到
    await sleep(350)
    await page.locator('.cardbox-searchbar input').focus()
    await page.keyboard.press('Escape')
    await move(page, 1300, 660, 300)
  })

  await rec.beat('search3')

  await k.chapter('時光機', '翻到一張很久沒看的卡', async () => {
    // 點搜尋結果會進編輯,聚焦模式把其他卡調暗;要先退出,時光機翻到的舊卡才看得清楚
    await page.keyboard.press('Escape')
    await page.waitForFunction(async () => {
      const { useEditingStore } = await import('/src/store/editingStore.ts')
      return useEditingStore.getState().editingCardId === null
    }, null, { timeout: 2000 })
    await page.evaluate((v) => window.__demo.pan(v.x, v.y, v.z), VIEW)
    await move(page, 720, 600, 60)
  })
  let tmBtn = null
  await rec.beat('tm1', async (at) => {
    await at(0.6)
    tmBtn = await center(page.locator('.cardbox-toolbar-btn', { hasText: '時光機' }))
    await move(page, tmBtn.x, tmBtn.y, 800)
  }, { tail: 0.15 })
  // 2026-12-09 第 6 期起按下去先停在偶遇卡上,按 Enter(飛過去看)鏡頭才飛;「八十七天」寫在偶遇卡右上角
  await rec.beat('tm2', async (at) => {
    await at(0.04)
    await page.mouse.down(); await sleep(70); await page.mouse.up()
    await sleep(1300)
    if (!(await page.locator('text=87 天沒動過').count())) throw new Error('講稿說八十七天,畫面上沒有這行')
    await page.keyboard.press('Enter')
    await move(page, 1180, 620, 700)
  }, { tail: 0.6 })

  const raw = await page.evaluate(async () => {
    const { buildCardFile } = await import('/src/persistence/cardFileCodec.ts')
    const { useCardStore } = await import('/src/store/cardStore.ts')
    return buildCardFile(useCardStore.getState().cards.get('card-b2'))
  })
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const ch = k.CH('你的檔案', '純文字,放在你的電腦裡')
  await stage.show(ch)
  await sleep(550 + k.CHAPTER_HOLD)
  await stage.show(ch + `<div class="file">
    <div class="panel"><h3>你電腦裡的資料夾</h3><pre>Topoi/
  cardbox/
    cards/
      card-b2.md
      card-c1.md
      ...
    index.json</pre></div>
    <div class="panel"><h3>cards/card-b2.md</h3><pre>${esc(raw)}</pre></div>
  </div>`, true)
  await stage.uncover()
  await sleep(600)
  await rec.beat('end1')
  await stage.show(HERO('卡片拆開寫，想法連起來。<br>Windows ・ macOS'))
  await sleep(500)
  await rec.beat('end2', null, { tail: 1.6 })
  await rec.stop()
}
