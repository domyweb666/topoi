// 找路層交界處對齊:同一個 zoom 從下面上來(canvas 找路層)跟從上面下來(DOM)各拍一張,逐張卡比標題的墨水框。
// 遲滯(門檻上下 7%)讓門檻那個 zoom 兩種畫法都拍得到,而且卡片在螢幕上的位置完全一樣,差幾 px 就是畫法的差。
// zoom 給設定頁的「完整卡片」門檻,探針會把同一個值寫進 localStorage。
//   TOPOI_PORT=5177 SHOT_DIR=<資料夾> node scripts/feel-probes/lod-seam.mjs [label] [zoom=0.5]
// 資料載入同 lod-real-shots.mjs(多米的 ~/Topoi/cardbox 只進瀏覽器記憶體),每個群組置中各拍一組。
// 只比有標題帶的卡(筆記 / 問題集 / 標題帶)。輸出每張卡 canvas 減 DOM 的 dx(字的左緣)、dyTop(字頂)、
// dyBottom(字底)與兩邊的字高;|d| ≤ 1 算對齊
import { chromium } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const label = process.argv[2] ?? 'seam'
const zoom = Number(process.argv[3] ?? 0.5)
const port = process.env.TOPOI_PORT ?? 5173
const extra = process.env.TOPOI_QUERY ?? ''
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
const sections = index.sections ?? []
const centers = sections.length
  ? sections.map((s) => ({ name: s.label, x: s.x + s.width / 2, y: s.y + s.height / 2 }))
  : [{ name: 'all', x: placements.reduce((a, p) => a + p.x, 0) / placements.length, y: placements.reduce((a, p) => a + p.y, 0) / placements.length }]

const VIEW_W = 1280
const VIEW_H = 800
const TOP_BAR = 52
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: VIEW_W, height: VIEW_H }, deviceScaleFactor: 1 })
await page.addInitScript((z) => localStorage.setItem('cardbox.fullCardZoom', String(z)), zoom)
await page.goto(`http://localhost:${port}/?e2e=1${extra}`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(600)
await page.evaluate(({ cards, placements, sections }) => {
  const t = window.__cardboxTest
  t.cardStore.getState().hydrate(cards, placements)
  t.sectionStore.getState().hydrate(sections)
}, { cards, placements, sections })
await page.waitForTimeout(400)
// 滑鼠停在頂部列的空白處:停在白板上 hover 會叫出 DOM 卡的工具列,字頂量到的會是工具列圖示
await page.mouse.move(200, 26)
const goto = async (c, z, ms) => {
  await page.evaluate(async ([x, y, z]) => {
    const m = await import('/src/store/cameraStore.ts')
    m.useCameraStore.getState().panToWorld(x, y, z)
  }, [c.x, c.y, z])
  await page.waitForTimeout(ms)
}
const hud = () => page.evaluate(() => document.querySelector('.cardbox-hud').textContent)

const shots = []
for (const [n, c] of centers.entries()) {
  // 從下面上來:停在找路層
  await goto(c, zoom * 0.8, 800)
  await goto(c, zoom, 1500)
  const canvasHud = await hud()
  const canvasPng = await page.screenshot({ path: path.join(outDir, `${label}-${zoom}-${n}-canvas.png`) })
  // 從上面下來:DOM 層(等 mount 預算把視口內的卡掛完)
  await goto(c, zoom * 1.2, 1500)
  await goto(c, zoom, 2500)
  const domHud = await hud()
  const domPng = await page.screenshot({ path: path.join(outDir, `${label}-${zoom}-${n}-dom.png`) })
  // 標題格的螢幕矩形:只有 DOM 掛上的卡量得到;兩張圖相機一樣,canvas 那張用同一個框。
  // 左邊讓開狀態色條(8px)、右邊讓開角標(70px),框裁到視口內
  const boxes = await page.evaluate(([W, H, TOP]) => {
    const out = []
    for (const el of document.querySelectorAll('[data-card]')) {
      const title = el.querySelector('.cardbox-split-title')
      if (!title) continue
      const r = el.getBoundingClientRect()
      const t = title.getBoundingClientRect()
      const x = Math.max(Math.ceil(r.left) + 8, 0)
      const y = Math.ceil(r.top) + 3
      const right = Math.min(Math.floor(r.right) - 70, W)
      const bottom = Math.floor(t.bottom) - 2
      if (y < TOP || bottom > H || right - x < 60) continue
      out.push({ title: (el.getAttribute('aria-label') ?? '').slice(0, 16), x, y, w: right - x, h: bottom - y })
    }
    return out
  }, [VIEW_W, VIEW_H, TOP_BAR])
  shots.push({ section: c.name, canvasHud, domHud, canvasPng, domPng, boxes })
}
await browser.close()

// 墨水框:max(r, g, b) < 110 的像素(標題 #1d1d1f;灰線、色帶、底色都比這亮)
const analyzer = await chromium.launch()
const ap = await analyzer.newPage()
const rows = []
for (const s of shots) {
  const inks = await ap.evaluate(async ({ a, b, boxes }) => {
    const load = (src) =>
      new Promise((res) => {
        const img = new Image()
        img.onload = () => {
          const c = document.createElement('canvas')
          c.width = img.width
          c.height = img.height
          const ctx = c.getContext('2d')
          ctx.drawImage(img, 0, 0)
          res(ctx.getImageData(0, 0, img.width, img.height))
        }
        img.src = src
      })
    const [ca, da] = await Promise.all([load(a), load(b)])
    const ink = (im, bx) => {
      let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1
      for (let y = bx.y; y < bx.y + bx.h; y++) {
        for (let x = bx.x; x < bx.x + bx.w; x++) {
          const i = (y * im.width + x) * 4
          if (Math.max(im.data[i], im.data[i + 1], im.data[i + 2]) < 110) {
            if (x < x0) x0 = x
            if (x > x1) x1 = x
            if (y < y0) y0 = y
            if (y > y1) y1 = y
          }
        }
      }
      return x1 < 0 ? null : { x0, y0, x1, y1 }
    }
    return boxes.map((bx) => ({ ...bx, canvas: ink(ca, bx), dom: ink(da, bx) }))
  }, { a: `data:image/png;base64,${s.canvasPng.toString('base64')}`, b: `data:image/png;base64,${s.domPng.toString('base64')}`, boxes: s.boxes })
  for (const r of inks) {
    if (!r.canvas || !r.dom) {
      rows.push({ section: s.section, title: r.title, note: !r.canvas ? 'canvas 沒有標題墨水' : 'DOM 沒有標題墨水' })
      continue
    }
    rows.push({
      section: s.section,
      title: r.title,
      dx: r.canvas.x0 - r.dom.x0,
      dyTop: r.canvas.y0 - r.dom.y0,
      dyBottom: r.canvas.y1 - r.dom.y1,
      inkH: `${r.canvas.y1 - r.canvas.y0 + 1} / ${r.dom.y1 - r.dom.y0 + 1}`,
    })
  }
}
await analyzer.close()
console.log(JSON.stringify({ label, zoom, huds: shots.map((s) => [s.canvasHud, s.domHud]), rows }, null, 1))
