// README 截圖腳本(一次性工具,不進 CI)
// 用法:先開一個 vite(npm run dev),再 BASE_URL=http://localhost:5173 node scripts/shoot-readme.mjs
// 產出:docs/readme/*.png(2x 解析度)。鳥瞰圖沿用 shoot-screenshots.mjs 的 01-birdseye(OUT=docs/readme)。
// 為什麼另寫一支:shoot-screenshots 的場景是 7 月的卡高,現在字級變大,卡片會疊在一起
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:5173'
const OUT = process.env.OUT || 'docs/readme'
mkdirSync(OUT, { recursive: true })

const HIDE_CSS = `.cardbox-hud, .cardbox-hud-progress { display: none !important; }`

const now = Date.now()
const W = 360
const H = 470
const mk = (id, md, x, y, h = H) => ({
  card: { id, md, metadata: {}, createdAt: now, updatedAt: now },
  placement: { cardId: id, x, y, width: W, height: h },
})
const S = [
  mk('1', `# 一張卡只寫一個想法\n\n卡片越小,越容易跟別的卡接起來。\n\n- 寫不下就拆成兩張\n- 拆出來的卡用連結接回去\n\n#卡片盒`, 0, 0),
  mk('1a', `# 用自己的話重寫\n\n抄書不算筆記。合上書,用自己的話寫一遍,寫不出來就是還沒懂。\n\n#卡片盒`, 0, 560),
  mk('2', `# 第一性原理\n\n把問題拆到不能再拆,只剩下最基本的事實,再從那裡往上推。\n\n> 從事實推理,不從類比推理。\n\n#思考模型`, 470, 0),
  mk('2a', `# 成本最底層是什麼\n\n造火箭先問原料多少錢,不問現有火箭賣多少。\n\n跟「第一性原理」講的是同一件事,用詞不同。\n\n#思考模型`, 470, 560),
  mk('3', `# 複利效應\n\n報酬多大是其次,重點是不要中斷。\n\n1. 找一件願意做十年的事\n2. 做到每天都能重複\n3. 不為短期收益跳船\n\n#投資`, 1010, 0),
  mk('3a', `# 安全邊際\n\n估完內在價值,再打七折才買。估算可能錯,七折是留給自己犯錯的空間。\n\n#投資`, 1010, 560),
  mk('3b', `# 先求不敗\n\n先確保自己不會輸,再想怎麼贏。\n\n- 不會輸 = 下檔風險被控制住\n- 會贏 = 對手犯錯\n\n#投資`, 1440, 280),
]
const LINKS = [
  ['1', '1a'],
  ['1', '2'],
  ['2', '2a'],
  ['2', '3'],
  ['3', '3a'],
  ['3a', '3b'],
].map(([f, t], i) => ({ id: `rl-${i}`, fromId: f, toId: t, type: 'manual', createdAt: now }))
const SECTIONS = [
  { id: 'rs', label: '長期主義', x: 970, y: -80, width: 870, height: 1150, color: '#8b5a71', createdAt: now },
]
const SCENE = { cards: S.map((s) => s.card), placements: S.map((s) => s.placement), links: LINKS, sections: SECTIONS }

async function load(page) {
  await page.goto(BASE + '/')
  await page.waitForSelector('[data-card]', { timeout: 30000 })
  await page.addStyleTag({ content: HIDE_CSS })
  await page.evaluate(async (data) => {
    const { useCardStore } = await import('/src/store/cardStore.ts')
    const { useLinkStore } = await import('/src/link/linkStore.ts')
    const { useSectionStore } = await import('/src/section/sectionStore.ts')
    useCardStore.getState().hydrate(data.cards, data.placements)
    useLinkStore.getState().hydrate(data.links)
    useSectionStore.getState().hydrate(data.sections)
  }, SCENE)
}

async function panTo(page, wx, wy, zoom) {
  await page.evaluate(async ({ wx, wy, zoom }) => {
    const { useCameraStore } = await import('/src/store/cameraStore.ts')
    useCameraStore.getState().panToWorld(wx, wy, zoom)
  }, { wx, wy, zoom })
  await page.waitForTimeout(1200)
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log('✓', name)
}

const browser = await chromium.launch()

for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 })
  await ctx.addInitScript((t) => localStorage.setItem('cardbox.theme', t), theme)
  const page = await ctx.newPage()
  await load(page)
  await panTo(page, 900, 470, 0.74)
  await shot(page, `board-${theme}`)

  if (theme === 'light') {
    // [[ 連結選單:在「用自己的話重寫」最後一段的行尾打 [[
    await page.locator('[data-card="1a"]').click({ position: { x: 150, y: 140 } })
    await page.waitForSelector('.cardbox-card-editor')
    const last = page.locator('[data-card="1a"] .cardbox-card-editor p').last()
    await last.click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('相關:', { delay: 40 })
    await page.keyboard.type('[[', { delay: 80 })
    await page.waitForTimeout(800)
    await shot(page, 'edit-link')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    // 全文搜尋
    await load(page)
    await panTo(page, 900, 470, 0.74)
    const input = page.locator('.cardbox-searchbar input')
    await input.click()
    await input.pressSequentially('複利', { delay: 80 })
    await page.waitForSelector('.cardbox-search-result', { timeout: 5000 })
    await page.waitForTimeout(400)
    await shot(page, 'search')
  }
  await ctx.close()
}

await browser.close()
console.log('完成 →', OUT)
