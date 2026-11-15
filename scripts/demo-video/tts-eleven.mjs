// 展示影片配音(ElevenLabs CLI):每個 beat 一個 mp3 + 逐句時間,寫進 manifest 給錄影與字幕對時。
//   ELEVENLABS_API_KEY=... node scripts/demo-video/tts-eleven.mjs            全部重產
//   ... node scripts/demo-video/tts-eleven.mjs open1 tm2                      只重產這幾段(其他段沿用)
//   VOICE=<voice_id> SAMPLE=名字 node ... open1 search2                       試聽:存到 voice-test/eleven/名字-段.mp3,不動 manifest
// 聲音與模型寫在 narration.json 的 eleven 欄位。字幕時間用 API 回傳的逐字時間,不用估的。
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

if (!process.env.ELEVENLABS_API_KEY) throw new Error('沒有 ELEVENLABS_API_KEY')
const conf = JSON.parse(readFileSync(new URL('./narration.json', import.meta.url), 'utf8'))
const voice = process.env.VOICE || conf.eleven.voice
const model = process.env.MODEL || conf.eleven.model
const sample = process.env.SAMPLE
const only = new Set(process.argv.slice(2))
const OUT = 'dist-video'
const audioDir = sample ? `${OUT}/voice-test/eleven` : `${OUT}/audio`
mkdirSync(audioDir, { recursive: true })

const PUNCT = /[，。、：；？！]/
// 逐字時間 → 逐句時間:在標點切開,每句從第一個字的開始到最後一個字的結束
function sentences(text, al) {
  const chars = al.characters
  const out = []
  let buf = ''; let start = null; let end = 0
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (PUNCT.test(ch)) {
      if (buf) out.push({ text: buf + ch, start, end })
      buf = ''; start = null
      continue
    }
    if (!ch.trim() && !buf) continue
    if (start === null) start = al.character_start_times_seconds[i]
    end = al.character_end_times_seconds[i]
    buf += ch
  }
  if (buf) out.push({ text: buf, start, end })
  if (out.map((s) => s.text).join('').replace(/\s/g, '') !== text.replace(/\s/g, '')) throw new Error(`逐字時間跟講稿對不上:${text}`)
  return out.map((s) => ({ text: s.text, start: +s.start.toFixed(3), end: +s.end.toFixed(3) }))
}

function duration(path) {
  return parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], { encoding: 'utf8' }))
}

function gen(beat) {
  const args = ['-y', '@elevenlabs/cli', 'text-to-speech', 'convert_with_timestamps', '--voice-id', voice, '--model-id', model,
    '--language-code', 'zh', '--seed', String(process.env.SEED ?? beat.seed ?? conf.eleven.seed ?? 7), '--text', beat.say ?? beat.text, '--format', 'json']
  if (conf.eleven.speed) args.push('--voice-settings.speed', String(conf.eleven.speed))
  // Windows 上 npx 是 .cmd,要走 shell;講稿只有中文字與全形標點,不含 shell 特殊字元
  const raw = execFileSync('npx', args.map((a) => (/[\s"]/.test(a) ? `"${a}"` : a)), { encoding: 'utf8', shell: true, maxBuffer: 64 * 1024 * 1024 })
  const res = JSON.parse(raw)
  const file = sample ? `${sample}-${beat.id}.mp3` : `${beat.id}.mp3`
  writeFileSync(`${audioDir}/${file}`, Buffer.from(res.audio_base64, 'base64'))
  // beat.say 是給合成聲念的寫法(破音字換同音字),字幕仍用 beat.text;兩者標點位置要一樣
  const sents = sentences(beat.say ?? beat.text, res.alignment)
  if (beat.say) {
    const shown = beat.text.split(/(?<=[，。、：；？！])/)
    if (shown.length !== sents.length) throw new Error(`${beat.id} 的 say 和 text 標點數不同`)
    sents.forEach((s, i) => { s.text = shown[i] })
  }
  return { id: beat.id, text: beat.text, file, duration: duration(`${audioDir}/${file}`), sentences: sents }
}

const prevPath = `${OUT}/manifest.json`
const prev = !sample && only.size && existsSync(prevPath) ? new Map(JSON.parse(readFileSync(prevPath, 'utf8')).map((b) => [b.id, b])) : new Map()
const beats = []
for (const b of conf.beats) {
  if (only.size && !only.has(b.id)) {
    if (!sample) {
      if (!prev.get(b.id)) throw new Error(`${b.id} 還沒產過,不能只重產部分`)
      beats.push(prev.get(b.id))
    }
    continue
  }
  const r = gen(b)
  beats.push(r)
  console.log(`${r.id.padEnd(8)} ${r.duration.toFixed(1)}s  ${r.sentences.length} 句`)
}
if (!sample) {
  writeFileSync(prevPath, JSON.stringify(beats, null, 1))
  console.log(`${beats.length} 段,合計 ${beats.reduce((s, b) => s + b.duration, 0).toFixed(1)}s,聲音 ${voice} / ${model}`)
}
