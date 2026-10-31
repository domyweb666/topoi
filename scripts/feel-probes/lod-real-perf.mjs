// 用多米的真實卡片(~/Topoi/cardbox,只進瀏覽器記憶體)量找路層的幀時間。資料載入方式同 lod-real-shots.mjs,
// 量法同 lod-perf.mjs(關 vsync,幀間隔 ≈ 每幀工作量)。
//   TOPOI_PORT=5177 node scripts/feel-probes/lod-real-perf.mjs [label] [群組名]
//   TOPOI_QUERY='&lodold=1' 走舊畫法對照
// 多一項 cold:灌完資料第一次跳到 zoom 0.3 的前 12 幀最慢的那幀(第一次進視口要斷行、建模型的頓點)
import { chromium } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const label = process.argv[2] ?? 'real'
const wantSection = process.argv[3] ?? '成人心智發展階段'
const port = process.env.TOPOI_PORT ?? 5173
const extra = process.env.TOPOI_QUERY ?? ''
const dataDir = process.env.CARDBOX_DIR ?? path.join(os.homedir(), 'Topoi', 'cardbox')
const index = JSON.parse(fs.readFileSync(path.join(dataDir, 'index.json'), 'utf8'))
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
const sections = index.sections ?? []
const sec = sections.find((s) => s.label === wantSection) ?? sections[0]
const center = { x: sec.x + sec.width / 2, y: sec.y + sec.height / 2 }

const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${port}/?e2e=1${extra}`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(600)
await page.evaluate(async () => {
  const m = await import('/src/store/cameraStore.ts')
  window.__cam = m.useCameraStore
  const w = window
  w.__frames = []
  w.__recording = false
  let last = performance.now()
  const tick = (now) => {
    if (w.__recording) w.__frames.push(now - last)
    last = now
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})
const record = async (fn) => {
  await page.evaluate(() => { window.__frames = []; window.__recording = true })
  await fn()
  return page.evaluate(() => { window.__recording = false; return window.__frames.slice(1) })
}
const stats = (f) => {
  const s = [...f].sort((a, b) => a - b)
  const q = (p) => +(s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0).toFixed(1)
  return { frames: s.length, p50: q(0.5), p90: q(0.9), max: +(s[s.length - 1] ?? 0).toFixed(1), over20: f.filter((x) => x > 20).length, over33: f.filter((x) => x > 33).length }
}
const goto = async (z, wait = 1200) => { await page.evaluate(([x, y, z]) => window.__cam.getState().panToWorld(x, y, z), [center.x, center.y, z]); await page.waitForTimeout(wait) }
const hud = () => page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
const pan = (dx, dy, n = 180) => record(() => page.evaluate(([dx, dy, n]) => new Promise((r) => {
  let i = 0
  const step = () => { window.__cam.getState().panBy(dx, dy); if (++i < n) requestAnimationFrame(step); else r() }
  requestAnimationFrame(step)
}), [dx, dy, n]))
const out = { label, extra, cards: cards.length }

// 冷:灌資料前先把相機停在 zoom 0.3 的群組中心,灌完的前幾幀就是第一次畫這些卡
await goto(0.3, 300)
const cold = await record(async () => {
  await page.evaluate(({ cards, placements, sections }) => {
    const t = window.__cardboxTest
    t.cardStore.getState().hydrate(cards, placements)
    t.sectionStore.getState().hydrate(sections)
  }, { cards, placements, sections })
  await page.waitForTimeout(400)
})
out.cold = { frames: cold.length, max: +Math.max(...cold.slice(0, 12)).toFixed(1), sum12: +cold.slice(0, 12).reduce((a, b) => a + b, 0).toFixed(1) }
out.hud03 = await hud()
out.pan03 = stats(await pan(-8, -5))
await goto(0.2)
out.pan02 = stats(await pan(-6, -4))
await goto(0.12)
out.hud012 = await hud()
out.pan012 = stats(await pan(-5, -3))
await goto(0.4)
out.zoomSweep = stats(await record(async () => {
  for (let i = 0; i < 16; i++) {
    const dy = i < 8 ? 100 : -100
    await page.evaluate((dy) => { const el = document.elementFromPoint(640, 420); el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: 640, clientY: 420, bubbles: true, cancelable: true })) }, dy)
    await page.waitForTimeout(80)
  }
  await page.waitForTimeout(400)
}))
console.log(JSON.stringify(out, null, 1))
await browser.close()
