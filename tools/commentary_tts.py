# /// script
# requires-python = ">=3.10"
# dependencies = [
#   "imageio-ffmpeg>=0.5",
#   "winrt-runtime>=3",
#   "winrt-Windows.Foundation>=3",
#   "winrt-Windows.Foundation.Collections>=3",
#   "winrt-Windows.Media.SpeechSynthesis>=3",
#   "winrt-Windows.Storage.Streams>=3",
# ]
# ///
"""Commentary voice for auto-crash, run by the dev server through uv.

Voices are the ones built into Windows (Settings > Time & language > Speech), synthesised on this
machine without any network call.

speak <outDir>        stdin {voice,rate,lines:[{t,text}]}        stdout [{t,text,file,duration}]
merge <dir> <out.mp3> stdin [{file,start}]                       stdout {"file": name}
"""
import asyncio
import json
import os
import re
import subprocess
import sys

import imageio_ffmpeg
from winrt.windows.media.speechsynthesis import SpeechSynthesizer
from winrt.windows.storage.streams import DataReader

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def duration(path):
    # ffmpeg prints the input's length on stderr even when there is nothing to do.
    out = subprocess.run([FFMPEG, "-hide_banner", "-i", path], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    match = re.search(r"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)", out)
    if not match:
        raise RuntimeError(f"cannot read length of {path}")
    h, m, s = match.groups()
    return round(int(h) * 3600 + int(m) * 60 + float(s), 3)


def synthesizer(voice, rate):
    voices = list(SpeechSynthesizer.all_voices)
    match = next((v for v in voices if voice.lower() in v.display_name.lower()), None)
    if not match:
        raise RuntimeError(f"找不到語音 {voice}，可用：{', '.join(v.display_name for v in voices)}")
    synth = SpeechSynthesizer()
    synth.voice = match
    # rate is written like edge-tts ("+10%"); Windows takes a multiplier from 0.5 to 6.
    synth.options.speaking_rate = min(6, max(0.5, 1 + float(rate.strip().rstrip("%") or 0) / 100))
    return synth


def spoken(text):
    # The zh-TW voices spell an all-caps word letter by letter ("GO" is "G", "O"), but read "Go"
    # as a word. Only the voice gets this; the subtitle keeps the line as written.
    return re.sub(r"(?<![A-Za-z])[A-Z]{2,}(?![A-Za-z])", lambda m: m.group().capitalize(), text)


async def wav(synth, text):
    stream = await synth.synthesize_text_to_stream_async(spoken(text))
    reader = DataReader(stream.get_input_stream_at(0))
    await reader.load_async(stream.size)
    data = bytearray(stream.size)
    reader.read_bytes(data)
    return bytes(data)


async def speak(out_dir, job):
    os.makedirs(out_dir, exist_ok=True)
    synth = synthesizer(job["voice"], job.get("rate", "+0%"))
    clips = []
    for i, line in enumerate(job["lines"]):
        name = f"{i:02d}.mp3"
        path = os.path.join(out_dir, name)
        source = path[:-4] + ".wav"
        with open(source, "wb") as f:
            f.write(await wav(synth, line["text"]))
        subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", source, "-ac", "1", "-ar", "24000", "-b:a", "64k", path], check=True)
        os.remove(source)
        clips.append({"t": line["t"], "text": line["text"], "file": name, "duration": duration(path)})
    return clips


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
    sys.stderr.reconfigure(encoding="utf-8")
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
