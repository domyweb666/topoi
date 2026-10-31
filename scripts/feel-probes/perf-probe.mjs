// 白板幀時間探針(docs/feel-audit-2026-10-31.md A6 / G3)。先 npm run dev,再
//   TOPOI_PORT=5174 node scripts/feel-probes/perf-probe.mjs [seed=400] [label]
// vsync 關掉(見下),幀間隔就是每幀的工作量;每個情境印 p50 / p90 / 最慢 / 超過 20ms 的幀數,
// 改一個常數前後各跑一次比較;同一台機器、同一個 seed 才有意義。
import { chromium } from 'playwright'
const seed = Number(process.argv[2] ?? 400)
const label = process.argv[3] ?? ''
// 關掉 vsync:無頭 Chromium 的 rAF 鎖在 60Hz,一幀 5ms 跟 15ms 的工作量都量成 16.7;
// 放開之後幀間隔 ≈ 真實的每幀工作量(JS + style + layout + paint),比較前後才看得出差
const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${process.env.TOPOI_PORT ?? 5173}/?seed=${seed}`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(800)

// 在頁面裡掛一個幀時間收集器:rAF 連跑,記每幀間隔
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
const goto = async (wx, wy, z) => { await page.evaluate(([wx, wy, z]) => window.__cardboxTest.panToWorld(wx, wy, z), [wx, wy, z]); await page.waitForTimeout(900) }
const hud = () => page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
const out = { seed, label }

// 1. 慢轉滾輪:zoom 0.5 附近,每 400ms 一格(停手 > 200ms,will-change 每格拿掉又掛回)
await goto(3200, 3200, 0.5)
out.hudZoom05 = await hud()
out.slowWheel = stats(await record(async () => {
  for (let i = 0; i < 10; i++) {
    const dy = i % 2 === 0 ? -100 : 100
    await page.evaluate((dy) => { const el = document.elementFromPoint(640, 420); el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: 640, clientY: 420, bubbles: true, cancelable: true })) }, dy)
    await page.waitForTimeout(400)
  }
}))

// 1b. 中速滾輪:每 280ms 一格(介於 IDLE_MS 200 與 350 之間:200 時每格都付「拿掉 will-change 重光柵 + 掛回去再光柵」兩次,350 時不付)
await goto(3200, 3200, 0.5)
out.midWheel = stats(await record(async () => {
  for (let i = 0; i < 12; i++) {
    const dy = i % 2 === 0 ? -100 : 100
    await page.evaluate((dy) => { const el = document.elementFromPoint(640, 420); el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: 640, clientY: 420, bubbles: true, cancelable: true })) }, dy)
    await page.waitForTimeout(280)
  }
  await page.waitForTimeout(400)
}))

// 2. 快轉滾輪:每 80ms 一格,連 12 格縮小再 12 格放大
await goto(3200, 3200, 0.6)
out.fastWheel = stats(await record(async () => {
  for (let i = 0; i < 24; i++) {
    const dy = i < 12 ? 100 : -100
    await page.evaluate((dy) => { const el = document.elementFromPoint(640, 420); el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: 640, clientY: 420, bubbles: true, cancelable: true })) }, dy)
    await page.waitForTimeout(80)
  }
  await page.waitForTimeout(400)
}))

// 3. 平移 zoom 0.5:每幀 panBy(-8, -5),180 幀,卡片陸續進視口(mount 尖峰在這裡)
await goto(1600, 1600, 0.5)
out.pan05 = stats(await record(() => page.evaluate(() => new Promise((r) => {
  let n = 0
  const step = () => { window.__cardboxTest.panBy ? window.__cardboxTest.panBy(-8, -5) : null; if (++n < 180) requestAnimationFrame(step); else r() }
  requestAnimationFrame(step)
}))))
out.hudAfterPan = await hud()

// 4. 平移 zoom 0.7(全 DOM,卡片大、一屏少):同樣 180 幀
await goto(1600, 1600, 0.7)
out.pan07 = stats(await record(() => page.evaluate(() => new Promise((r) => {
  let n = 0
  const step = () => { window.__cardboxTest.panBy(-10, -6); if (++n < 180) requestAnimationFrame(step); else r() }
  requestAnimationFrame(step)
}))))

console.log(JSON.stringify(out, null, 1))
await browser.close()
