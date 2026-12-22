# 產生 assets/audio/sfx 的程序化音效。在專案根目錄執行：python tools/gen-sfx.py
# preview.wav 是試聽混音，輸出到 .cache/，不進版控。
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

S = 44100
rng = np.random.default_rng(38)
root = Path("assets/audio/sfx")
root.mkdir(parents=True, exist_ok=True)
preview = Path(".cache/sfx-preview.wav")
preview.parent.mkdir(exist_ok=True)


def clock(d):
    return np.arange(round(S * d)) / S


def noise(t, a, b):
    x = sosfilt(butter(3, [a, b], fs=S, btype="bandpass", output="sos"), rng.normal(size=len(t)))
    return x / x.std()


def sin(f, t):
    return np.sin(2 * np.pi * f * t)


def fade(t, a=0.01, b=0.05):
    return np.minimum(1, t / a) * np.minimum(1, (t[-1] - t) / b)


sounds = {}


def save(name, x, loop=False, path=None):
    if loop:
        n = 4410
        f = np.linspace(0, 1, n)
        x[-n:] = x[-n:] * (1 - f) + x[:n] * f
        x = x[n:]
    x = x / np.max(abs(x)) * 0.77
    sounds[name] = x
    with wave.open(str(path or root / (name + ".wav")), "wb") as w:
        w.setparams((1, 2, S, 0, "NONE", "NONE"))
        w.writeframes((x * 32767).astype("<i2").tobytes())


t = clock(4.1)
for name, f in [("engine_idle", 41), ("engine_running", 87)]:
    p = np.cumsum(f * (1 + 0.017 * sin(4, t) + 0.013 * sin(1, t))) / S
    x = sum(
        sin(k, p) * a for k, a in enumerate([0, 0.7, 1, 0.38, 0.25, 0.22, 0.09, 0.07, 0.1, 0.05])
    )
    save(
        name,
        np.tanh(0.75 * x * (0.85 + 0.15 * sin(0.5, p)))
        + 0.14 * noise(t, 120, 710)
        + 0.045 * noise(t, 900, 2400),
        True,
    )
save("wind_speed", noise(t, 85, 520) + 0.19 * noise(t, 610, 3500), True)
save(
    "slipstream",
    (0.73 + 0.22 * sin(7, t)) * (noise(t, 150, 460) + 0.3 * noise(t, 850, 2500))
    + 0.45 * sin(330, t)
    + 0.24 * sin(495, t),
    True,
)
save(
    "tire_skid",
    noise(t, 980, 3800)
    + 1.3 * np.sin(6600 * t + 3 * sin(7, t) + 1.5 * sin(13, t))
    + 0.42 * sin(1760, t),
    True,
)
t = clock(1.35)
save(
    "overtake_whoosh",
    fade(t)
    * np.exp(-12 * (t - 0.59) ** 2)
    * (
        noise(t, 120, 940)
        + 0.25 * noise(t, 1100, 4800)
        + 1.2 * np.sin(2 * np.pi * (342 * t - 85 * t * t))
    ),
)
save(
    "turbo_boost",
    fade(t)
    * (
        0.6 * noise(t, 350, 4300) * np.exp(-4 * abs(t - 0.45))
        + np.sin(2 * np.pi * (200 * t + 560 * t * t)) * np.exp(-6 * abs(t - 0.36))
        + 1.4 * sin(103, t) * np.exp(-6 * abs(t - 0.52))
    ),
)
for k, name in enumerate(["collision_light", "collision_heavy"]):
    save(
        name,
        fade(t, 0.002)
        * (
            (noise(t, 150, 3300) + 2 * sin(147 - k * 63, t)) * np.exp(-(27 - 16 * k) * t)
            + noise(t, 2200, 7900) * np.exp(-65 * t)
            + 0.52 * sin(550, t) * np.exp(-21 * t)
        ),
    )
for name, notes, d in [
    ("countdown", [660], 0.2),
    ("race_start", [1320], 0.52),
    ("lap_complete", [660, 988], 0.14),
    ("final_lap", [660, 880, 1320], 0.16),
    ("finish", [523, 659, 784, 1047, 1319, 1568], 0.15),
    ("ui_click", [932], 0.075),
]:
    t = clock(d * len(notes) + d * 0.7)
    x = t * 0
    for i, f in enumerate(notes):
        u = np.maximum(0, t - i * d)
        x += (
            (sin(f, u) + 0.24 * sin(2 * f, u) + 0.15 * sin(0.5 * f, u))
            * np.minimum(1, u / 0.005)
            * np.exp(-3 * u / d)
        )
    save(name, x * fade(t, 0.002, 0.025))
mix = clock(14) * 0


def add(name, start, vol, d=None):
    x = sounds[name]
    if d:
        x = np.resize(x, round(S * d)) * fade(clock(d), 0.28, 0.42)
    i = round(S * start)
    mix[i : i + len(x)] += vol * x


add("engine_idle", 0, 0.33, 3.5)
for i in range(3):
    add("countdown", 0.2 + i, 0.28)
add("race_start", 3.2, 0.32)
add("engine_running", 3.1, 0.35, 9.2)
add("wind_speed", 3.8, 0.18, 8.6)
add("slipstream", 5, 0.28, 2.7)
add("turbo_boost", 7, 0.44)
add("overtake_whoosh", 8, 0.65)
add("tire_skid", 9.7, 0.22, 1.1)
add("collision_light", 10.6, 0.38)
add("finish", 12.1, 0.41)
sounds_only = dict(sounds)
save("preview", mix, path=preview)
for name in sounds_only:
    with wave.open(str(root / (name + ".wav"))) as w:
        assert w.getnframes() == len(sounds[name]) and w.getframerate() == S
print(len(sounds_only))
