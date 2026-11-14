# 把每個配音版本轉成文字,給 gsv_select.py 評分。用系統 Python 執行(整合包內的 ctranslate2 載不起來)
import glob, json, os
from faster_whisper import WhisperModel

OUT = 'E:/Topoi/dist-video/takes'
m = WhisperModel('small', device='cuda', compute_type='float16')
res = {}
for f in sorted(glob.glob(f'{OUT}/*/*.wav')):
    # 不給詞彙提示:提示「藕記」會讓念歪的也被辨識成對的
    s, _ = m.transcribe(f, language='zh', initial_prompt='以下是繁體中文。', beam_size=5)
    res[f.replace(os.sep, '/')] = ''.join(x.text for x in s)
json.dump(res, open(f'{OUT}/transcripts.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(len(res), 'takes transcribed')
