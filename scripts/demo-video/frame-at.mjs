// 檢查用:把指定秒數的那一幀複製到 dist-video/probe/t-秒數.jpg
//   node scripts/demo-video/frame-at.mjs 3 12.5 40
import { copyFileSync, readFileSync } from 'node:fs'

const lines = readFileSync('dist-video/frames.txt', 'utf8').split('\n')
const frames = []
let t = 0
for (let i = 0; i + 1 < lines.length; i += 2) {
  const file = lines[i].match(/'(.+)'/)[1]
  frames.push({ t, file })
  t += parseFloat(lines[i + 1].split(' ')[1])
}
for (const arg of process.argv.slice(2)) {
  const want = parseFloat(arg)
  const f = frames.findLast((x) => x.t <= want) ?? frames[0]
  copyFileSync(`dist-video/${f.file}`, `dist-video/probe/t-${arg}.jpg`)
}
console.log('總長', t.toFixed(1))
