// 近景(DOM 層)掛幾張真卡片開始 lag(2026-11-02,多米想把近景 / 中景交界從 0.75 拉到 0.3)。
// 把多米的真卡片(~/Topoi/cardbox,只進瀏覽器記憶體)複製 COPIES 份鋪開(排法見下面 LAYOUT),
// 在每個 zoom 量:畫面上幾張 DOM 卡、跳過去之後幾 ms 才全部掛上、平移與滾輪縮放的幀時間。
//   TOPOI_PORT=5174 COPIES=40 ZOOMS=0.75,0.5,0.4,0.3,0.2 node scripts/feel-probes/dom-density.mjs [label]
// 完整卡片的門檻用 FULL 設(寫進 localStorage,跟設定頁同一個值,最低 0.2);ZOOMS 低於門檻的那幾列量到的是 canvas 層。
// FADE=1 改量換層淡入淡出(見下面);SHOTS=<資料夾> 另外存過程截圖。
// 幀時間照 perf-probe:關 vsync,幀間隔 ≈ 每幀工作量。無頭預設是軟體光柵,DOM 的字重光柵會被高估,
// GPU=1 試著開 GPU 光柵(印出 WebGL renderer 確認有沒有真的開)
import { chromium } from 'playwright'
import sharp from 'sharp'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const label = process.argv[2] ?? 'density'
const port = process.env.TOPOI_PORT ?? 5173
const copies = Number(process.env.COPIES ?? 16)
const zooms = (process.env.ZOOMS ?? '0.75,0.6,0.5,0.4,0.3').split(',').map(Number)
const vw = Number(process.env.VW ?? 1920)
const vh = Number(process.env.VH ?? 1080)
const full = Number(process.env.FULL ?? 0.5)
const dataDir = process.env.CARDBOX_DIR ?? path.join(os.homedir(), 'Topoi', 'cardbox')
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
const baseCards = []
for (const p of index.placements) {
  const f = path.join(dataDir, 'cards', `${p.cardId}.md`)
  if (fs.existsSync(f)) baseCards.push(parseCardFile(p.cardId, fs.readFileSync(f, 'utf8')))
}
const have = new Set(baseCards.map((c) => c.id))
const basePl = index.placements.filter((p) => have.has(p.cardId))
// LAYOUT=natural(預設):多米白板的原排法(卡片、群組、連線位置都照舊)複製成 side × side 份並排,
// 對準卡最多的那個群組。量的是卡片變多之後的自然密度。
// LAYOUT=packed:真卡片照欄緊密排成一大片(間隔 80),量「畫面塞滿卡」的最壞情況
const layout = process.env.LAYOUT ?? 'natural'
const cards = []
const placements = []
const sections = []
const links = []
let center
if (layout === 'packed') {
  const GAP = 80
  const cols = Number(process.env.COLS ?? 40)
  const colY = new Array(cols).fill(0)
  for (let k = 0; k < copies; k++) {
    const sfx = `~${k}`
    for (let i = 0; i < baseCards.length; i++) {
      const c = baseCards[i]
      const p = basePl.find((q) => q.cardId === c.id)
      const col = (k * baseCards.length + i) % cols
      cards.push({ ...c, id: c.id + sfx })
      placements.push({ ...p, cardId: c.id + sfx, x: col * (480 + GAP), y: colY[col], width: 480 })
      colY[col] += p.height + GAP
    }
    for (const l of index.links ?? []) links.push({ ...l, id: l.id + sfx, fromId: l.fromId + sfx, toId: l.toId + sfx })
  }
  center = { x: (cols * (480 + GAP)) / 2, y: Math.min(...colY) / 2 }
} else {
  const baseSec = index.sections ?? []
  const boxes = [...basePl, ...baseSec]
  const minX = Math.min(...boxes.map((b) => b.x))
  const minY = Math.min(...boxes.map((b) => b.y))
  const bw = Math.max(...boxes.map((b) => b.x + b.width)) - minX + 400
  const bh = Math.max(...boxes.map((b) => b.y + b.height)) - minY + 400
  const side = Math.ceil(Math.sqrt(copies))
  for (let k = 0; k < copies; k++) {
    const dx = (k % side) * bw
    const dy = Math.floor(k / side) * bh
    const sfx = `~${k}`
    for (const c of baseCards) cards.push({ ...c, id: c.id + sfx })
    for (const p of basePl) placements.push({ ...p, cardId: p.cardId + sfx, x: p.x + dx, y: p.y + dy })
    for (const s of baseSec) sections.push({ ...s, id: s.id + sfx, x: s.x + dx, y: s.y + dy })
    for (const l of index.links ?? []) links.push({ ...l, id: l.id + sfx, fromId: l.fromId + sfx, toId: l.toId + sfx })
  }
  // 卡最多的群組:卡片中心落在群組框裡就算
  const inside = (p, s) => {
    const cx = p.x + p.width / 2
    const cy = p.y + p.height / 2
    return cx >= s.x && cx <= s.x + s.width && cy >= s.y && cy <= s.y + s.height
  }
  const busiest = [...baseSec].sort((a, b) => basePl.filter((p) => inside(p, b)).length - basePl.filter((p) => inside(p, a)).length)[0]
  const mid = Math.floor(side / 2)
  center = busiest
    ? { x: busiest.x + busiest.width / 2 + mid * bw, y: busiest.y + busiest.height / 2 + mid * bh }
    : { x: minX + (side * bw) / 2, y: minY + (side * bh) / 2 }
}

const gpuArgs = process.env.GPU === '1' ? ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] : []
const browser = await chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync', ...gpuArgs] })
const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.error('[pageerror]', e.message))
page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.error('[navigated]', f.url()) })
page.on('crash', () => console.error('[crash]'))
await page.addInitScript((z) => localStorage.setItem('cardbox.fullCardZoom', String(z)), full)
await page.goto(`http://localhost:${port}/?e2e=1`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(600)
const renderer = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl')
  const ext = gl?.getExtension('WEBGL_debug_renderer_info')
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'no webgl'
})
await page.evaluate(async ({ cards, placements, sections, links }) => {
  const t = window.__cardboxTest
  t.cardStore.getState().hydrate(cards, placements)
  t.sectionStore.getState().hydrate(sections)
  const m = await import('/src/link/linkStore.ts')
  m.useLinkStore.getState().hydrate(links)
  // ?e2e=1 的測試掛勾沒有 panBy,相機跟連線一樣從 dev server 的模組實例拿
  window.__cam = (await import('/src/store/cameraStore.ts')).useCameraStore
}, { cards, placements, sections, links })
await page.waitForTimeout(800)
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
  return { p50: q(0.5), p90: q(0.9), max: +(s[s.length - 1] ?? 0).toFixed(1), over20: f.filter((x) => x > 20).length, n: f.length }
}
const domCount = () => page.evaluate(() => Number(/DOM: (\d+)/.exec(document.querySelector('.cardbox-hud').textContent)?.[1] ?? -1))
const jump = (z) => page.evaluate(([x, y, z]) => window.__cam.getState().panToWorld(x, y, z), [center.x, center.y, z])

// FADE=1:量完整卡片門檻(FULL)換層淡入淡出那 0.4 秒的幀時間。同一頁先量有淡入淡出,再模擬 Windows 關掉
// 動畫效果(直接切換)當對照。SHOTS 每隔幾十 ms 存一張畫布(toDataURL 很慢,存圖那輪不量幀時間)
if (process.env.FADE === '1') {
  // 門檻上下 10%:剛好在遲滯(上下 7%)外面,接近滾輪平滑縮放實際跨過交界的倍率
  const lo = full * 0.9
  const hi = full * 1.1
  const windowStats = async (from, to) => {
    await jump(from)
    await page.waitForTimeout(2000)
    // WHEEL=1:照實際操作用滾輪跨過交界(一格 150ms 平滑縮放,每 160ms 一格、共 3 格),淡入淡出期間倍率一直在變;
    // 不然是直接跳過去停住
    if (process.env.WHEEL === '1') {
      const dy = to > from ? -100 : 100
      return stats(await record(async () => {
        for (let i = 0; i < 3; i++) {
          await page.evaluate(([dy, x, y]) => {
            const el = document.elementFromPoint(x, y)
            el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }))
          }, [dy, vw / 2, vh / 2])
          await page.waitForTimeout(160)
        }
        await page.waitForTimeout(300)
      }))
    }
    return stats(await record(async () => {
      await jump(to)
      await page.waitForTimeout(400)
    }))
  }
  // 第一次跨過交界要量字、斷行(快取還是空的),比之後慢很多:先量的那一種會吃到這筆。
  // WARM=1 先來回一趟再量,比的是快取熱了之後;ORDER=reduce 先量直接切換,看它吃到冷快取時有多慢
  if (process.env.WARM === '1') {
    await windowStats(lo, hi)
    await windowStats(hi, lo)
  }
  const fade = {}
  const motions = process.env.ORDER === 'reduce' ? ['reduce', 'no-preference'] : ['no-preference', 'reduce']
  for (const motion of motions) {
    await page.emulateMedia({ reducedMotion: motion })
    fade[motion] = { enter: await windowStats(lo, hi), exit: await windowStats(hi, lo) }
    console.error(motion === 'reduce' ? '直接切換' : '淡入淡出', JSON.stringify(fade[motion]))
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const shotsDir = process.env.SHOTS
  if (shotsDir) {
    fs.mkdirSync(shotsDir, { recursive: true })
    // 截中間 900 × 520 那塊(對準的群組在畫面正中)
    const crop = { left: Math.round(vw / 2 - 450), top: Math.round(vh / 2 - 260), width: 900, height: 520 }
    for (const [name, from, to] of [['enter', lo, hi], ['exit', hi, lo]]) {
      await jump(from)
      await page.waitForTimeout(2000)
      // 換層前的整頁(拉遠那輪是 DOM 真卡片),跟淡入淡出第一張比
      const start = await sharp(await page.screenshot()).extract(crop).toBuffer()
      const caps = await page.evaluate(async ([x, y, z]) => {
        const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
        const t0 = performance.now()
        window.__cam.getState().panToWorld(x, y, z)
        const want = [0, 40, 80, 120, 160, 210]
        const got = []
        await new Promise((resolve) => {
          const step = () => {
            const ms = performance.now() - t0
            if (ms >= want[got.length]) got.push({ ms: Math.round(ms), url: canvas.toDataURL('image/png') })
            if (got.length < want.length) requestAnimationFrame(step)
            else resolve()
          }
          requestAnimationFrame(step)
        })
        return got
      }, [center.x, center.y, to])
      await page.waitForTimeout(800)
      // 由上而下:換層前整頁、淡入淡出過程(只有 canvas)、淡完 0.8 秒後整頁
      const tiles = [{ input: start, left: 0, top: 0 }]
      for (const [i, c] of caps.entries()) {
        const png = Buffer.from(c.url.split(',')[1], 'base64')
        const img = await sharp(png).extract(crop).toBuffer()
        tiles.push({ input: img, left: 0, top: (i + 1) * (crop.height + 6) })
        console.error(`${name} 第 ${i + 1} 張:${c.ms}ms`)
      }
      const end = await sharp(await page.screenshot()).extract(crop).toBuffer()
      tiles.push({ input: end, left: 0, top: (caps.length + 1) * (crop.height + 6) })
      await sharp({ create: { width: crop.width, height: (caps.length + 2) * (crop.height + 6), channels: 3, background: '#888' } })
        .composite(tiles)
        .png()
        .toFile(path.join(shotsDir, `${label}-${name}.png`))
    }
  }
  console.log(JSON.stringify({ label, renderer, viewport: `${vw}x${vh}`, cards: cards.length, full, fade }, null, 1))
  await browser.close()
  process.exit(0)
}

const rows = []
for (const z of zooms) {
  // 先跳遠讓 DOM 全卸掉,再跳回來量「全部掛上要多久」
  await jump(0.1)
  await page.waitForTimeout(800)
  const t0 = Date.now()
  await jump(z)
  let last = -1
  let stableSince = Date.now()
  while (Date.now() - t0 < 15000) {
    const n = await domCount()
    if (n !== last) { last = n; stableSince = Date.now() }
    if (Date.now() - stableSince > 600) break
    await page.waitForTimeout(30)
  }
  const fillMs = stableSince - t0
  const dom = last
  await page.waitForTimeout(500)
  // 平移:每幀 panBy,150 幀(會有新卡進視口、舊卡出去)
  const pan = stats(await record(() => page.evaluate(() => new Promise((r) => {
    let n = 0
    const step = () => { window.__cam.getState().panBy(-6, -4); if (++n < 150) requestAnimationFrame(step); else r() }
    requestAnimationFrame(step)
  }))))
  await jump(z)
  await page.waitForTimeout(1500)
  // 滾輪縮放:一格放大一格縮小交替,每 150ms 一格,共 10 格(都在近景範圍內)
  const wheel = stats(await record(async () => {
    for (let i = 0; i < 10; i++) {
      const dy = i % 2 === 0 ? -100 : 100
      await page.evaluate(([dy, x, y]) => {
        const el = document.elementFromPoint(x, y)
        el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }))
      }, [dy, vw / 2, vh / 2])
      await page.waitForTimeout(150)
    }
    await page.waitForTimeout(300)
  }))
  rows.push({ zoom: z, dom, fillMs, pan, wheel })
  console.error(`zoom ${z}: DOM ${dom}, 掛滿 ${fillMs}ms, 平移 p50 ${pan.p50} p90 ${pan.p90} >20ms ${pan.over20}/${pan.n}, 縮放 p50 ${wheel.p50} p90 ${wheel.p90} max ${wheel.max}`)
}
console.log(JSON.stringify({ label, renderer, viewport: `${vw}x${vh}`, cards: cards.length, rows }, null, 1))
await browser.close()
