# 每段挑語音辨識最接近講稿的版本,產生 record.mjs / compose.py 用的 manifest。
# 用整合包的 runtime 執行(有 pypinyin)。比對拼音不比字:同音字不算念錯。
# 字幕時間:用片段裡的停頓對齊標點,找不到停頓才按字數比例估。
import json, os, re, shutil, subprocess

from pypinyin import lazy_pinyin

ROOT = 'E:/Topoi/scripts/demo-video'
DIST = 'E:/Topoi/dist-video'
OUT = f'{DIST}/takes'
CONF = json.load(open(f'{ROOT}/narration.json', encoding='utf-8'))
TR = json.load(open(f'{OUT}/transcripts.json', encoding='utf-8'))
NUM = {'七十': '70', '八十七': '87', '三十': '30', '五千': '5000', '百分之五': '5%', '一百一十': '110'}


def syllables(s: str) -> list[str]:
    out = []
    for tok in re.findall(r'[a-zA-Z]+|\d+|[\u4e00-\u9fff]', s):
        out.append(tok.lower() if tok.isascii() else lazy_pinyin(tok)[0])
    return out


def distance(a, b) -> int:
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, y in enumerate(b, 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (x != y))
    return d[-1]


def score(text: str, heard: str) -> float:
    for k, v in NUM.items():
        text_alt = text.replace(k, v)
        if v in heard:
            text = text_alt
    a, b = syllables(text), syllables(heard)
    err = distance(a, b) / max(1, len(a))
    # 「藕記」是產品名,念錯比其他字嚴重
    if '藕記' in text and 'ou ji' not in ' '.join(b):
        err += 0.15
    return err


def duration(path: str) -> float:
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def pauses(path: str) -> list[float]:
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'silencedetect=n=-38dB:d=0.12', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace')
    starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r.stderr)]
    ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r.stderr)]
    return [(s + e) / 2 for s, e in zip(starts, ends)]


def sentence_times(text: str, path: str, dur: float) -> list[dict]:
    pieces = [p for p in re.findall(r'[^，,。：:；;？?！!—]+[，,。：:；;？?！!—]*', text) if p.strip()]
    weights = [len(re.sub(r'[，,。：:；;？?！!—、「」\s]', '', p)) for p in pieces]
    total = sum(weights)
    gaps = pauses(path)
    speech_end = max(dur - 0.15, 0.1)
    out, pos, left = [], 0.0, total
    for i, (piece, w) in enumerate(zip(pieces, weights)):
        # 用「還沒念的字」估這段結尾:前一段對到較晚的停頓時,後面不會被擠成零長度
        end = pos + (speech_end - pos) * w / max(1, left)
        if i < len(pieces) - 1 and gaps:
            near = min(gaps, key=lambda g: abs(g - end))
            floor = pos + 0.17 * max(1, w)  # 一秒約六字,停頓不能早於念完這段
            # 片尾的靜音也算停頓;對到它會把後面的字擠掉,所以要替還沒念的字留時間
            ceiling = speech_end - 0.15 * (left - w)
            if abs(near - end) < 0.9 and floor <= near <= ceiling:
                end = near
        left -= w
        out.append({'text': piece, 'start': round(pos, 3), 'end': round(end, 3)})
        pos = end
    return out


manifest, report = [], []
audio = f'{DIST}/audio'
os.makedirs(audio, exist_ok=True)
for beat in CONF['beats']:
    id_ = beat['id']
    takes = {f: h for f, h in TR.items() if f.split('/')[-2] == id_}
    best = min(takes, key=lambda f: score(beat.get('say', beat['text']), takes[f]))
    dest = f'{audio}/{id_}.wav'
    shutil.copyfile(best, dest)
    dur = duration(dest)
    manifest.append({'id': id_, 'text': beat['text'], 'file': f'{id_}.wav', 'duration': dur, 'sentences': sentence_times(beat['text'], dest, dur)})
    report.append({'id': id_, 'take': os.path.basename(best), 'err': round(score(beat.get('say', beat['text']), takes[best]), 3), 'heard': takes[best]})
json.dump(manifest, open(f'{DIST}/manifest.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump(report, open(f'{OUT}/selected.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
for r in report:
    print(r['id'].ljust(8), r['take'].ljust(10), r['err'], r['heard'][:70])
print('total', round(sum(m['duration'] for m in manifest), 1))
