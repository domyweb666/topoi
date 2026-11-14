# 展示影片配音:每個 beat 生成一個 mp3 + 句子時間,寫進 manifest 給錄影腳本對時用。
# 用法:<有 edge-tts 7.3+ 的 python> scripts/demo-video/tts.py [輸出資料夾]
# 為什麼要 7.3+:舊版握手被服務回 403(2026-11-06 實測 7.2.8 不行)。
import asyncio
import json
import subprocess
import sys
from pathlib import Path

import edge_tts

HERE = Path(__file__).parent
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "dist-video") / "audio"
OUT.mkdir(parents=True, exist_ok=True)
CONF = json.loads((HERE / "narration.json").read_text(encoding="utf-8"))


def duration(path: Path) -> float:
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(r.stdout.strip())


async def gen(beat: dict) -> dict:
    path = OUT / f"{beat['id']}.mp3"
    # 同一句有時回 NoAudioReceived、重送就好(2026-11-06 YunJhe 實測是隨機的,跟文字無關)
    for attempt in range(6):
        sentences = []
        tts = edge_tts.Communicate(beat["text"], CONF["voice"], rate=CONF["rate"], boundary="SentenceBoundary")
        try:
            with path.open("wb") as f:
                async for chunk in tts.stream():
                    if chunk["type"] == "audio":
                        f.write(chunk["data"])
                    elif chunk["type"] == "SentenceBoundary":
                        sentences.append({
                            "text": chunk["text"],
                            "start": chunk["offset"] / 1e7,
                            "end": (chunk["offset"] + chunk["duration"]) / 1e7,
                        })
            break
        except edge_tts.exceptions.NoAudioReceived:
            if attempt == 5:
                raise
            await asyncio.sleep(3 * (attempt + 1))
    return {"id": beat["id"], "text": beat["text"], "file": path.name, "duration": duration(path), "sentences": sentences}


async def main() -> None:
    beats = [await gen(b) for b in CONF["beats"]]
    (OUT.parent / "manifest.json").write_text(json.dumps(beats, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(beats)} beats, {sum(b['duration'] for b in beats):.1f}s")
    for b in beats:
        print(f"{b['id']:8} {b['duration']:5.1f}s  {len(b['sentences'])} sentences")


asyncio.run(main())
