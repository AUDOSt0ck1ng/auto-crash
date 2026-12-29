# /// script
# requires-python = ">=3.10"
# dependencies = [
#   "imageio-ffmpeg>=0.5",
#   "opencc-python-reimplemented>=0.1.7",
#   "winrt-runtime>=3",
#   "winrt-Windows.Foundation>=3",
#   "winrt-Windows.Foundation.Collections>=3",
#   "winrt-Windows.Media.SpeechSynthesis>=3",
#   "winrt-Windows.Storage.Streams>=3",
# ]
# ///
"""Commentary voice for auto-crash, run by the dev server through uv.

Two providers, picked by options.provider (tts.options in data/commentary.json):
  windows      (default) the voices built into Windows (Settings > Time & language > Speech),
               synthesised on this machine without any network call.
  voicestudio  a VoiceStudio backend (POST /generate, one line per call). options: url
               (default http://127.0.0.1:3900), profile_id, language, engine (VoiceStudio's TTS
               engine id), speed (default from rate), params (any other /generate form field),
               apiKey, simplify (true: the voice gets the line in Simplified characters, which
               the model reads more accurately; the subtitle keeps the line as written).

speak <outDir>        stdin {voice,rate,options,lines:[{t,text,spoken?,file?}]}   stdout [{t,text,file,duration}]
merge <dir> <out.mp3> stdin [{file,start}]                          stdout {"file": name}
voices                stdin {}                                      stdout [{id,name,language,gender}]

spoken is what the voice reads when it differs from the subtitle, such as with [pause 300ms] in it.
file names the clip (default 00.mp3, 01.mp3 and so on), so two voices can share a folder.

A Windows voice is named by its id from `voices` (MSTTS_V110_zhTW_ZhiweiM) or by part of its
display name (Microsoft Zhiwei).
"""
import asyncio
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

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


def rate_factor(rate):
    # rate is written like edge-tts ("+10%").
    return 1 + float(str(rate).strip().rstrip("%") or 0) / 100


def token(voice):
    # The id is a registry path; its last part is enough to name the voice.
    return voice.id.rsplit("\\", 1)[-1]


def windows_voices():
    from winrt.windows.media.speechsynthesis import SpeechSynthesizer, VoiceGender

    return [{"id": token(v), "name": v.display_name, "language": v.language,
             "gender": "female" if v.gender == VoiceGender.FEMALE else "male"} for v in SpeechSynthesizer.all_voices]


def synthesizer(voice, rate):
    from winrt.windows.media.speechsynthesis import SpeechSynthesizer

    voices = list(SpeechSynthesizer.all_voices)
    match = next((v for v in voices if token(v) == voice), None) or next((v for v in voices if voice.lower() in v.display_name.lower()), None)
    if not match:
        raise RuntimeError(f"找不到語音 {voice}，可用：{', '.join(v.display_name for v in voices)}")
    synth = SpeechSynthesizer()
    synth.voice = match
    # Windows takes a multiplier from 0.5 to 6.
    synth.options.speaking_rate = min(6, max(0.5, rate_factor(rate)))
    return synth


def spoken(text):
    # The zh-TW voices spell an all-caps word letter by letter ("GO" is "G", "O"), but read "Go"
    # as a word. Only the voice gets this; the subtitle keeps the line as written.
    return re.sub(r"(?<![A-Za-z])[A-Z]{2,}(?![A-Za-z])", lambda m: m.group().capitalize(), text)


async def wav(synth, text):
    from winrt.windows.storage.streams import DataReader

    stream = await synth.synthesize_text_to_stream_async(spoken(text))
    reader = DataReader(stream.get_input_stream_at(0))
    await reader.load_async(stream.size)
    data = bytearray(stream.size)
    reader.read_bytes(data)
    return bytes(data)


def voicestudio(job):
    """Returns text -> WAV bytes from VoiceStudio's POST /generate (no streaming: the body is the WAV)."""
    options = job.get("options") or {}
    url = options.get("url", "http://127.0.0.1:3900").rstrip("/") + "/generate"
    form = {k: v for k, v in (options.get("params") or {}).items() if v is not None}
    for key in ("profile_id", "language", "engine"):
        if options.get(key):
            form[key] = options[key]
    form["speed"] = options.get("speed", round(rate_factor(job.get("rate", "+0%")), 3))
    headers = {"Authorization": f"Bearer {options['apiKey']}"} if options.get("apiKey") else {}

    if options.get("simplify"):
        from opencc import OpenCC

        to_simplified = OpenCC("tw2s").convert
    else:
        def to_simplified(text):
            return text

    def generate(text):
        text = to_simplified(text)
        body = urllib.parse.urlencode({**{k: str(v).lower() if isinstance(v, bool) else v for k, v in form.items()}, "text": text}).encode()
        request = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(request) as response:
                dropped = response.headers.get("X-OmniVoice-Dropped-Chunks")
                if dropped:
                    print(f"VoiceStudio 漏念 {dropped} 段：{text}", file=sys.stderr)
                return response.read()
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"VoiceStudio {e.code}：{e.read().decode('utf-8', 'replace')[:500]}") from e
        except urllib.error.URLError as e:
            raise RuntimeError(f"連不到 VoiceStudio（{url}）：{e.reason}") from e

    return generate


async def speak(out_dir, job):
    os.makedirs(out_dir, exist_ok=True)
    provider = (job.get("options") or {}).get("provider", "windows")
    if provider == "voicestudio":
        generate = voicestudio(job)
        async def voice(text):
            return generate(text)
    elif provider == "windows":
        synth = synthesizer(job["voice"], job.get("rate", "+0%"))
        async def voice(text):
            return await wav(synth, text)
    else:
        raise RuntimeError(f"不認得的語音來源：{provider}")
    clips = []
    for i, line in enumerate(job["lines"]):
        name = line.get("file") or f"{i:02d}.mp3"
        path = os.path.join(out_dir, name)
        source = path[:-4] + ".wav"
        with open(source, "wb") as f:
            f.write(await voice(line.get("spoken") or line["text"]))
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
    elif command == "voices" and len(sys.argv) == 2:
        result = windows_voices()
    else:
        sys.exit(__doc__)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
