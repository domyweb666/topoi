// 聚光燈提示的無頭驗證(.uiux-win/07-首次體驗/聚光燈提示規格.md 第 10 節)。先 npm run dev,再
//   TOPOI_PORT=5174 node scripts/feel-probes/verify-coach.mjs
// 每一項印出 ok / 實測值;ok 全 true 才算過。截圖放在系統暫存資料夾的 topoi-feel-probes/。
// 只能對 dev server 跑:靠動態 import /src/ 的 store 來造資料,正式建置沒有這些路徑。
import { chromium } from 'playwright'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

const S = path.join(os.tmpdir(), 'topoi-feel-probes')
fs.mkdirSync(S, { recursive: true })
const URL = `http://localhost:${process.env.TOPOI_PORT ?? 5173}/`
const browser = await chromium.launch()
const results = []
const report = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === undefined ? '' : '  ' + JSON.stringify(detail)}`)
}

// 每一項開新的 context:localStorage 是空的,等於全新安裝
async function open({ made, ...ctxOpts } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...ctxOpts })
  const page = await ctx.newPage()
  if (made) await page.addInitScript((n) => localStorage.setItem('cardbox.coach.v1.made', String(n)), made)
  await page.goto(URL)
  await page.waitForSelector('.cardbox-dock')
  return page
}
const hint = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('.cardbox-coach:not(.is-leaving)')
    if (!root || root.dataset.placed !== 'true') return null
    const box = (el) => {
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
    }
    return {
      title: root.querySelector('strong').textContent,
      ring: box(root.querySelector('.cardbox-coach-ring')),
      card: box(root.querySelector('.cardbox-coach-card')),
    }
  })
const waitHint = async (page, ms = 1500) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const h = await hint(page)
    if (h) return h
    await page.waitForTimeout(50)
  }
  return null
}
const rectOf = (page, sel) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel)?.getBoundingClientRect()
    return r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null
  }, sel)
const seen = (page) => page.evaluate(() => localStorage.getItem('cardbox.coach.v1.seen'))
// 光圈應該套在目標外面一圈(外擴 6px)
const wraps = (ring, target) =>
  !!ring && !!target && Math.abs(ring.x - (target.x - 6)) <= 1 && Math.abs(ring.y - (target.y - 6)) <= 1 &&
  Math.abs(ring.w - (target.w + 12)) <= 2 && Math.abs(ring.h - (target.h + 12)) <= 2
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const addCards = (page, n, ageDays = 0) =>
  page.evaluate(async ([n, ageDays]) => {
    const { useCardStore } = await import('/src/store/cardStore.ts')
    const at = Date.now() - ageDays * 86400000
    for (let i = 0; i < n; i++) {
      const id = crypto.randomUUID()
      useCardStore.getState().addCard(
        { id, md: `# 探針卡 ${i}`, metadata: {}, createdAt: at, updatedAt: at },
        { cardId: id, x: 3000 + i * 500, y: 3000, width: 480, height: 320 },
      )
    }
  }, [n, ageDays])
const openAi = (page) => page.click('.cardbox-dock button:has-text("問 AI")')
const editFirstCardThenEsc = async (page) => {
  const id = await page.evaluate(() => document.querySelector('[data-card]').dataset.card)
  await page.click(`[data-card="${id}"] .cardbox-card-body`)
  await page.waitForSelector(`[data-card="${id}"][data-editing="true"]`)
  await page.keyboard.press('Escape')
  return id
}

// 1. 全新安裝打開:沒有任何提示
{
  const page = await open()
  await page.waitForTimeout(3600)
  report('全新安裝打開沒有提示', (await hint(page)) === null)
  await page.context().close()
}

// 2. 問 AI:出現、位置、Esc 只關提示、寫入看過
{
  const page = await open()
  await openAi(page)
  const h = await waitHint(page)
  const target = await rectOf(page, '[data-coach="ai.privacy"]')
  report('ai.privacy 出現在輸入框上', h?.title === '卡片不會自己送出去' && wraps(h.ring, target), h)
  report('說明卡不蓋住洞', !!h && !overlaps(h.card, h.ring))
  await page.waitForTimeout(350) // 等淡入跑完再截
  await page.screenshot({ path: path.join(S, 'coach-ai-light.png') })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const panelOpen = await page.evaluate(() => !!document.querySelector('.cardbox-ai-panel'))
  report('Esc 只關提示,AI 面板還開著', (await hint(page)) === null && panelOpen)
  report('看過紀錄寫入', (await seen(page)) === '["ai.privacy"]', await seen(page))
  const ghosts = await page.evaluate(() => document.querySelectorAll('.cardbox-coach').length)
  report('淡出的分身有清掉', ghosts === 0, ghosts)
  // 同一次啟動不再出第二個
  await addCards(page, 1, 31)
  await page.waitForTimeout(3200)
  report('同一次啟動只出現一個', (await hint(page)) === null)
  await page.context().close()
}

// 3. 拉連線:第 5 張卡退出編輯時出現,光圈跟著卡片走,按目標就關
{
  const page = await open({ made: 5 })
  const id = await editFirstCardThenEsc(page)
  const h = await waitHint(page)
  const sel = `[data-card="${id}"] [data-coach="link.drag"]`
  report('link.drag 出現在那張卡的連線鈕上', h?.title === '把兩張卡連起來' && wraps(h.ring, await rectOf(page, sel)), h)
  await page.waitForTimeout(350) // 等淡入跑完再截
  await page.screenshot({ path: path.join(S, 'coach-link-light.png') })
  // 用程式移相機(滑鼠拖曳與滾輪本身就會關提示),看光圈有沒有跟上
  await page.evaluate(async () => {
    const { useCameraStore } = await import('/src/store/cameraStore.ts')
    useCameraStore.getState().panBy(-120, -60)
  })
  await page.waitForTimeout(200)
  const h2 = await hint(page)
  report('平移後光圈跟著目標走', !!h2 && h2.ring.x !== h.ring.x && wraps(h2.ring, await rectOf(page, sel)), h2?.ring)
  await page.evaluate(async () => {
    const { useCameraStore } = await import('/src/store/cameraStore.ts')
    useCameraStore.getState().panBy(-5000, 0)
  })
  await page.waitForTimeout(300)
  report('目標移出視窗後提示消失', (await hint(page)) === null)
  await page.context().close()
}
{
  const page = await open({ made: 5 })
  const ids = await page.evaluate(() => [...document.querySelectorAll('[data-card]')].map((el) => el.dataset.card))
  await page.evaluate(async ([a, b]) => {
    const { useLinkStore } = await import('/src/link/linkStore.ts')
    useLinkStore.getState().addLink({ id: 'probe-link', fromId: b, toId: a, type: 'manual', createdAt: Date.now() })
  }, ids)
  await editFirstCardThenEsc(page)
  await page.waitForTimeout(900)
  report('先拉過連線就不提示 link.drag', (await hint(page)) === null, await seen(page))
  await page.context().close()
}
{
  const page = await open({ made: 5 })
  const id = await editFirstCardThenEsc(page)
  await waitHint(page)
  const btn = await rectOf(page, `[data-card="${id}"] [data-coach="link.drag"]`)
  await page.mouse.move(btn.x + btn.w / 2, btn.y + btn.h / 2)
  await page.mouse.down()
  await page.mouse.move(btn.x + 200, btn.y + 300, { steps: 4 })
  const drafting = await page.evaluate(async () => {
    const { useLinkDraft } = await import('/src/link/linkDraft.ts')
    const s = useLinkDraft.getState()
    return Object.values(s).some((v) => v !== null && typeof v !== 'function' && v !== false)
  })
  await page.mouse.up()
  report('提示顯示時目標照常可按(開始拉線),提示關掉', drafting && (await hint(page)) === null)
  await page.context().close()
}

// 4. 語意搜尋:跨過 30 張之後第一次開搜尋
{
  const page = await open()
  await page.keyboard.press('Control+k')
  await page.waitForTimeout(700)
  report('不到 30 張開搜尋不提示', (await hint(page)) === null)
  await page.keyboard.press('Escape')
  await addCards(page, 30)
  await page.keyboard.press('Control+k')
  const h = await waitHint(page)
  report('search.semantic 出現在「語意」上', h?.title === '用意思找卡' && wraps(h.ring, await rectOf(page, '[data-coach="search.semantic"]')), h)
  await page.keyboard.type('探針')
  report('在搜尋框打字時提示還在', (await hint(page)) !== null)
  await page.click('[data-coach="search.semantic"]')
  await page.waitForTimeout(300)
  const mode = await page.evaluate(() => document.querySelector('[data-coach="search.semantic"]').getAttribute('aria-pressed'))
  report('按「語意」有切過去,提示關掉', mode === 'true' && (await hint(page)) === null)
  await page.context().close()
}

// 5. 時光機:有 30 天沒改的卡,啟動 3 秒後;不再提示;設定頁重新打開
{
  const page = await open()
  await addCards(page, 1, 31)
  const h = await waitHint(page, 4500)
  const target = await rectOf(page, '[data-coach="timemachine.try"]')
  report('timemachine.try 出現在時光機鈕上', h?.title === '翻一張舊卡' && wraps(h.ring, target), h)
  report('目標在視窗底部時說明卡放上方', !!h && h.card.y + h.card.h <= h.ring.y)
  await page.click('.cardbox-coach-mute')
  await page.waitForTimeout(300)
  report('按「不再提示」之後全部算看過', (await seen(page))?.includes('"*"') === true && (await hint(page)) === null, await seen(page))
  await page.evaluate(async () => {
    const { useUiStore } = await import('/src/store/uiStore.ts')
    useUiStore.getState().setSettingsTab('guide')
  })
  await page.click('button:has-text("重新顯示操作提示")')
  report('設定頁「重新顯示操作提示」清掉看過紀錄', (await seen(page)) === '[]', await seen(page))
  await page.context().close()
}

// 6. 編輯卡片中不出現
{
  const page = await open()
  const id = await page.evaluate(() => document.querySelector('[data-card]').dataset.card)
  await page.click(`[data-card="${id}"] .cardbox-card-body`)
  await page.waitForSelector(`[data-card="${id}"][data-editing="true"]`)
  await page.keyboard.press('Control+Shift+L')
  await page.waitForTimeout(900)
  const panelOpen = await page.evaluate(() => !!document.querySelector('.cardbox-ai-panel'))
  report('編輯卡片中開 AI 面板不出提示', panelOpen && (await hint(page)) === null, { panelOpen })
  await page.context().close()
}

// 7. 深色、對比主題、窄視窗、減少動態
{
  const page = await open({ colorScheme: 'dark' })
  await openAi(page)
  const h = await waitHint(page)
  const scrim = await page.evaluate(() => getComputedStyle(document.querySelector('.cardbox-coach-scrim')).backgroundColor)
  const theme = await page.evaluate(() => document.documentElement.dataset.theme)
  report('深色主題:黑幕加深到 40%', !!h && theme === 'dark' && /0\.4\)?$/.test(scrim), { theme, scrim })
  await page.waitForTimeout(350) // 等淡入跑完再截
  await page.screenshot({ path: path.join(S, 'coach-ai-dark.png') })
  await page.context().close()
}
{
  const page = await open({ forcedColors: 'active' })
  await openAi(page)
  const h = await waitHint(page)
  const fc = await page.evaluate(() => ({
    scrim: getComputedStyle(document.querySelector('.cardbox-coach-scrim')).display,
    ringShadow: getComputedStyle(document.querySelector('.cardbox-coach-ring')).boxShadow,
    cardBorder: getComputedStyle(document.querySelector('.cardbox-coach-card')).borderTopWidth,
  }))
  report('對比主題:沒有黑幕與光暈,說明卡有邊框', !!h && fc.scrim === 'none' && fc.ringShadow === 'none' && fc.cardBorder === '1px', fc)
  await page.waitForTimeout(350) // 等淡入跑完再截
  await page.screenshot({ path: path.join(S, 'coach-ai-forced.png') })
  await page.context().close()
}
{
  const page = await open({ viewport: { width: 500, height: 700 } })
  await addCards(page, 1, 31)
  const h = await waitHint(page, 4500)
  const inside = !!h && h.card.x >= 16 && h.card.x + h.card.w <= 500 - 16 && h.card.y >= 0 && h.card.y + h.card.h <= 700
  report('500px 寬:說明卡整張在視窗內、不蓋住洞', inside && !overlaps(h.card, h.ring), h)
  await page.waitForTimeout(350) // 等淡入跑完再截
  await page.screenshot({ path: path.join(S, 'coach-narrow.png') })
  await page.context().close()
}
{
  const page = await open({ reducedMotion: 'reduce' })
  await openAi(page)
  const h = await waitHint(page)
  const anim = await page.evaluate(() => getComputedStyle(document.querySelector('.cardbox-coach')).animationName)
  await page.keyboard.press('Escape')
  const ghosts = await page.evaluate(() => document.querySelectorAll('.cardbox-coach').length)
  report('減少動態效果:沒有淡入動畫、沒有淡出分身', !!h && anim === 'none' && ghosts === 0, { anim, ghosts })
  await page.context().close()
}

await browser.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} 通過;截圖在 ${S}`)
process.exit(results.every(Boolean) ? 0 : 1)
