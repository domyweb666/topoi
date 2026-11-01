// 近景 canvas(cardCanvasNote.drawCard:DOM 層裡排隊還沒掛上的卡)跟 DOM 的字對不對得上。
// 同一張卡在 zoom 1 拍 DOM,再把 drawCard 畫在一張蓋在卡片正上方的 canvas 上拍一次,
// 逐塊比字的墨水框(跟底色差夠多的像素)。先 npm run dev,再
//   TOPOI_PORT=5173 [SHOT_DIR=<資料夾>] node scripts/feel-probes/near-text.mjs
// 輸出每塊 canvas 減 DOM 的 dx(左緣)、dyTop(字頂)、dyBottom(字底);|d| ≤ 1 算對齊
import { chromium } from 'playwright'
const port = process.env.TOPOI_PORT ?? 5173
const CARDS = [
  {
    id: 'note1',
    md: ['# 筆記卡的標題', '- 第一條子彈筆記,寫自己的話', '- 第二條', '<details open data-topoi="source">', '<summary>原文</summary>', '', '原文第一段', '', '</details>'].join('\n'),
    pick: ['.cardbox-split-title h1', '.cardbox-split-notes > :first-child', '.cardbox-split-notes > :nth-child(2)', '.cardbox-source-title', '.cardbox-source-body > :first-child'],
  },
  {
    id: 'qa1',
    md: ['# 問題集', '開場一段話', '- [?] 第一題', '- [?] 第二題'].join('\n'),
    pick: ['.cardbox-split-title h1', '.cardbox-split-notes > :first-child', '.cardbox-qa-head > span:first-child', '.cardbox-qa-count', '.cardbox-qa-list > :first-child > span:nth-child(2)'],
  },
]
const b = await chromium.launch()
const page = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })
await page.goto(`http://localhost:${port}/?e2e=1`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(500)
// 拿 app 實際載入的那份模組(帶 ?t= 的網址):自己 import /src/... 會拿到另一份沒初始化的副本
await page.evaluate(() => {
  window.__mod = (p) => import(performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes(p)))
})
const rows = []
for (const c of CARDS) {
  await page.evaluate(({ c }) => {
    window.__cardboxTest.cardStore.getState().hydrate([{ id: c.id, md: c.md, metadata: {}, createdAt: 0, updatedAt: 0 }], [{ cardId: c.id, x: 0, y: 0, width: 480, height: 600 }])
  }, { c })
  await page.evaluate(async () => { const m = await window.__mod('/src/store/cameraStore.ts'); m.useCameraStore.getState().panToWorld(240, 300, 1) })
  await page.mouse.move(1200, 20)
  await page.waitForTimeout(1500)
  const info = await page.evaluate(({ id, pick }) => {
    const card = document.querySelector(`[data-card="${id}"]`)
    const r = card.getBoundingClientRect()
    const boxes = pick.map((sel) => {
      const el = card.querySelector(sel)
      if (!el) return null
      const e = el.getBoundingClientRect()
      return { sel, x: Math.floor(e.left) - 2, y: Math.floor(e.top) - 6, w: Math.ceil(e.width) + 4, h: Math.ceil(e.height) + 12 }
    })
    return { r: [r.left, r.top, r.width, r.height], boxes, bg: getComputedStyle(card).backgroundColor }
  }, { id: c.id, pick: c.pick })
  const domPng = await page.screenshot()
  await page.evaluate(async ([id, r, bg]) => {
    const note = await window.__mod('/src/canvas/cardCanvasNote.ts'); const cs = await window.__mod('/src/store/cardStore.ts')
    const s = cs.useCardStore.getState(); const card = s.cards.get(id); const p = s.placements.get(id)
    const cv = document.createElement('canvas'); cv.id = 'near-probe'; cv.width = Math.round(r[2]); cv.height = Math.round(r[3])
    Object.assign(cv.style, { position: 'fixed', left: r[0] + 'px', top: r[1] + 'px', zIndex: 99999, background: bg })
    document.body.appendChild(cv)
    const head = document.querySelector(`[data-card="${id}"] .cardbox-card-toolbar`)?.offsetHeight ?? 31
    const srcH = card.metadata.sourcePaneH ?? (await window.__mod('/src/store/uiStore.ts')).useUiStore.getState().sourcePaneH
    note.drawCard(cv.getContext('2d'), card, 1, 1, p.width, p.height, 1, head, srcH)
  }, [c.id, info.r, info.bg])
  await page.waitForTimeout(200)
  const canvasPng = await page.screenshot()
  if (process.env.SHOT_DIR) {
    const clip = { x: info.r[0], y: info.r[1], width: info.r[2], height: Math.min(info.r[3], 600) }
    await page.screenshot({ path: `${process.env.SHOT_DIR}/near-${c.id}-canvas.png`, clip })
    await page.evaluate(() => { document.getElementById('near-probe').style.display = 'none' })
    await page.screenshot({ path: `${process.env.SHOT_DIR}/near-${c.id}-dom.png`, clip })
  }
  await page.evaluate(() => document.getElementById('near-probe')?.remove())
  const inks = await page.evaluate(async ({ a, bb, boxes }) => {
    const load = (src) => new Promise((res) => { const img = new Image(); img.onload = () => { const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const x = cv.getContext('2d'); x.drawImage(img, 0, 0); res(x.getImageData(0, 0, img.width, img.height)) }; img.src = src })
    const [A, B] = await Promise.all([load(a), load(bb)])
    const ink = (im, bx) => {
      const at = (x, y) => (y * im.width + x) * 4
      const i0 = at(bx.x, bx.y)
      const bg = [im.data[i0], im.data[i0 + 1], im.data[i0 + 2]]
      let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1
      for (let y = bx.y; y < bx.y + bx.h; y++) for (let x = bx.x; x < bx.x + bx.w; x++) {
        const i = at(x, y)
        if (Math.abs(im.data[i] - bg[0]) + Math.abs(im.data[i + 1] - bg[1]) + Math.abs(im.data[i + 2] - bg[2]) > 150) {
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
        }
      }
      return x1 < 0 ? null : { x0, y0, x1, y1 }
    }
    return boxes.map((bx) => (bx ? { sel: bx.sel, dom: ink(A, bx), canvas: ink(B, bx) } : null))
  }, { a: `data:image/png;base64,${domPng.toString('base64')}`, bb: `data:image/png;base64,${canvasPng.toString('base64')}`, boxes: info.boxes })
  for (const k of inks) {
    if (!k) continue
    if (!k.dom || !k.canvas) { rows.push({ card: c.id, sel: k.sel, note: !k.dom ? 'DOM 沒墨水' : 'canvas 沒墨水' }); continue }
    rows.push({ card: c.id, sel: k.sel, dx: k.canvas.x0 - k.dom.x0, dyTop: k.canvas.y0 - k.dom.y0, dyBottom: k.canvas.y1 - k.dom.y1 })
  }
}
await b.close()
for (const r of rows) console.log(r.card.padEnd(6), r.sel.padEnd(50), r.note ?? `dx ${r.dx}  dyTop ${r.dyTop}  dyBottom ${r.dyBottom}`)
