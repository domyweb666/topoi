// 中景 / 遠景幀時間探針(docs/lod-redesign-2026-11-01.md 第 1 期驗收)。perf-probe.mjs 量的是 0.5 以上
// 的 DOM 層;這支專量 canvas 層:zoom 0.3 / 0.2 / 0.15 平移、0.4 ↔ 0.12 來回縮放。先 npm run dev,再
//   TOPOI_PORT=5177 node scripts/feel-probes/lod-perf.mjs [seed=400] [label] 
//   TOPOI_QUERY='&lodold=1' 可加 URL 參數(找路層的對照開關)
// vsync 關掉(同 perf-probe),幀間隔 ≈ 每幀工作量;同一台機器、同一個 seed 的前後才能比
import { chromium } from 'playwright'
const seed = Number(process.argv[2] ?? 400)
const label = process.argv[3] ?? ''
const extra = process.env.TOPOI_QUERY ?? ''
const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${process.env.TOPOI_PORT ?? 5173}/?seed=${seed}${extra}`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(1500)
await page.evaluate(() => {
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
const goto = async (wx, wy, z) => { await page.evaluate(([wx, wy, z]) => window.__cardboxTest.panToWorld(wx, wy, z), [wx, wy, z]); await page.waitForTimeout(1200) }
const hud = () => page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
const pan = (dx, dy, n = 180) => record(() => page.evaluate(([dx, dy, n]) => new Promise((r) => {
  let i = 0
  const step = () => { window.__cardboxTest.panBy(dx, dy); if (++i < n) requestAnimationFrame(step); else r() }
  requestAnimationFrame(step)
}), [dx, dy, n]))
const out = { seed, label, extra }
// fakeData 的格子:cols = ceil(sqrt(n))、stride 320,板子中心跟著 seed 走;seed=400 時 CX = 3200
const cols = Math.ceil(Math.sqrt(seed))
const CX = (cols * 320) / 2
const CY = CX

// 第 2 期(2026-11-01):0.6 看 DOM 層張數(門檻 0.42 → 0.75 之後應該是 0);
// 0.05 整板鳥瞰(5000 張全在視口)平移 120 幀,連線下沉 canvas 前後就差在這裡
await goto(CX, CY, 0.6)
out.hud06 = await hud()
await goto(CX, CY, 0.05)
out.hud005 = await hud()
out.pan005 = stats(await pan(-4, -3, 120))

await goto(CX / 2, CY / 2, 0.3)
out.hud03 = await hud()
out.pan03 = stats(await pan(-8, -5))
await goto(CX / 2, CY / 2, 0.2)
out.hud02 = await hud()
out.pan02 = stats(await pan(-6, -4))
await goto(CX, CY, 0.15)
out.hud015 = await hud()
out.pan015 = stats(await pan(-5, -3))

// 0.4 → 0.12 → 0.4:每 80ms 一格滾輪(每格 ×1.16),8 格下 8 格上,跨整個找路層
await goto(CX, CY, 0.4)
out.zoomSweep = stats(await record(async () => {
  for (let i = 0; i < 16; i++) {
    const dy = i < 8 ? 100 : -100
    await page.evaluate((dy) => { const el = document.elementFromPoint(640, 420); el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: 640, clientY: 420, bubbles: true, cancelable: true })) }, dy)
    await page.waitForTimeout(80)
  }
  await page.waitForTimeout(400)
}))
out.hudAfterSweep = await hud()
console.log(JSON.stringify(out, null, 1))
await browser.close()
