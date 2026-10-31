// 找路層平移時每幀的時間花在哪:CDP Profiler 錄一段平移,self time 依函式加總,React 的 render 開銷往上找 src/ 裡的呼叫者
// (是哪個元件在每幀 render)。lod-perf.mjs 回答「多快」,這支回答「慢在哪」。先 npm run dev,再
//   TOPOI_PORT=5177 node scripts/feel-probes/lod-profile.mjs [seed=5000] [zoom=0.05]
//   TOPOI_QUERY='&links=1' 加連線
// 無頭 Chromium 的 canvas 是軟體光柵,(program) 那列含光柵;桌面版 WebView2 走 GPU,主執行緒不付這筆
import { chromium } from 'playwright'
const seed = Number(process.argv[2] ?? 5000)
const zoom = Number(process.argv[3] ?? 0.05)
const extra = process.env.TOPOI_QUERY ?? ''
const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${process.env.TOPOI_PORT ?? 5173}/?seed=${seed}${extra}`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(1500)
// fakeData 的格子:cols = ceil(sqrt(n))、stride 320,同 lod-perf.mjs
const CX = (Math.ceil(Math.sqrt(seed)) * 320) / 2
await page.evaluate(([x, z]) => window.__cardboxTest.panToWorld(x, x, z), [CX, zoom])
await page.waitForTimeout(2500)
const hud = await page.evaluate(() => document.querySelector('.cardbox-hud').textContent)
const cdp = await page.context().newCDPSession(page)
await cdp.send('Profiler.enable')
await cdp.send('Profiler.setSamplingInterval', { interval: 100 })
await cdp.send('Profiler.start')
const frames = await page.evaluate(() => new Promise((r) => {
  const f = []
  let last = performance.now()
  let i = 0
  const step = (now) => {
    f.push(now - last)
    last = now
    window.__cardboxTest.panBy(-4, -3)
    if (++i < 150) requestAnimationFrame(step)
    else r(f.slice(2))
  }
  requestAnimationFrame(step)
}))
const { profile } = await cdp.send('Profiler.stop')
await browser.close()

const byId = new Map(profile.nodes.map((n) => [n.id, n]))
const parent = new Map()
for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
const keyOf = (cf) => `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`
const self = new Map()
const owners = new Map()
for (let i = 0; i < profile.samples.length; i++) {
  const dt = profile.timeDeltas[i] ?? 0
  const leaf = byId.get(profile.samples[i]).callFrame
  self.set(keyOf(leaf), (self.get(keyOf(leaf)) ?? 0) + dt)
  if (!/jsxDEV|addObjectDiff|addValueTo|ReactElement|createTask/.test(leaf.functionName)) continue
  for (let id = profile.samples[i]; id !== undefined; id = parent.get(id)) {
    const cf = byId.get(id).callFrame
    if (cf.url.includes('/src/')) {
      owners.set(keyOf(cf), (owners.get(keyOf(cf)) ?? 0) + dt)
      break
    }
  }
}
const n = frames.length
const s = [...frames].sort((a, b) => a - b)
const perFrame = (us) => `${(us / 1000 / n).toFixed(2).padStart(6)} ms/幀`
console.log(hud)
console.log(`frames ${n}  p50 ${s[Math.floor(n / 2)].toFixed(1)}  p90 ${s[Math.floor(n * 0.9)].toFixed(1)}`)
console.log('self time 前 20:')
for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(perFrame(v), k)
console.log('React render 開銷的 src/ 呼叫者:')
for (const [k, v] of [...owners.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(perFrame(v), k)
