# 合成:幀 → 影片、配音照 timeline 擺位、產 srt/ass、燒字幕。
# 字幕規格照 domi-subtitle-format 橫式:單行 14-18 字、斷在標點、不加標點、白字黑邊。
# 用法:python scripts/demo-video/compose.py [--silent] [--subs-only]
# --silent:還沒有配音時出一支無聲、有字幕的試看版(字幕時間用 draft-manifest.mjs 估的長度)。
import json
import re
import subprocess
import sys
from pathlib import Path

OUT = Path("dist-video").resolve()
NAME = "藕記展示_第六版"
manifest = {b["id"]: b for b in json.loads((OUT / "manifest.json").read_text(encoding="utf-8"))}
timeline = json.loads((OUT / "timeline.json").read_text(encoding="utf-8"))
MAX_LINE = 18


def split_line(sentence: str) -> list[str]:
    parts = [p.strip() for p in re.split(r"[，,。：:；;？?！!—]", sentence) if p.strip()]
    merged: list[str] = []
    for p in parts:
        # 太短的句段併到下一段前面,不然字幕一閃而過;中間留空格當停頓
        if merged and len(merged[-1]) <= 4 and len(merged[-1]) + len(p) + 1 <= MAX_LINE:
            merged[-1] = f"{merged[-1]} {p}"
        else:
            merged.append(p)
    for m in merged:
        if len(m) > MAX_LINE:
            print(f"字幕過長({len(m)} 字):{m}")
    return merged


cues = []
for item in timeline["beats"]:
    b = manifest[item["id"]]
    for s in b["sentences"]:
        lines = split_line(s["text"])
        total = sum(len(x) for x in lines)
        t = item["start"] + s["start"]
        span = s["end"] - s["start"]
        for line in lines:
            d = span * len(line) / total
            cues.append((t, t + d, line))
            t += d


# 配音的句子邊界會互相重疊幾十毫秒,字幕重疊的那幾幀會上下疊兩行
cues = [(a, min(b, cues[i + 1][0]) if i + 1 < len(cues) else b, t) for i, (a, b, t) in enumerate(cues)]


def stamp(t: float, sep: str = ",") -> str:
    ms = round(t * 1000)
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02}{sep}{ms:03}"


def ass_stamp(t: float) -> str:
    cs = round(t * 100)
    h, cs = divmod(cs, 360000)
    m, cs = divmod(cs, 6000)
    s, cs = divmod(cs, 100)
    return f"{h}:{m:02}:{s:02}.{cs:02}"


(OUT / "subs.srt").write_text(
    "\n".join(f"{i}\n{stamp(a)} --> {stamp(b)}\n{t}\n" for i, (a, b, t) in enumerate(cues, 1)),
    encoding="utf-8",
)
ass = """[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Source Han Sans TC,54,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,4,1,2,40,40,84,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
ass += "".join(f"Dialogue: 0,{ass_stamp(a)},{ass_stamp(b)},Default,,0,0,0,,{t}\n" for a, b, t in cues)
(OUT / "subs.ass").write_text(ass, encoding="utf-8")

# --subs-only:幀已清掉時,只重新產生字幕並燒到無字幕版,不重新編碼畫面與配音的來源
if '--subs-only' in sys.argv:
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", f"{NAME}_無字幕.mp4", "-vf", "subtitles=subs.ass", "-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", f"{NAME}.mp4"], cwd=OUT, check=True)
    print(f"{len(cues)} 條字幕,只重燒字幕")
    sys.exit(0)

enc_v = ["-c:v", "libx264", "-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-colorspace", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", "-t", f"{timeline['total']:.3f}"]
scale = "fps=30,scale=1920:1080:flags=lanczos:out_color_matrix=bt709"
if "--silent" in sys.argv:
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", "frames.txt", "-vf", f"{scale},subtitles=subs.ass", "-an", *enc_v, f"{NAME}_試看無配音.mp4"], cwd=OUT, check=True)
    print(f"{len(cues)} 條字幕,總長 {timeline['total']:.1f}s(無配音試看版)")
    sys.exit(0)

# 配音:每段各自延遲到 timeline 的時間點再混在一起
inputs, filters, labels = [], [], []
for i, item in enumerate(timeline["beats"]):
    inputs += ["-i", str(OUT / "audio" / manifest[item["id"]]["file"])]
    filters.append(f"[{i}:a]adelay={round(item['start'] * 1000)}:all=1[a{i}]")
    labels.append(f"[a{i}]")
n = len(labels)
graph = ";".join(filters) + f";{''.join(labels)}amix=inputs={n}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[out]"
subprocess.run(
    ["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", graph, "-map", "[out]", "-t", f"{timeline['total']:.3f}", "-c:a", "aac", "-b:a", "192k", str(OUT / "voice.m4a")],
    check=True,
)

# cwd 設在 OUT:frames.txt 的相對路徑、subtitles 濾鏡不吃 Windows 磁碟冒號
base = ["-f", "concat", "-safe", "0", "-i", "frames.txt", "-i", "voice.m4a"]
enc = [*enc_v, "-c:a", "copy"]
subprocess.run(["ffmpeg", "-y", "-v", "error", *base, "-vf", scale, *enc, f"{NAME}_無字幕.mp4"], cwd=OUT, check=True)
subprocess.run(["ffmpeg", "-y", "-v", "error", *base, "-vf", f"{scale},subtitles=subs.ass", *enc, f"{NAME}.mp4"], cwd=OUT, check=True)
print(f"{len(cues)} 條字幕,總長 {timeline['total']:.1f}s")
