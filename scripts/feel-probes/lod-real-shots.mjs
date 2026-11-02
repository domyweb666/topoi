// 用多米的真實卡片(~/Topoi/cardbox,只讀進瀏覽器記憶體,不寫回磁碟)拍找路層截圖。
//   TOPOI_PORT=5177 SHOT_DIR=<資料夾> node scripts/feel-probes/lod-real-shots.mjs [label] [群組名]
// FULL=完整卡片門檻(預設 0.5)、TITLE_GROW=1 試用「拉遠時標題放大」:寫進 localStorage,跟設定頁同一個值
// 走 ?e2e=1(非 seed 模式才有 __cardboxTest.cardStore / sectionStore),把卡片、版位、群組灌進 store,
// 相機從 dev server 的模組實例拿(/src/store/cameraStore.ts 跟 app 是同一份),置中到指定群組
import { chromium } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const label = process.argv[2] ?? 'real'
const wantSection = process.argv[3] ?? '成人心智發展階段'
const port = process.env.TOPOI_PORT ?? 5173
// TOPOI_QUERY='&lodold=1' 走舊畫法,拍「改前」那組
const extra = process.env.TOPOI_QUERY ?? ''
// ZOOMS='0.7,0.8' 換要拍的倍率(第 2 期看交界處兩邊的標題字級接不接得上)
const zooms = (process.env.ZOOMS ?? '0.3,0.2,0.15,0.085').split(',').map(Number)
const outDir = process.env.SHOT_DIR ?? path.join(os.tmpdir(), 'topoi-feel-probes')
const dataDir = process.env.CARDBOX_DIR ?? path.join(os.homedir(), 'Topoi', 'cardbox')
fs.mkdirSync(outDir, { recursive: true })
const index = JSON.parse(fs.readFileSync(path.join(dataDir, 'index.json'), 'utf8'))
// 跟 src/persistence/cardFileCodec.ts 同一套 frontmatter 規則(key: JSON)
function parseCardFile(id, raw) {
  const lines = raw.split('\n')
  if (lines[0]?.trim() !== '---') return { id, md: raw, metadata: {}, createdAt: 0, updatedAt: 0 }
  let i = 1
  const fm = {}
  while (i < lines.length && lines[i].trim() !== '---') {
    const at = lines[i].indexOf(':')
    if (at > 0) {
      const k = lines[i].slice(0, at).trim()
      const v = lines[i].slice(at + 1).trim()
      try { fm[k] = JSON.parse(v) } catch { fm[k] = v }
    }
    i++
  }
  i++
  if (lines[i] === '') i++
  return { id, md: lines.slice(i).join('\n'), metadata: fm.metadata ?? {}, createdAt: fm.createdAt ?? 0, updatedAt: fm.updatedAt ?? 0 }
}
const cards = []
for (const p of index.placements) {
  const f = path.join(dataDir, 'cards', `${p.cardId}.md`)
  if (!fs.existsSync(f)) continue
  cards.push(parseCardFile(p.cardId, fs.readFileSync(f, 'utf8')))
}
const have = new Set(cards.map((c) => c.id))
const placements = index.placements.filter((p) => have.has(p.cardId))
const sections = index.sections ?? []
const sec = sections.find((s) => s.label === wantSection) ?? sections[0]
const center = sec
  ? { x: sec.x + sec.width / 2, y: sec.y + sec.height / 2 }
  : { x: placements.reduce((a, p) => a + p.x, 0) / placements.length, y: placements.reduce((a, p) => a + p.y, 0) / placements.length }

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
await page.addInitScript(([full, grow]) => {
  localStorage.setItem('cardbox.fullCardZoom', full)
  localStorage.setItem('cardbox.titleGrow', grow)
}, [process.env.FULL ?? '0.5', process.env.TITLE_GROW === '1' ? '1' : '0'])
await page.goto(`http://localhost:${port}/?e2e=1${extra}`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(600)
const links = (index.links ?? []).filter((l) => have.has(l.fromId) || have.has(l.toId))
await page.evaluate(async ({ cards, placements, sections, links }) => {
  const t = window.__cardboxTest
  t.cardStore.getState().hydrate(cards, placements)
  t.sectionStore.getState().hydrate(sections)
  // 連線 store 測試掛勾沒給,跟相機一樣從 dev server 的模組實例拿
  const m = await import('/src/link/linkStore.ts')
  m.useLinkStore.getState().hydrate(links)
}, { cards, placements, sections, links })
await page.waitForTimeout(400)
const goto = async (z) => {
  await page.evaluate(async ([x, y, z]) => {
    const m = await import('/src/store/cameraStore.ts')
    m.useCameraStore.getState().panToWorld(x, y, z)
  }, [center.x, center.y, z])
  await page.waitForTimeout(1500)
}
const out = { label, cards: cards.length, sections: sections.length, section: sec?.label ?? null }
for (const z of zooms) {
  await goto(z)
  out[z] = await page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
  await page.screenshot({ path: path.join(outDir, `${label}-${z}.png`) })
}
await goto(0.3)
await page.screenshot({ path: path.join(outDir, `${label}-0.3-crop.png`), clip: { x: 340, y: 200, width: 600, height: 400 } })
console.log(JSON.stringify(out, null, 1))
await browser.close()
