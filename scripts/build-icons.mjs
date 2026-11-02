// 產生 Windows 用的 app 圖示(2026-11-02,規格見 .uiux-win/05-設計代號/app圖示規格.md)。
//   node scripts/build-icons.mjs [--preview <資料夾>]
// 三個來源,小尺寸不從大圖縮(縮圖不會幫你刪細節,孔會糊成網子):
//   256 / 64 / 48 / 40  ← src/assets/brand/ouji-app-icon-light.svg(圓角方底 + 藕片)
//   32 / 24 / 20 / 44   ← src/assets/brand/ouji-icon-small.svg(沒有底,藕片吃滿、孔放大)
//   16                  ← 下面的 PIXELS_16,逐像素對齊,沒有半透明邊
// 寫出 src-tauri/icons/icon.ico(八張 PNG 包成一個 ico)、32x32.png、Square44x44Logo.png。
// --preview 另外在指定資料夾放一張淺色 / 深色工作列底的放大對照圖
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const root = path.resolve(import.meta.dirname, '..')
const icons = path.join(root, 'src-tauri/icons')
const BIG = path.join(root, 'src/assets/brand/ouji-app-icon-light.svg')
const SMALL = path.join(root, 'src/assets/brand/ouji-icon-small.svg')
const PLUM = [0x8b, 0x5a, 0x71]

// 16×16:藕片 14 寬、14 高,孔對齊像素格。7 個孔照大圖的排法(2026-11-02 換新藕片):上兩個、中間三個、
// 下兩個。中孔做成 4×4 去角,比旁邊 2×2 的大一圈(大圖的中孔也最大);孔一樣大的版本看起來像鬆餅格
const PIXELS_16 = [
  '................',
  '.....######.....',
  '...##########...',
  '..###..##..###..',
  '..###..##..###..',
  '.##############.',
  '.######..######.',
  '.##..#....#..##.',
  '.##..#....#..##.',
  '.######..######.',
  '.##############.',
  '..###..##..###..',
  '..###..##..###..',
  '...##########...',
  '.....######.....',
  '................',
]

// 先畫成目標的 4 倍再縮,邊緣的抗鋸齒比直接畫小圖乾淨。SVG 原本的寬是 72 dpi 下的像素數
async function fromSvg(file, size) {
  const svgW = Number(/width="(\d+)"/.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? size)
  return sharp(file, { density: (72 * size * 4) / svgW }).resize(size, size).png().toBuffer()
}

async function pixelArt(rows) {
  const n = rows.length
  const buf = Buffer.alloc(n * n * 4)
  rows.forEach((row, y) => {
    for (let x = 0; x < n; x++) {
      if (row[x] !== '#') continue
      const i = (y * n + x) * 4
      buf[i] = PLUM[0]
      buf[i + 1] = PLUM[1]
      buf[i + 2] = PLUM[2]
      buf[i + 3] = 255
    }
  })
  return sharp(buf, { raw: { width: n, height: n, channels: 4 } }).png().toBuffer()
}

// ICO 可以直接裝 PNG(Vista 起):6 bytes 標頭 + 每張 16 bytes 目錄 + PNG 本體
function packIco(entries) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(entries.length, 4)
  const dir = Buffer.alloc(16 * entries.length)
  let offset = 6 + dir.length
  entries.forEach(({ size, png }, k) => {
    const o = k * 16
    dir.writeUInt8(size >= 256 ? 0 : size, o)
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1)
    dir.writeUInt8(0, o + 2)
    dir.writeUInt8(0, o + 3)
    dir.writeUInt16LE(1, o + 4)
    dir.writeUInt16LE(32, o + 6)
    dir.writeUInt32LE(png.length, o + 8)
    dir.writeUInt32LE(offset, o + 12)
    offset += png.length
  })
  return Buffer.concat([header, dir, ...entries.map((e) => e.png)])
}

const png = {
  16: await pixelArt(PIXELS_16),
  20: await fromSvg(SMALL, 20),
  24: await fromSvg(SMALL, 24),
  32: await fromSvg(SMALL, 32),
  40: await fromSvg(BIG, 40),
  44: await fromSvg(SMALL, 44),
  48: await fromSvg(BIG, 48),
  64: await fromSvg(BIG, 64),
  256: await fromSvg(BIG, 256),
}

// 32 排第一張:tauri-codegen 2.6 的視窗圖示(標題列、工作列)直接拿 ico 的第一張。
// 以前 16 排第一,工作列是 16 的逐像素版放大到 24,方孔又糊(2026-11-03)。
// 檔案總管、開始功能表照尺寸挑,不看順序。
fs.writeFileSync(
  path.join(icons, 'icon.ico'),
  packIco([32, 16, 20, 24, 40, 48, 64, 256].map((size) => ({ size, png: png[size] }))),
)
fs.writeFileSync(path.join(icons, '32x32.png'), png[32])
fs.writeFileSync(path.join(icons, 'Square44x44Logo.png'), png[44])
console.log('寫好 icon.ico(32 16 20 24 40 48 64 256)、32x32.png、Square44x44Logo.png')

const at = process.argv.indexOf('--preview')
if (at > 0) {
  const out = process.argv[at + 1]
  fs.mkdirSync(out, { recursive: true })
  // 每張放大 4 倍、最近鄰(看得到每一格像素),淺色工作列一排、深色工作列一排
  const sizes = [16, 20, 24, 32, 48]
  const cell = 48 * 4 + 16
  const tiles = []
  for (const [row, bg] of [[0, '#f3f3f3'], [1, '#1c1c1c']].map(([r, c]) => [r, c])) {
    for (const [col, size] of sizes.entries()) {
      const big = await sharp(png[size]).resize(size * 4, size * 4, { kernel: 'nearest' }).png().toBuffer()
      tiles.push({ input: big, left: col * cell + 8, top: row * cell + 8 })
      tiles.push({ input: png[size], left: col * cell + 8 + size * 4 + 4, top: row * cell + 8 })
    }
    tiles.push({
      input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cell * sizes.length}" height="${cell}"><rect width="100%" height="100%" fill="${bg}"/></svg>`),
      left: 0,
      top: row * cell,
      blend: 'dest-over',
    })
  }
  await sharp({ create: { width: cell * sizes.length, height: cell * 2, channels: 4, background: '#00000000' } })
    .composite(tiles)
    .png()
    .toFile(path.join(out, 'icons-preview.png'))
  console.log('對照圖:', path.join(out, 'icons-preview.png'))
}
