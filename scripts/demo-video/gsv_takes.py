# 用訓練好的 GPT-SoVITS 模型,每段配音生成多個版本。
# 在整合包根目錄用整合包的 runtime 執行:
#   runtime\python.exe -s E:/Topoi/scripts/demo-video/gsv_takes.py
# 語言固定 zh:自動偵測會把「這是藕記,」誤判成別的語言。按句號切(cut3)讓句間有真的停頓,逗號切太碎則上下文不夠。
# 溫度 0.8、語速 0.9 是多米試聽選的 D:比 0.6 自然,語速接近他平常的每秒 4.5 字(2026-11-07)
import json, os, sys
sys.path[:0] = [os.getcwd(), os.path.join(os.getcwd(), 'GPT_SoVITS')]
import numpy as np, soundfile as sf
from TTS_infer_pack.TTS import TTS, TTS_Config

ROOT = 'E:/Topoi/scripts/demo-video'
OUT = 'E:/Topoi/dist-video/takes'
SEEDS = [42, 7, 123, 2024, 99, 1, 5, 77]
CONF = json.load(open(f'{ROOT}/narration.json', encoding='utf-8'))
REF = json.load(open('E:/GPT-SoVITS/voice/ref.json', encoding='utf-8'))
only = set(sys.argv[1:])
tts = TTS(TTS_Config({'custom': {
    'bert_base_path': 'GPT_SoVITS/pretrained_models/chinese-roberta-wwm-ext-large',
    'cnhuhbert_base_path': 'GPT_SoVITS/pretrained_models/chinese-hubert-base',
    'device': 'cuda', 'is_half': True, 'version': 'v5dev',
    't2s_weights_path': 'GPT_weights_v5dev/domi-e15.ckpt',
    'vits_weights_path': 'SoVITS_weights_v5dev/domi_e8_s1128_l32.pth',
}}))
for beat in CONF['beats']:
    if only and beat['id'] not in only:
        continue
    d = f"{OUT}/{beat['id']}"
    os.makedirs(d, exist_ok=True)
    for seed in SEEDS:
        parts = list(tts.run({
            'text': beat.get('say', beat['text']), 'text_lang': 'zh', 'ref_audio_path': REF['path'], 'prompt_text': REF['text'], 'prompt_lang': 'zh',
            'top_k': 10, 'top_p': 1, 'temperature': 0.8, 'text_split_method': 'cut3', 'batch_size': 1, 'speed_factor': 0.9,
            'fragment_interval': 0.45, 'seed': seed, 'parallel_infer': False, 'repetition_penalty': 1.35, 'streaming_mode': False,
        }))
        sf.write(f'{d}/s{seed}.wav', np.concatenate([a for _, a in parts]), parts[0][0])
    print('done', beat['id'], flush=True)
