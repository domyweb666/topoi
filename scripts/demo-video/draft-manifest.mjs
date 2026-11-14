// 試錄用:還沒有配音時,照字數估每段長度寫一份 manifest,先把畫面動作跑通。
// 正式配音產生後 manifest 會被蓋掉;動作時間點用比例算,換了配音不用改腳本。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const conf = JSON.parse(readFileSync(new URL('./narration.json', import.meta.url), 'utf8'))
const beats = conf.beats.map((b) => {
  const chars = b.text.replace(/[，。「」、：\s]/g, '').length
  const pauses = (b.text.match(/[，。]/g) || []).length
  const duration = +(chars / 4.6 + pauses * 0.22 + 0.3).toFixed(2)
  return { id: b.id, text: b.text, file: `${b.id}.mp3`, duration, sentences: [{ text: b.text, start: 0, end: duration }] }
})
mkdirSync('dist-video', { recursive: true })
writeFileSync('dist-video/manifest.json', JSON.stringify(beats, null, 1))
console.log(beats.map((b) => `${b.id.padEnd(8)} ${b.duration}s`).join('\n'))
console.log('合計', beats.reduce((s, b) => s + b.duration, 0).toFixed(1), 's')
