// 語意搜尋截圖(獨立腳本):模型 ~110MB 下載很慢,用持久化 profile 讓快取留著,
// 背景跑到載完為止。用法:node scripts/shoot-semantic.mjs
//
// PROFILE_DIR 指到一個放得住的資料夾就好(預設在系統 temp 下)。重點是「同一支
// 腳本每次跑指到同一個位置」,不然每次都要重下載 110MB 的模型。
import { chromium } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BASE = process.env.BASE_URL || 'http://localhost:5173'
const PROFILE = process.env.PROFILE_DIR || join(tmpdir(), 'topoi-shoot-profile')
const OUT = 'docs/screenshots'

const ctx = await chromium.launchPersistentContext(PROFILE, {
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 2,
})
const page = ctx.pages()[0] ?? (await ctx.newPage())

await page.goto(BASE + '/')
await page.waitForSelector('[data-card]', { timeout: 30000 })
await page.addStyleTag({ content: '.cardbox-hud, .cardbox-hud-progress { display: none !important; }' })

// 跟主腳本同一個中景場景(語意結果的卡片標題才對得上)
const now = Date.now()
const mk = (id, md, x, y, w, h) => ({
  card: { id, md, metadata: {}, createdAt: now, updatedAt: now },
  placement: { cardId: id, x, y, width: w, height: h },
})
const S = [
  mk('1a', `# 慢思考 vs 快思考\n\n- **System 1**:快、自動、情緒化,靠直覺\n- **System 2**:慢、費力、邏輯,靠推理\n\n大部分時候是 S1 給答案、S2 編理由。\n\n#思考模型`, -20, 60, 350, 300),
  mk('1b', `# 寫作即思考\n\n如果你寫不出來,通常不是表達能力差,是你根本沒想清楚。\n\n#思考模型`, -20, 430, 340, 280),
  mk('1', `# 第一性原理\n\n把問題拆到不能再拆,只剩下物理定律和最基本的事實。\n\n- 馬斯克造火箭問的是「原料成本是多少」,不是「現有火箭賣多少」\n\n#思考模型`, 430, 180, 370, 350),
  mk('2', `# 複利效應\n\n**慢就是快。** 複利不在於每天的回報多大,而在於連續性不被打斷。`, 430, 600, 340, 260),
  mk('3', `# 反脆弱\n\n有些系統受到壓力時不只是「不會崩潰」,反而變得更強。\n\n#投資`, 950, -30, 330, 290),
  mk('3a', `# 安全邊際\n\nGraham 投資哲學:估算內在價值之後,**再打七折買入**。\n\n#投資`, 950, 330, 330, 270),
  mk('3b', `# 先求不敗,再求勝\n\n打仗不是先想怎麼贏,是先確保自己不會輸。\n\n#投資`, 1350, 140, 330, 290),
]
await page.evaluate(async (data) => {
  const { useCardStore } = await import('/src/store/cardStore.ts')
  const { useLinkStore } = await import('/src/link/linkStore.ts')
  const { useSectionStore } = await import('/src/section/sectionStore.ts')
  const { useCameraStore } = await import('/src/store/cameraStore.ts')
  useCardStore.getState().hydrate(data.map((s) => s.card), data.map((s) => s.placement))
  useLinkStore.getState().hydrate([])
  useSectionStore.getState().hydrate([])
  useCameraStore.getState().panToWorld(855, 370, 0.78)
}, S)

// 切語意分頁 → 觸發模型下載;輪詢徽章直到就緒(最多 70 分鐘)
await page.locator('.cardbox-search-mode button', { hasText: '語意' }).click()
const deadline = Date.now() + 70 * 60 * 1000
let ready = false
while (Date.now() < deadline) {
  const badge = await page.locator('.cardbox-search-mode .badge').textContent().catch(() => '')
  process.stdout.write(`\r徽章:${(badge || '(無)').padEnd(30)}`)
  if (badge && badge.includes('就緒')) { ready = true; break }
  if (badge && badge.includes('失敗')) break
  await page.waitForTimeout(5000)
}
console.log()
if (!ready) {
  console.log('模型沒載完 / 載入失敗,放棄。之後在桌面版(模型已快取)拍這張。')
  await ctx.close()
  process.exit(1)
}

// 等背景 embedding 把 7 張卡算完,再下語意查詢
await page.waitForTimeout(15000)
const input = page.locator('.cardbox-searchbar input')
await input.click()
await input.fill('成本的最底層是什麼')
await page.waitForSelector('.cardbox-search-result', { timeout: 120000 })
await page.waitForTimeout(600)
await page.screenshot({ path: `${OUT}/07-search-semantic.png` })
console.log('✓ 07-search-semantic')
await ctx.close()
