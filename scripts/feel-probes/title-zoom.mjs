// 滾輪縮放時找路卡片的標題抽不抽(2026-11-02,cardCanvasTitleBlock)。多米的真卡片(~/Topoi/cardbox,只進瀏覽器記憶體),
// 對準標題含 TITLE 的那張卡,從 START 倍率用滾輪連轉 NOTCHES 格(一格 150ms 平滑縮放,每 160ms 一格),
// 每 STEP ms 存一張畫布、裁那張卡,橫排成一張圖。縮放中標題應該維持同一個斷行、跟著卡片等比縮放,停手 200ms 後才重排。
//   TOPOI_PORT=5174 SHOT_DIR=<資料夾> node scripts/feel-probes/title-zoom.mjs [label]
//   TITLE=為什麼觀察身體 START=0.32 NOTCHES=3 DIR=out FULL=0.5 STEP=60 TOTAL=1200
import { chromium } from 'playwright'
import sharp from 'sharp'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const label = process.argv[2] ?? 'title-zoom'
const port = process.env.TOPOI_PORT ?? 5173
const want = process.env.TITLE ?? '為什麼觀察身體'
const start = Number(process.env.START ?? 0.32)
const notches = Number(process.env.NOTCHES ?? 3)
const dy = process.env.DIR === 'in' ? -100 : 100
const step = Number(process.env.STEP ?? 60)
const total = Number(process.env.TOTAL ?? 1200)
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
  if (fs.existsSync(f)) cards.push(parseCardFile(p.cardId, fs.readFileSync(f, 'utf8')))
}
const have = new Set(cards.map((c) => c.id))
const placements = index.placements.filter((p) => have.has(p.cardId))
const target = cards.find((c) => c.md.includes(want))
if (!target) throw new Error(`找不到標題含「${want}」的卡`)
const tp = placements.find((p) => p.cardId === target.id)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
await page.addInitScript((full) => localStorage.setItem('cardbox.fullCardZoom', full), process.env.FULL ?? '0.5')
await page.goto(`http://localhost:${port}/?e2e=1`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(600)
await page.evaluate(async ({ cards, placements, sections, links }) => {
  const t = window.__cardboxTest
  t.cardStore.getState().hydrate(cards, placements)
  t.sectionStore.getState().hydrate(sections)
  // 連線與相機 store 測試掛勾沒給,從 dev server 的模組實例拿
  ;(await import('/src/link/linkStore.ts')).useLinkStore.getState().hydrate(links)
  window.__cam = (await import('/src/store/cameraStore.ts')).useCameraStore
}, { cards, placements, sections: index.sections ?? [], links: index.links ?? [] })
await page.evaluate(([x, y, z]) => window.__cam.getState().panToWorld(x, y, z), [tp.x + tp.width / 2, tp.y + tp.height / 2, start])
await page.waitForTimeout(1500)

// 開始存圖,同時轉滾輪(游標在畫面正中,也就是那張卡上)
const capture = page.evaluate(([step, total, tp]) => new Promise((resolve) => {
  const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
  const t0 = performance.now()
  const got = []
  const tick = () => {
    const ms = performance.now() - t0
    if (ms >= got.length * step) {
      const c = window.__cam.getState()
      const pad = 8
      got.push({
        ms: Math.round(ms),
        zoom: c.zoom,
        rect: { x: tp.x * c.zoom + c.x - pad, y: tp.y * c.zoom + c.y - pad, w: tp.width * c.zoom + pad * 2, h: Math.min(tp.height * c.zoom, 160) + pad * 2 },
        url: canvas.toDataURL('image/png'),
      })
    }
    if (ms < total) requestAnimationFrame(tick)
    else resolve(got)
  }
  requestAnimationFrame(tick)
}), [step, total, tp])
for (let i = 0; i < notches; i++) {
  await page.evaluate((dy) => {
    const el = document.elementFromPoint(640, 400)
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: 640, clientY: 400, bubbles: true, cancelable: true }))
  }, dy)
  await page.waitForTimeout(160)
}
const caps = await capture
await browser.close()

// 每張裁那張卡(加一點邊),橫排;高度不一樣就靠上對齊
const tiles = []
let x = 0
let maxH = 0
for (const c of caps) {
  const png = Buffer.from(c.url.split(',')[1], 'base64')
  const r = { left: Math.max(0, Math.round(c.rect.x)), top: Math.max(0, Math.round(c.rect.y)), width: Math.round(c.rect.w), height: Math.round(c.rect.h) }
  const img = await sharp(png).extract(r).toBuffer()
  tiles.push({ input: img, left: x, top: 0 })
  x += r.width + 6
  maxH = Math.max(maxH, r.height)
  console.error(`${c.ms}ms zoom ${(c.zoom * 100).toFixed(1)}%`)
}
const out = path.join(outDir, `${label}.png`)
await sharp({ create: { width: x, height: maxH, channels: 3, background: '#888' } }).composite(tiles).png().toFile(out)
console.log(out)
