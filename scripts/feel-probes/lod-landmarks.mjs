// 結構層(第 4 期)驗收:地標、跨群組連線、懸停標題。各拍一張鳥瞰圖,再用真的滑鼠停在一張卡上看提示。
//   TOPOI_PORT=5174 SHOT_DIR=<資料夾> node scripts/feel-probes/lod-landmarks.mjs [seed|real] [zoom]
// seed:?seed=2000&links=1,另外補兩個群組(假資料沒有群組),預設 zoom 0.05
// real:多米的 ~/Topoi/cardbox(CARDBOX_DIR 可改)只進瀏覽器記憶體,預設 zoom 0.1(480 寬的卡 48px,沒有自己的標題)
// 輸出:截圖路徑、懸停在卡上 / 拉近後 / 離開白板三個時間點的提示文字(拉近後與離開後應該是 null)
import { chromium } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const mode = process.argv[2] ?? 'seed'
const zoom = Number(process.argv[3] ?? (mode === 'real' ? 0.1 : 0.05))
const port = process.env.TOPOI_PORT ?? 5173
const outDir = process.env.SHOT_DIR ?? path.join(os.tmpdir(), 'topoi-feel-probes')
fs.mkdirSync(outDir, { recursive: true })

function loadReal() {
  const dataDir = process.env.CARDBOX_DIR ?? path.join(os.homedir(), 'Topoi', 'cardbox')
  const index = JSON.parse(fs.readFileSync(path.join(dataDir, 'index.json'), 'utf8'))
  const cards = []
  for (const p of index.placements) {
    const f = path.join(dataDir, 'cards', `${p.cardId}.md`)
    if (!fs.existsSync(f)) continue
    const raw = fs.readFileSync(f, 'utf8')
    // frontmatter 只要 metadata(顏色、原文格高度);其餘欄位這裡用不到
    const lines = raw.split('\n')
    let i = 0
    let metadata = {}
    if (lines[0]?.trim() === '---') {
      i = 1
      while (i < lines.length && lines[i].trim() !== '---') {
        if (lines[i].startsWith('metadata:')) {
          try { metadata = JSON.parse(lines[i].slice(9).trim()) } catch { /* 壞掉就當空的 */ }
        }
        i++
      }
      i++
      if (lines[i] === '') i++
    }
    cards.push({ id: p.cardId, md: lines.slice(i).join('\n'), metadata, createdAt: 0, updatedAt: 0 })
  }
  const have = new Set(cards.map((c) => c.id))
  return {
    cards,
    placements: index.placements.filter((p) => have.has(p.cardId)),
    sections: index.sections ?? [],
    links: index.links ?? [],
  }
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
await page.goto(`http://localhost:${port}/${mode === 'real' ? '?e2e=1' : '?seed=2000&links=1'}`)
await page.waitForSelector('.cardbox-hud')
await page.waitForTimeout(800)

if (mode === 'real') {
  await page.evaluate(async (data) => {
    const { useCardStore } = await import('/src/store/cardStore.ts')
    const { useSectionStore } = await import('/src/section/sectionStore.ts')
    const { useLinkStore } = await import('/src/link/linkStore.ts')
    useCardStore.getState().hydrate(data.cards, data.placements)
    useSectionStore.getState().hydrate(data.sections)
    useLinkStore.getState().hydrate(data.links)
  }, loadReal())
} else {
  await page.evaluate(async () => {
    const { useSectionStore } = await import('/src/section/sectionStore.ts')
    const mk = (id, x, y, w, h) => ({ id, label: id, x, y, width: w, height: h, color: '#e8dfe4', createdAt: 0 })
    useSectionStore.getState().hydrate([mk('群組A', -100, -100, 4800, 4800), mk('群組B', 8000, 8000, 5760, 5760)])
  })
}

// 鏡頭對準所有卡的中心
const pick = await page.evaluate(async (z) => {
  const { useCardStore } = await import('/src/store/cardStore.ts')
  const { useCameraStore } = await import('/src/store/cameraStore.ts')
  const ps = [...useCardStore.getState().placements.values()]
  const cx = ps.reduce((a, p) => a + p.x + p.width / 2, 0) / ps.length
  const cy = ps.reduce((a, p) => a + p.y + p.height / 2, 0) / ps.length
  useCameraStore.getState().panToWorld(cx, cy, z)
  await new Promise((r) => setTimeout(r, 300))
  // 懸停目標:離畫面中心最近的卡
  const root = document.querySelector('.cardbox-canvas').getBoundingClientRect()
  const cam = useCameraStore.getState()
  let best = null
  let bestD = Infinity
  for (const p of ps) {
    const sx = root.left + (p.x + p.width / 2) * cam.zoom + cam.x
    const sy = root.top + (p.y + p.height / 2) * cam.zoom + cam.y
    const d = Math.hypot(sx - root.left - root.width / 2, sy - root.top - root.height / 2)
    if (d < bestD) {
      bestD = d
      best = { id: p.cardId, sx, sy }
    }
  }
  return best
}, zoom)
await page.waitForTimeout(600)
const shot = path.join(outDir, `landmarks-${mode}-${zoom}.png`)
await page.screenshot({ path: shot })

const tip = () => page.evaluate(() => document.querySelector('.cardbox-hover-title')?.textContent ?? null)
await page.mouse.move(pick.sx, pick.sy)
await page.waitForTimeout(200)
const onCard = await tip()
const hoverShot = path.join(outDir, `landmarks-${mode}-${zoom}-hover.png`)
await page.screenshot({ path: hoverShot })
// 游標不動、滾輪拉近到卡片自己有標題:提示要自己收掉
await page.evaluate(async ([x, y]) => {
  const { useCameraStore } = await import('/src/store/cameraStore.ts')
  const root = document.querySelector('.cardbox-canvas').getBoundingClientRect()
  const cam = useCameraStore.getState()
  cam.zoomAt(x - root.left, y - root.top, 0.5 / cam.zoom)
}, [pick.sx, pick.sy])
await page.waitForTimeout(300)
const zoomedIn = await tip()
await page.mouse.move(640, 26) // 頂部列,離開白板
await page.waitForTimeout(200)
const left = await tip()
await browser.close()

console.log(JSON.stringify({ mode, zoom, shot, hoverShot, target: pick.id, onCard, zoomedIn, left }, null, 2))
