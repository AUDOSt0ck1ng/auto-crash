# /// script
# requires-python = ">=3.10"
# dependencies = ["edge-tts>=7", "imageio-ffmpeg>=0.5"]
# ///
"""Commentary voice for auto-crash, run by the dev server through uv.

speak <outDir>        stdin {voice,rate,pitch,lines:[{t,text}]}  stdout [{t,text,file,duration}]
merge <dir> <out.mp3> stdin [{file,start}]                       stdout {"file": name}
"""
import asyncio
import json
import os
import re
import subprocess
import sys

import edge_tts
import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def duration(path):
    # ffmpeg prints the input's length on stderr even when there is nothing to do.
    out = subprocess.run([FFMPEG, "-hide_banner", "-i", path], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    match = re.search(r"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)", out)
    if not match:
        raise RuntimeError(f"cannot read length of {path}")
    h, m, s = match.groups()
    return round(int(h) * 3600 + int(m) * 60 + float(s), 3)


async def speak(out_dir, job):
    os.makedirs(out_dir, exist_ok=True)
    gate = asyncio.Semaphore(4)

    async def one(i, line):
        name = f"{i:02d}.mp3"
        path = os.path.join(out_dir, name)
        async with gate:
            await edge_tts.Communicate(line["text"], job["voice"], rate=job["rate"], pitch=job["pitch"]).save(path)
        return {"t": line["t"], "text": line["text"], "file": name, "duration": duration(path)}

    return await asyncio.gather(*(one(i, line) for i, line in enumerate(job["lines"])))


def merge(folder, out, slots):
    if not slots:
        raise RuntimeError("nothing to merge")
    args = [FFMPEG, "-hide_banner", "-loglevel", "error", "-y"]
    for slot in slots:
        args += ["-i", os.path.join(folder, slot["file"])]
    parts = [f"[{i}:a]adelay={round(slot['start'] * 1000)}:all=1[a{i}]" for i, slot in enumerate(slots)]
    mix = "".join(f"[a{i}]" for i in range(len(slots)))
    parts.append(f"{mix}amix=inputs={len(slots)}:normalize=0:dropout_transition=0[out]")
    args += ["-filter_complex", ";".join(parts), "-map", "[out]", "-ac", "1", "-ar", "24000", "-b:a", "64k", out]
    subprocess.run(args, check=True)
    return {"file": os.path.basename(out)}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    job = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    if command == "speak" and len(sys.argv) == 3:
        result = asyncio.run(speak(sys.argv[2], job))
    elif command == "merge" and len(sys.argv) == 4:
        result = merge(sys.argv[2], sys.argv[3], job)
    else:
        sys.exit(__doc__)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
