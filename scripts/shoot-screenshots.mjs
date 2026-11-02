// 行銷截圖腳本(一次性工具,不進 CI)
// 用法:先 npm run dev,再 node scripts/shoot-screenshots.mjs
//   SEMANTIC=1 node scripts/shoot-screenshots.mjs  → 加拍語意搜尋(要下載 ~110MB 模型)
// 產出:docs/screenshots/*.png(2x 解析度);OUT=<資料夾> 可改輸出位置
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:5173'
const OUT = process.env.OUT || 'docs/screenshots'
mkdirSync(OUT, { recursive: true })

// HUD 是 debug 資訊列,行銷圖藏掉;快照進度條同理
const HIDE_CSS = `
  .cardbox-hud, .cardbox-hud-progress { display: none !important; }
`

// ---- 手工佈置的中景場景(真實筆記內容,取自 fakeData 的內文池) ----
const now = Date.now()
const mk = (id, md, x, y, w, h) => ({
  card: { id, md, metadata: {}, createdAt: now, updatedAt: now },
  placement: { cardId: id, x, y, width: w, height: h },
})
// id 用盧曼編號風格:[[ 選單的 chip 會顯示卡片 id,拍起來才對味
const S = [
  mk('1a', `# 慢思考 vs 快思考\n\n- **System 1**:快、自動、情緒化,靠直覺\n- **System 2**:慢、費力、邏輯,靠推理\n\n大部分時候是 S1 給答案、S2 編理由。重大決策時強迫自己切到 S2:寫下來、過 24 小時再看。\n\n#思考模型`, -20, 60, 350, 300),
  mk('1b', `# 寫作即思考\n\n如果你寫不出來,通常不是表達能力差,是你根本沒想清楚。\n\n寫作強迫你把模糊的直覺翻成句子:\n\n- 哪些前提其實沒成立\n- 哪些步驟跳了邏輯\n\n#思考模型`, -20, 430, 340, 280),
  mk('1', `# 第一性原理\n\n把問題拆到不能再拆,只剩下物理定律和最基本的事實。\n\n- 馬斯克造火箭問的是「原料成本是多少」,不是「現有火箭賣多少」\n- 這個問句把答案從幾千萬美元降到幾十萬\n\n> 推理要從**第一性原理**出發,不是從類比出發。\n\n#思考模型`, 430, 180, 370, 350),
  mk('2', `# 複利效應\n\n**慢就是快。**\n\n複利不在於每天的回報多大,而在於連續性不被打斷。\n\n1. 找一件願意做 10 年的事\n2. 把它做到每天可重複\n3. 不要為了短期收益跳船`, 430, 600, 340, 260),
  mk('3', `# 反脆弱\n\n有些系統受到壓力時不只是「不會崩潰」,反而變得更強:\n\n- 肌肉:撕裂後重建會更壯\n- 免疫系統:接觸病原體後產生抗體\n- 創業家:被市場打臉後修正模型\n\n#投資`, 950, -30, 330, 290),
  mk('3a', `# 安全邊際\n\nGraham 投資哲學:估算內在價值之後,**再打七折買入**。\n\n1. 你的估算本身可能錯\n2. 未來有黑天鵝\n3. 七折給你犯錯的空間\n\n#投資`, 950, 330, 330, 270),
  mk('3b', `# 先求不敗,再求勝\n\n打仗不是先想怎麼贏,是先確保自己不會輸。\n\n- 不會輸 = 下檔風險被控制住\n- 會贏 = 對手犯錯\n\n先把「最壞情況下我能活下來」設計好,剩下的才是上檔。\n\n#投資`, 1350, 140, 330, 290),
  // 搜尋示範用:放在鏡頭外,讓「複利」一查有三筆結果
  mk('2a', `# 複利效應的前提\n\n連續性不被打斷,中斷一年要花三年補回來。`, 3400, 100, 320, 220),
  mk('2b', `# 複利與耐心\n\n大多數人高估一年能做的,低估十年能做的。`, 3400, 400, 320, 220),
]
const LINKS = [
  ['1a', '1'],
  ['1b', '1'],
  ['1', '3'],
  ['3', '3a'],
  ['3a', '3b'],
].map(([f, t], i) => ({ id: `shot-link-${i}`, fromId: f, toId: t, type: 'manual', createdAt: now }))
const SECTIONS = [
  { id: 'shot-sec', label: '風險與安全邊際', x: 900, y: -110, width: 830, height: 750, color: '#8b5a71', createdAt: now },
]
const SCENE = {
  cards: S.map((s) => s.card),
  placements: S.map((s) => s.placement),
  links: LINKS,
  sections: SECTIONS,
}

async function injectScene(page) {
  await page.evaluate(async (data) => {
    // dev server 才 serve /src/ 原始檔;拿到的是 app 同一份 module 實例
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
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log('✓', name)
}

// 一步失敗記下來就往下走,不炸全場
// STEPS=06,05 可只跑指定步驟(用檔名前綴比對)
const ONLY = process.env.STEPS ? process.env.STEPS.split(',') : null
const failures = []
async function step(name, fn) {
  if (ONLY && !ONLY.some((s) => name.startsWith(s))) return
  try {
    await fn()
  } catch (e) {
    failures.push(name)
    console.log(`✗ ${name}:`, e.message.split('\n')[0])
    await page.screenshot({ path: `${OUT}/${name}-FAIL.png` }).catch(() => {})
  }
}

const browser = await chromium.launch()
const ctx = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 2,
})
const page = await ctx.newPage()

// ---------- 場景組:中景 / 聚焦 / 反向連結 / 搜尋 / 選單 ----------
await page.goto(BASE + '/')
await page.waitForSelector('[data-card]', { timeout: 30000 })
await page.addStyleTag({ content: HIDE_CSS })
await injectScene(page)
await panTo(page, 855, 370, 0.78)
await page.waitForTimeout(1200)

// 02 中景工作區:卡片 + 連線 + Section
await step('02-midscene', async () => {
  await shot(page, '02-midscene')
})

// 03 聚焦模式:點進中央卡片,周圍變暗、連出去的線加亮
await step('03-focus-mode', async () => {
  await page.locator('[data-card="1"]').click({ position: { x: 150, y: 60 } })
  await page.waitForSelector('.cardbox-card-editor')
  await page.waitForTimeout(700)
  await shot(page, '03-focus-mode')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
})

// 08 反向連結 sidebar:點進「反脆弱」(有進有出),Ctrl+\ 開 sidebar
await step('08-backlinks-sidebar', async () => {
  await page.locator('[data-card="3"]').click({ position: { x: 120, y: 50 } })
  await page.waitForSelector('.cardbox-card-editor')
  await page.keyboard.press('Control+\\')
  await page.waitForTimeout(800)
  await shot(page, '08-backlinks-sidebar')
  await page.keyboard.press('Control+\\')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
})

// 防禦性重置:清掉編輯 / 選單 / 搜尋殘留,回到乾淨白板
async function reset(page) {
  await page.keyboard.press('Escape')
  const input = page.locator('.cardbox-searchbar input')
  if ((await input.inputValue().catch(() => '')) !== '') await input.fill('')
  await page.locator('#cardbox-canvas-root').click({ position: { x: 400, y: 930 } })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
}

// 06 全文搜尋:搜「複利」,三筆即時結果(搜尋只索引標題,prefix 比對,
// 所以「思考」對不上 token「慢思考」,要用標題開頭的詞)
await step('06-search-fulltext', async () => {
  await reset(page)
  const input = page.locator('.cardbox-searchbar input')
  await input.click()
  await input.pressSequentially('複利', { delay: 80 })
  await page.waitForSelector('.cardbox-search-result', { timeout: 5000 })
  await page.waitForTimeout(400)
  await shot(page, '06-search-fulltext')
})

// 05 [[ 卡片連結選單:進「寫作即思考」文末打 [[
await step('05-wikilink-menu', async () => {
  await reset(page)
  await panTo(page, 620, 420, 0.95)
  await page.waitForTimeout(500)
  // 點內文區,不要點 y<60 的頂部:hover 時卡片工具列會浮出來,點到是選取不是編輯
  await page.locator('[data-card="1b"]').click({ position: { x: 150, y: 130 } })
  await page.waitForSelector('.cardbox-card-editor')
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('相關:', { delay: 40 })
  await page.keyboard.type('[[', { delay: 80 })
  await page.waitForTimeout(800)
  await shot(page, '05-wikilink-menu')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
})

// 04 slash 選單:空白處建新卡,打 / 叫出區塊選單
// 先把鏡頭移到場景下方的空曠區,卡片和選單才不會被視窗邊緣切到
await step('04-slash-menu', async () => {
  await reset(page)
  await panTo(page, 820, 1150, 0.85)
  await page.waitForTimeout(400)
  await page.locator('#cardbox-canvas-root').click({ button: 'right', position: { x: 620, y: 380 } })
  await page.waitForSelector('.cardbox-canvas-menu')
  await page.locator('.cardbox-canvas-menu-item', { hasText: '新卡片' }).click()
  await page.waitForSelector('.cardbox-card-editor')
  await page.keyboard.type('每週回顧', { delay: 40 })
  await page.keyboard.press('Enter')
  await page.keyboard.type('/', { delay: 80 })
  await page.waitForTimeout(800)
  await shot(page, '04-slash-menu')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
})

// ---------- 07 語意搜尋(可選:要載 ~110MB 模型) ----------
if (process.env.SEMANTIC === '1') {
  try {
    await page.goto(BASE + '/')
    await page.waitForSelector('[data-card]')
    await page.addStyleTag({ content: HIDE_CSS })
    await injectScene(page)
    await panTo(page, 855, 370, 0.78)
    await page.locator('.cardbox-search-mode button', { hasText: '語意' }).click()
    console.log('語意模型載入中(最多等 6 分鐘)…')
    await page.locator('.cardbox-searchbar input').fill('成本的最底層是什麼')
    // 模型載入 + 背景 embedding 完才會出結果,輪詢等
    await page.waitForSelector('.cardbox-search-result', { timeout: 360000 })
    await page.waitForTimeout(600)
    await shot(page, '07-search-semantic')
  } catch (e) {
    console.log('✗ 語意搜尋截圖失敗(模型載不動就在桌面版拍):', e.message)
  }
}

// ---------- 01 鳥瞰:6000 張卡的有機聚落(非 ?seed= 均勻格線) ----------
// ?seed= 的格線 + 壓測連線拓撲拍起來像紋理 / 蜘蛛網,不像真實用了幾年的白板。
// 這裡在頁面裡生成 18 個主題聚落:高斯散佈、部分染色、叢內短連線 + 少量跨叢長線。
await step('01-birdseye', async () => {
  await page.goto(BASE + '/')
  await page.waitForSelector('[data-card]', { timeout: 30000 })
  await page.addStyleTag({ content: HIDE_CSS })
  await page.evaluate(async () => {
    const { useCardStore } = await import('/src/store/cardStore.ts')
    const { useLinkStore } = await import('/src/link/linkStore.ts')
    const { useSectionStore } = await import('/src/section/sectionStore.ts')
    // mulberry32:固定種子,重跑同一張圖
    let sd = 42
    const rnd = () => {
      sd |= 0; sd = (sd + 0x6d2b79f5) | 0
      let t = Math.imul(sd ^ (sd >>> 15), 1 | sd)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2 // 約 N(0, 0.29)
    const TITLES = ['第一性原理', '複利效應', '心流', '反脆弱', '安全邊際', '逆向工程',
      '減法設計', '寫作即思考', '輸入決定輸出', '好奇心驅動', '邊界條件', '慢思考',
      '第二大腦', '選擇大於努力', '先求不敗', '認知負荷', '峰終定律', '飛輪效應']
    const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6']
    const now = Date.now()
    const cards = []; const placements = []; const links = []
    const clusters = []
    const N_CLUSTER = 18
    for (let c = 0; c < N_CLUSTER; c++) {
      clusters.push({
        cx: (c % 6) * 5200 + gauss() * 2200,
        cy: Math.floor(c / 6) * 5600 + gauss() * 2200,
        color: COLORS[c % COLORS.length],
        n: 180 + Math.floor(rnd() * 220),
        start: cards.length,
      })
      const cl = clusters[c]
      for (let i = 0; i < cl.n; i++) {
        const id = `nb-${c}-${i}`
        cards.push({ id, md: `# ${TITLES[(c + i) % TITLES.length]}\n\n一段筆記。`, metadata: rnd() < 0.32 ? { color: cl.color } : {}, createdAt: now, updatedAt: now })
        placements.push({ cardId: id, x: cl.cx + gauss() * 2400, y: cl.cy + gauss() * 1900, width: 280, height: 170 + Math.floor(rnd() * 130) })
        // 叢內短連線:連到同叢較早的卡
        if (i > 0 && rnd() < 0.7) {
          const j = Math.floor(rnd() * i)
          links.push({ id: `nl-${c}-${i}`, fromId: `nb-${c}-${j}`, toId: id, type: 'manual', createdAt: now })
        }
      }
    }
    // 跨叢長連線少量
    for (let k = 0; k < 40; k++) {
      const a = clusters[Math.floor(rnd() * N_CLUSTER)]
      const b = clusters[Math.floor(rnd() * N_CLUSTER)]
      if (a === b) continue
      links.push({ id: `xl-${k}`, fromId: `nb-${clusters.indexOf(a)}-${Math.floor(rnd() * a.n)}`, toId: `nb-${clusters.indexOf(b)}-${Math.floor(rnd() * b.n)}`, type: 'manual', createdAt: now })
    }
    useCardStore.getState().hydrate(cards, placements)
    useLinkStore.getState().hydrate(links)
    useSectionStore.getState().hydrate([])
    window.__shootTotal = cards.length
  })
  const total = await page.evaluate(() => window.__shootTotal)
  console.log(`  鳥瞰場景卡片數:${total}`)
  await panTo(page, 13500, 6300, 0.05)
  await page.waitForTimeout(2500)
  await shot(page, '01-birdseye-0.05')
  // 中距離:看得到聚落結構與顏色
  await panTo(page, 8000, 3000, 0.14)
  await page.waitForTimeout(2000)
  await shot(page, '01b-overview-0.14')
  // 近一點:標題可讀的區域視圖
  await panTo(page, 5200, 800, 0.38)
  await page.waitForTimeout(2000)
  await shot(page, '01c-region-0.38')
})

await browser.close()
if (failures.length) console.log('失敗的步驟:', failures.join(', '))
console.log('完成 →', OUT)
