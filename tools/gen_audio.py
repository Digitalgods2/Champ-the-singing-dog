"""
gen_audio.py -- synthesises every sound effect and writes them as WAV files.

Run from the repo root:

    python tools/gen_audio.py

Outputs assets/audio/*.wav plus assets/audio/manifest.json.

Everything here is generated from oscillators, envelopes and filtered noise --
there are no samples or recordings involved, so the whole soundtrack is original
and redistributable. Music is *not* baked: stage and boss themes are sequenced
live in the browser so they can loop seamlessly and react to gameplay.

Requires: numpy
"""

from __future__ import annotations

import json
import os
import struct
import sys
from typing import Callable, Dict, List, Optional

import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets", "audio")


# ---------------------------------------------------------------------------
# Synth primitives
# ---------------------------------------------------------------------------

def t_axis(dur: float) -> np.ndarray:
    return np.arange(int(SR * dur)) / SR


def _phase(freq, dur: float) -> np.ndarray:
    """Instantaneous phase for a constant or time-varying frequency."""
    t = t_axis(dur)
    f = np.full_like(t, float(freq)) if np.isscalar(freq) else np.asarray(freq)[:len(t)]
    return 2 * np.pi * np.cumsum(f) / SR


def osc(freq, dur: float, wave: str = "square", duty: float = 0.5) -> np.ndarray:
    ph = _phase(freq, dur)
    if wave == "sine":
        return np.sin(ph)
    if wave == "square":
        return np.where((ph / (2 * np.pi)) % 1.0 < duty, 1.0, -1.0)
    if wave == "saw":
        return 2.0 * ((ph / (2 * np.pi)) % 1.0) - 1.0
    if wave == "tri":
        x = (ph / (2 * np.pi)) % 1.0
        return 4 * np.abs(x - 0.5) - 1.0
    if wave == "noise":
        return np.random.default_rng(abs(hash((float(np.sum(ph)), dur))) % 2**32
                                     ).uniform(-1, 1, len(ph))
    raise ValueError(wave)


def env(dur: float, a: float = 0.005, d: float = 0.05, s: float = 0.7,
        r: float = 0.1) -> np.ndarray:
    """ADSR envelope stretched to fit `dur`."""
    n = int(SR * dur)
    na, nd, nr = int(SR * a), int(SR * d), int(SR * r)
    ns = max(0, n - na - nd - nr)
    parts = [np.linspace(0, 1, max(1, na)),
             np.linspace(1, s, max(1, nd)),
             np.full(ns, s),
             np.linspace(s, 0, max(1, nr))]
    e = np.concatenate(parts)
    return np.resize(e, n)


def decay(dur: float, k: float = 8.0) -> np.ndarray:
    """Simple exponential decay -- the workhorse for blips and hits."""
    return np.exp(-k * t_axis(dur) / max(dur, 1e-6))


def sweep(f0: float, f1: float, dur: float, curve: str = "lin") -> np.ndarray:
    t = np.linspace(0, 1, int(SR * dur))
    if curve == "exp":
        return f0 * (f1 / f0) ** t
    return f0 + (f1 - f0) * t


def lowpass(x: np.ndarray, cutoff: float) -> np.ndarray:
    """One-pole lowpass -- rounds off the harshest edges of square/noise."""
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc
        y[i] = acc
    return y


def hipass(x: np.ndarray, cutoff: float) -> np.ndarray:
    return x - lowpass(x, cutoff)


def mix(*parts: np.ndarray) -> np.ndarray:
    n = max(len(p) for p in parts)
    out = np.zeros(n)
    for p in parts:
        out[:len(p)] += p
    return out


def seq(*parts: np.ndarray) -> np.ndarray:
    return np.concatenate(parts) if parts else np.zeros(0)


def silence(dur: float) -> np.ndarray:
    return np.zeros(int(SR * dur))


def pad(x: np.ndarray, dur: float) -> np.ndarray:
    n = int(SR * dur)
    return np.pad(x, (0, max(0, n - len(x))))[:n]


def norm(x: np.ndarray, peak: float = 0.85) -> np.ndarray:
    m = np.max(np.abs(x)) or 1.0
    return x / m * peak


def note(freq: float, dur: float, wave: str = "square", k: float = 6.0,
         vol: float = 1.0, duty: float = 0.5) -> np.ndarray:
    return osc(freq, dur, wave, duty) * decay(dur, k) * vol


# Equal-tempered helper: MIDI note number -> Hz
def hz(n: float) -> float:
    return 440.0 * 2 ** ((n - 69) / 12.0)


# ---------------------------------------------------------------------------
# Sound definitions
# ---------------------------------------------------------------------------
# Each entry returns a mono float array in roughly [-1, 1].

def s_step_a():
    n = lowpass(osc(0, 0.07, "noise"), 1800) * decay(0.07, 22)
    return mix(n, note(90, 0.05, "sine", 30, 0.5))


def s_step_b():
    n = lowpass(osc(0, 0.07, "noise"), 1400) * decay(0.07, 24)
    return mix(n, note(76, 0.05, "sine", 30, 0.5))


def s_climb():
    return mix(note(hz(60), 0.09, "square", 14, 0.5, 0.25),
               lowpass(osc(0, 0.09, "noise"), 900) * decay(0.09, 18) * 0.4)


def s_bark():
    """Two-part yap: a bright attack, then a quick downward woof."""
    a = osc(sweep(760, 300, 0.09, "exp"), 0.09, "square", 0.35) * decay(0.09, 9)
    b = osc(sweep(340, 170, 0.13, "exp"), 0.13, "saw") * decay(0.13, 7) * 0.8
    growl = lowpass(osc(0, 0.13, "noise"), 2200) * decay(0.13, 12) * 0.35
    return norm(mix(a, pad(b, 0.09 + 0.13)[int(SR * 0.0):], growl))


def s_sniff():
    n = hipass(osc(0, 0.16, "noise"), 900) * decay(0.16, 5)
    wobble = 1 + 0.4 * np.sin(2 * np.pi * 18 * t_axis(0.16))
    return norm(n * wobble * 0.6)


def s_jump():
    return norm(osc(sweep(260, 720, 0.16, "exp"), 0.16, "square", 0.4)
                * decay(0.16, 5))


def s_land():
    return norm(mix(lowpass(osc(0, 0.1, "noise"), 700) * decay(0.1, 16),
                    note(70, 0.1, "sine", 18, 0.7)))


def s_cheese(i: int):
    """Collection blip -- rises with the cheese chain multiplier."""
    base = hz(72 + i * 4)
    return norm(mix(note(base, 0.13, "square", 9, 0.7, 0.5),
                    note(base * 2, 0.10, "sine", 12, 0.4),
                    note(base * 3, 0.07, "sine", 16, 0.2)))


def s_cheese_rare():
    ns = [hz(72), hz(76), hz(79), hz(84)]
    return norm(seq(*[mix(note(f, 0.09, "square", 8, 0.7),
                          note(f * 2, 0.09, "sine", 10, 0.3)) for f in ns]))


def s_gas():
    """The comic puff: filtered noise with a descending 'blat' underneath."""
    dur = 0.42
    n = lowpass(osc(0, dur, "noise"), 480) * decay(dur, 3.4)
    blat = osc(sweep(150, 58, dur, "exp"), dur, "saw", 0.6) * decay(dur, 3.0)
    wob = 1 + 0.5 * np.sin(2 * np.pi * 26 * t_axis(dur))
    return norm(mix(n * 0.8, blat * wob * 0.7))


def s_jet():
    """The jet blast: a long pressurised roar with a rising whistle on top."""
    dur = 0.75
    body = lowpass(osc(0, dur, "noise"), 900) * env(dur, 0.02, 0.10, 0.75, 0.28)
    roar = osc(sweep(190, 74, dur, "exp"), dur, "saw", 0.55) * env(dur, 0.01, 0.08, 0.7, 0.3)
    whistle = osc(sweep(700, 2100, dur, "exp"), dur, "sine") * decay(dur, 2.6) * 0.28
    wob = 1 + 0.28 * np.sin(2 * np.pi * 42 * t_axis(dur))
    return norm(mix(body * 0.95, roar * 0.8 * wob, whistle))


def s_jet_empty():
    return norm(mix(note(hz(52), 0.09, "square", 26, 0.5, 0.2),
                    lowpass(osc(0, 0.07, "noise"), 700) * decay(0.07, 24) * 0.4))


def s_cheddar():
    """Pickup fanfare -- darker and punchier than the other rare cheeses."""
    ns = [hz(58), hz(65), hz(70), hz(77)]
    parts = [mix(note(f, 0.10, "saw", 8, 0.55), note(f * 2, 0.10, "square", 10, 0.3))
             for f in ns]
    tail = mix(note(hz(82), 0.45, "saw", 3, 0.6), note(hz(89), 0.45, "square", 3, 0.3))
    return norm(seq(*parts, tail))


def s_gas_ready():
    return norm(seq(note(hz(69), 0.06, "square", 12, 0.6),
                    note(hz(76), 0.09, "square", 10, 0.6)))


def s_gas_upgrade():
    return norm(seq(*[note(hz(64 + i * 3), 0.07, "tri", 8, 0.7) for i in range(5)]))


def s_chatter_a():
    parts = []
    for i in range(5):
        f = hz(88 + (i % 3) * 5)
        parts += [note(f, 0.035, "square", 20, 0.6, 0.2), silence(0.018)]
    return norm(seq(*parts))


def s_chatter_b():
    parts = []
    for i in range(4):
        f = hz(92 - (i % 2) * 7)
        parts += [note(f, 0.03, "square", 22, 0.6, 0.3), silence(0.022)]
    return norm(seq(*parts))


def s_acorn_bounce():
    return norm(mix(note(hz(80), 0.07, "tri", 20, 0.8),
                    lowpass(osc(0, 0.05, "noise"), 3000) * decay(0.05, 26) * 0.4))


def s_squirrel_defeat():
    """Comic vanish: a rising warble into a sparkle."""
    a = osc(sweep(300, 1100, 0.22, "exp"), 0.22, "square", 0.3) * decay(0.22, 4)
    wob = 1 + 0.6 * np.sin(2 * np.pi * 30 * t_axis(0.22))
    b = seq(*[note(hz(84 + i * 5), 0.05, "sine", 14, 0.5) for i in range(4)])
    return norm(seq(a * wob, b))


def s_steal_warning():
    return norm(seq(note(hz(60), 0.11, "square", 6, 0.8, 0.5), silence(0.05),
                    note(hz(60), 0.11, "square", 6, 0.8, 0.5)))


def s_danger():
    dur = 0.5
    f = 500 + 200 * np.sin(2 * np.pi * 7 * t_axis(dur))
    return norm(osc(f, dur, "square", 0.5) * env(dur, 0.01, 0.05, 0.6, 0.2) * 0.7)


def s_fake_cheese():
    """A raspberry -- that was not cheese."""
    dur = 0.3
    n = lowpass(osc(0, dur, "noise"), 380) * decay(dur, 4)
    b = osc(sweep(120, 70, dur, "exp"), dur, "saw") * decay(dur, 3.5)
    wob = 1 + 0.7 * np.sin(2 * np.pi * 34 * t_axis(dur))
    return norm(mix(n, b) * wob)


def s_distract_bell():
    return norm(mix(note(hz(96), 0.34, "sine", 5, 0.7),
                    note(hz(103), 0.34, "sine", 6, 0.35),
                    note(hz(108), 0.26, "sine", 8, 0.2)))


def s_dizzy():
    dur = 0.6
    f = 400 + 250 * np.sin(2 * np.pi * 5 * t_axis(dur))
    return norm(osc(f, dur, "tri") * decay(dur, 2.5) * 0.8)


def s_sing(i: int):
    """Champ's electronic singing voice -- one vowel-ish tone per scale step."""
    scale = [62, 64, 66, 67, 69, 71, 73, 74]
    f = hz(scale[i % len(scale)])
    dur = 0.34
    vib = f * (1 + 0.02 * np.sin(2 * np.pi * 6 * t_axis(dur)))
    body = osc(vib, dur, "square", 0.45) * 0.5
    form = osc(vib * 2.01, dur, "sine") * 0.28 + osc(vib * 3.02, dur, "sine") * 0.14
    return norm(mix(body, form) * env(dur, 0.03, 0.08, 0.75, 0.16))


def s_menu_blip():
    return norm(note(hz(84), 0.05, "square", 16, 0.6, 0.25))


def s_coin():
    return norm(seq(note(hz(88), 0.05, "square", 14, 0.7),
                    note(hz(95), 0.16, "square", 7, 0.7)))


def s_stage_start():
    ns = [69, 73, 76, 81]
    parts = [mix(note(hz(n), 0.13, "square", 7, 0.65),
                 note(hz(n) / 2, 0.13, "tri", 7, 0.3)) for n in ns]
    return norm(seq(*parts, mix(note(hz(85), 0.3, "square", 4, 0.7),
                                note(hz(88), 0.3, "square", 4, 0.4))))


def s_stage_clear():
    ns = [72, 76, 79, 84, 79, 84, 88]
    parts = [mix(note(hz(n), 0.12, "square", 8, 0.6),
                 note(hz(n) * 1.5, 0.12, "sine", 9, 0.25)) for n in ns]
    return norm(seq(*parts, note(hz(91), 0.45, "square", 3, 0.75)))


def s_life_lost():
    ns = [72, 68, 64, 59, 55]
    return norm(seq(*[note(hz(n), 0.14, "tri", 6, 0.7) for n in ns],
                    note(hz(48), 0.5, "saw", 3, 0.6)))


def s_game_over():
    ns = [64, 62, 60, 57, 53, 48]
    return norm(seq(*[mix(note(hz(n), 0.22, "square", 4, 0.6, 0.5),
                          note(hz(n) / 2, 0.22, "tri", 4, 0.35)) for n in ns],
                    note(hz(41), 0.8, "saw", 2, 0.7)))


def s_extra_life():
    return norm(seq(*[note(hz(72 + i * 4), 0.07, "square", 10, 0.7) for i in range(6)],
                    note(hz(96), 0.35, "square", 4, 0.8)))


def s_highscore():
    ns = [76, 79, 83, 86, 83, 86, 90, 95]
    parts = [mix(note(hz(n), 0.15, "square", 6, 0.6),
                 note(hz(n - 12), 0.15, "tri", 6, 0.3)) for n in ns]
    return norm(seq(*parts, note(hz(98), 0.6, "square", 3, 0.8)))


def s_moon_fanfare():
    ns = [72, 76, 79, 84, 88, 91, 96]
    parts = [mix(note(hz(n), 0.13, "square", 6, 0.6),
                 note(hz(n) * 1.5, 0.13, "sine", 7, 0.3),
                 note(hz(n) / 2, 0.13, "tri", 6, 0.35)) for n in ns]
    tail = mix(note(hz(96), 0.9, "square", 2, 0.7),
               note(hz(103), 0.9, "sine", 2, 0.4),
               note(hz(84), 0.9, "tri", 2, 0.4))
    return norm(seq(*parts, tail))


def s_switch():
    return norm(mix(note(hz(72), 0.06, "square", 22, 0.7, 0.2),
                    lowpass(osc(0, 0.05, "noise"), 2600) * decay(0.05, 30) * 0.5))


def s_door():
    dur = 0.6
    n = lowpass(osc(0, dur, "noise"), 320) * env(dur, 0.05, 0.1, 0.6, 0.3)
    g = osc(sweep(70, 130, dur), dur, "saw") * env(dur, 0.05, 0.1, 0.5, 0.3)
    return norm(mix(n * 0.7, g * 0.5))


def s_vault_open():
    return norm(seq(s_switch() * 0.7, silence(0.08), s_door(),
                    note(hz(84), 0.4, "square", 3, 0.7)))


def s_splash():
    dur = 0.35
    n = hipass(osc(0, dur, "noise"), 600) * decay(dur, 6)
    return norm(mix(n, osc(sweep(600, 180, dur, "exp"), dur, "sine") * decay(dur, 7) * 0.5))


def s_conveyor():
    """Short loopable hum."""
    dur = 0.5
    base = osc(64, dur, "saw") * 0.3 + osc(96, dur, "square", 0.3) * 0.15
    n = lowpass(osc(0, dur, "noise"), 400) * 0.25
    w = np.ones(int(SR * dur))
    fade = int(SR * 0.02)
    w[:fade] = np.linspace(0, 1, fade)
    w[-fade:] = np.linspace(1, 0, fade)
    return norm(mix(base, n) * w, 0.5)


def s_boss_laugh():
    parts = []
    for i in range(5):
        f = hz(52 - (i % 2) * 3)
        parts += [osc(sweep(f * 1.2, f, 0.11, "exp"), 0.11, "saw") * decay(0.11, 7) * 0.8,
                  silence(0.04)]
    return norm(seq(*parts))


def s_boss_confused():
    dur = 0.7
    f = 300 * (1 + 0.5 * np.sin(2 * np.pi * 4 * t_axis(dur)))
    return norm(osc(f, dur, "square", 0.35) * decay(dur, 2.5) * 0.8)


def s_dig():
    dur = 0.18
    return norm(lowpass(osc(0, dur, "noise"), 900) * decay(dur, 9) * 0.9)


def s_slide():
    dur = 0.4
    return norm(hipass(osc(0, dur, "noise"), 1500) * env(dur, 0.02, 0.1, 0.5, 0.2) * 0.7)


def s_celebrate():
    return norm(seq(*[note(hz(76 + i * 3), 0.06, "square", 11, 0.7) for i in range(5)],
                    note(hz(93), 0.3, "square", 4, 0.75)))


def s_pause():
    return norm(seq(note(hz(80), 0.07, "square", 12, 0.6),
                    note(hz(74), 0.12, "square", 9, 0.6)))


# name -> generator
SOUNDS: Dict[str, Callable[[], np.ndarray]] = {
    "step_a": s_step_a, "step_b": s_step_b, "climb": s_climb,
    "bark": s_bark, "sniff": s_sniff, "jump": s_jump, "land": s_land,
    "dig": s_dig, "slide": s_slide, "splash": s_splash,
    "gas": s_gas, "gas_ready": s_gas_ready, "gas_upgrade": s_gas_upgrade,
    "jet": s_jet, "jet_empty": s_jet_empty, "cheddar": s_cheddar,
    "chatter_a": s_chatter_a, "chatter_b": s_chatter_b,
    "acorn_bounce": s_acorn_bounce, "squirrel_defeat": s_squirrel_defeat,
    "steal_warning": s_steal_warning, "danger": s_danger,
    "fake_cheese": s_fake_cheese, "distract_bell": s_distract_bell,
    "dizzy": s_dizzy, "cheese_rare": s_cheese_rare,
    "menu_blip": s_menu_blip, "coin": s_coin, "pause": s_pause,
    "stage_start": s_stage_start, "stage_clear": s_stage_clear,
    "life_lost": s_life_lost, "game_over": s_game_over,
    "extra_life": s_extra_life, "highscore": s_highscore,
    "moon_fanfare": s_moon_fanfare, "celebrate": s_celebrate,
    "switch": s_switch, "door": s_door, "vault_open": s_vault_open,
    "conveyor": s_conveyor,
    "boss_laugh": s_boss_laugh, "boss_confused": s_boss_confused,
}

# indexed families
for _i in range(6):
    SOUNDS[f"cheese_{_i}"] = (lambda i: (lambda: s_cheese(i)))(_i)
for _i in range(8):
    SOUNDS[f"sing_{_i}"] = (lambda i: (lambda: s_sing(i)))(_i)


# ---------------------------------------------------------------------------
# WAV output
# ---------------------------------------------------------------------------

def write_wav(path: str, data: np.ndarray, sr: int = SR) -> int:
    """16-bit mono PCM. Written by hand so there is no scipy dependency."""
    pcm = np.clip(data, -1.0, 1.0)
    pcm = (pcm * 32767).astype("<i2").tobytes()
    with open(path, "wb") as f:
        f.write(b"RIFF")
        f.write(struct.pack("<I", 36 + len(pcm)))
        f.write(b"WAVEfmt ")
        f.write(struct.pack("<IHHIIHH", 16, 1, 1, sr, sr * 2, 2, 16))
        f.write(b"data")
        f.write(struct.pack("<I", len(pcm)))
        f.write(pcm)
    return len(pcm) + 44


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    np.random.seed(1234)
    manifest: Dict[str, Dict] = {}
    total = 0
    for name, fn in sorted(SOUNDS.items()):
        data = norm(fn(), 0.9)
        # trim trailing silence so nothing carries dead air
        nz = np.nonzero(np.abs(data) > 1e-4)[0]
        if len(nz):
            data = data[: nz[-1] + int(SR * 0.01)]
        size = write_wav(os.path.join(OUT_DIR, f"{name}.wav"), data)
        manifest[name] = {"file": f"audio/{name}.wav",
                          "seconds": round(len(data) / SR, 3)}
        total += size
    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=1, sort_keys=True)

    # Drop WAVs that no longer belong to any sound. Renaming a sound leaves the
    # old file behind otherwise, and it is invisible: the game ignores it, but
    # the file:// bundle and the packaged app both still carry it.
    stale = [f for f in os.listdir(OUT_DIR)
             if f.endswith(".wav") and f[:-4] not in SOUNDS]
    for f in stale:
        os.remove(os.path.join(OUT_DIR, f))

    print(f"wrote {len(SOUNDS)} sounds, {total / 1024:.0f} KB total"
          + (f", removed {len(stale)} stale: {', '.join(stale)}" if stale else ""))


if __name__ == "__main__":
    main()
