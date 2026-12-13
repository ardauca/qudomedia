#!/usr/bin/env python3
"""
Synthesizes reusable Kurzgesagt/Vox-grade 48kHz 16-bit stereo Foley SFX assets
into assets/sfx/ for clean $0 local video sound design without retro 8-bit beeps.
"""
import json
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 48000
OUT_DIR = Path("assets/sfx")
OUT_DIR.mkdir(parents=True, exist_ok=True)
RNG = np.random.default_rng(2026)


def pink_noise(n: int) -> np.ndarray:
    """Voss-McCartney / FFT 1/f pink noise."""
    white = RNG.standard_normal(n)
    fft = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    scale = np.where(freqs > 15.0, 1.0 / np.sqrt(freqs), 0.0)
    out = np.fft.irfft(fft * scale, n=n)
    m = np.max(np.abs(out)) or 1.0
    return out / m


def bandpass(x: np.ndarray, lo: float, hi: float, order: int = 3) -> np.ndarray:
    nyq = SR * 0.5
    lo_n = max(1e-4, min(0.95, lo / nyq))
    hi_n = max(lo_n + 1e-4, min(0.98, hi / nyq))
    sos = signal.butter(order, [lo_n, hi_n], btype="bandpass", output="sos")
    return signal.sosfiltfilt(sos, x)


def lowpass(x: np.ndarray, cutoff: float, order: int = 3) -> np.ndarray:
    sos = signal.butter(order, min(0.98, cutoff / (SR * 0.5)), btype="lowpass", output="sos")
    return signal.sosfiltfilt(sos, x)


def finish_stereo(left: np.ndarray, right: np.ndarray, peak_db: float = -3.0) -> np.ndarray:
    stereo = np.stack([left, right], axis=1).astype(np.float64)
    # 5ms de-click fade in/out
    fade = min(int(0.005 * SR), stereo.shape[0] // 4)
    if fade > 1:
        ramp = np.linspace(0.0, 1.0, fade)[:, None]
        stereo[:fade] *= ramp
        stereo[-fade:] *= ramp[::-1]
    peak = np.max(np.abs(stereo)) or 1.0
    target = 10.0 ** (peak_db / 20.0)
    stereo = np.clip(stereo * (target / peak), -0.999, 0.999)
    return (stereo * 32767.0).astype(np.int16)


def save_wav(name: str, pcm: np.ndarray) -> dict:
    path = OUT_DIR / f"{name}.wav"
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    return {"name": name, "path": str(path).replace("\\", "/"), "durSec": round(pcm.shape[0] / SR, 3)}


def time_arr(dur: float) -> np.ndarray:
    return np.linspace(0.0, dur, int(round(dur * SR)), endpoint=False)


def gen_sub_whoosh() -> np.ndarray:
    dur = 0.55
    t = time_arr(dur)
    # Two-band swept airy pink noise + warm 95 -> 42 Hz sub swell
    nL = pink_noise(len(t))
    nR = pink_noise(len(t))
    env = np.sin(np.pi * (t / dur)) ** 1.6
    # Time-varying warm sweep simulated via crossfade of low/mid/high filtered bands
    b_lo = bandpass(nL, 120, 420)
    b_mid = bandpass(0.7 * nL + 0.3 * nR, 380, 1150)
    b_hi = bandpass(nR, 900, 2400)
    w_mid = np.exp(-((t - 0.25) / 0.14) ** 2)
    w_hi = np.exp(-((t - 0.31) / 0.10) ** 2)
    airL = (b_lo * 0.75 + b_mid * w_mid * 0.65 + b_hi * w_hi * 0.35) * env
    airR = (bandpass(nR, 120, 420) * 0.75 + b_mid * w_mid * 0.60 + b_hi * w_hi * 0.40) * env

    freq = 95.0 - 53.0 * (t / dur) ** 0.8
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * env * 0.55
    return finish_stereo(airL + sub, airR + sub)


def gen_soft_pop() -> np.ndarray:
    dur = 0.14
    t = time_arr(dur)
    freq = 240.0 + 280.0 * (1.0 - np.exp(-t * 48.0))
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * 36.0)
    wood_click = lowpass(pink_noise(len(t)), 2400.0) * np.exp(-t * 85.0) * 0.28
    sigL = body + wood_click * 0.9
    sigR = body + wood_click * 1.1
    return finish_stereo(sigL, sigR)


def gen_bio_shimmer() -> np.ndarray:
    dur = 0.75
    t = time_arr(dur)
    env = (1.0 - np.exp(-t * 18.0)) * np.exp(-t * 3.8)
    freqs = [528.0, 792.0, 1056.0, 1584.0]
    amps = [0.45, 0.32, 0.20, 0.11]
    left = np.zeros_like(t)
    right = np.zeros_like(t)
    for idx, (f, a) in enumerate(zip(freqs, amps)):
        vib = 1.0 + 0.0025 * np.sin(2.0 * np.pi * (3.2 + idx * 0.5) * t)
        pL = np.sin(2.0 * np.pi * f * vib * t)
        pR = np.sin(2.0 * np.pi * (f * 1.003) * vib * t + 0.4 * idx)
        left += a * pL
        right += a * pR
    air = bandpass(pink_noise(len(t)), 1400, 3800) * np.exp(-t * 4.5) * 0.09
    return finish_stereo(left * env + air, right * env - air * 0.6)


def gen_data_pulse() -> np.ndarray:
    dur = 0.32
    t = time_arr(dur)
    left = np.zeros_like(t)
    right = np.zeros_like(t)
    notes = [(0.00, 660.0, 0.75, 0.25), (0.11, 880.0, 0.25, 0.75)]
    for t0, f, pL, pR in notes:
        dt = np.maximum(0.0, t - t0)
        mask = (t >= t0).astype(float)
        env = mask * (1.0 - np.exp(-dt * 120.0)) * np.exp(-dt * 22.0)
        tone = 0.78 * np.sin(2.0 * np.pi * f * dt) + 0.22 * np.sin(2.0 * np.pi * f * 2.0 * dt) * np.exp(-dt * 40.0)
        left += tone * env * pL
        right += tone * env * pR
    return finish_stereo(left, right)


def gen_thump_impact() -> np.ndarray:
    dur = 0.24
    t = time_arr(dur)
    freq = 42.0 + 88.0 * np.exp(-t * 28.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 14.0)
    punch = lowpass(pink_noise(len(t)), 900.0) * np.exp(-t * 48.0) * 0.38
    return finish_stereo(sub + punch, sub + punch * 0.95)


def gen_sugar_chime() -> np.ndarray:
    dur = 0.35
    t = time_arr(dur)
    env = (1.0 - np.exp(-t * 140.0)) * np.exp(-t * 11.5)
    kalimba = (
        0.65 * np.sin(2.0 * np.pi * 587.33 * t)
        + 0.28 * np.sin(2.0 * np.pi * 880.0 * t) * np.exp(-t * 16.0)
        + 0.14 * np.sin(2.0 * np.pi * 1174.66 * t) * np.exp(-t * 32.0)
    )
    attack = lowpass(pink_noise(len(t)), 2800.0) * np.exp(-t * 95.0) * 0.15
    return finish_stereo(kalimba * env + attack, kalimba * env * 0.96 - attack * 0.5)


def gen_mineral_drop() -> np.ndarray:
    dur = 0.30
    t = time_arr(dur)
    env = (1.0 - np.exp(-t * 160.0)) * np.exp(-t * 13.0)
    cryst = (
        0.62 * np.sin(2.0 * np.pi * 1046.5 * t)
        + 0.32 * np.sin(2.0 * np.pi * 1567.98 * t) * np.exp(-t * 18.0)
        + 0.12 * np.sin(2.0 * np.pi * 2093.0 * t) * np.exp(-t * 28.0)
    )
    return finish_stereo(cryst * env, np.roll(cryst * env, 12))


def gen_warm_bloom() -> np.ndarray:
    dur = 0.85
    t = time_arr(dur)
    left = np.zeros_like(t)
    right = np.zeros_like(t)
    chord = [(0.00, 261.63, 0.55), (0.06, 392.00, 0.45), (0.12, 587.33, 0.38), (0.18, 659.25, 0.30)]
    for idx, (t0, f, gain) in enumerate(chord):
        dt = np.maximum(0.0, t - t0)
        mask = (t >= t0).astype(float)
        env = mask * (1.0 - np.exp(-dt * 12.0)) * np.exp(-dt * 3.4)
        toneL = np.sin(2.0 * np.pi * f * dt)
        toneR = np.sin(2.0 * np.pi * (f * 1.002) * dt + idx * 0.25)
        left += toneL * env * gain
        right += toneR * env * gain
    return finish_stereo(left, right)


def gen_alert_pulse() -> np.ndarray:
    dur = 0.45
    t = time_arr(dur)
    left = np.zeros_like(t)
    right = np.zeros_like(t)
    for t0 in (0.00, 0.17):
        dt = np.maximum(0.0, t - t0)
        mask = (t >= t0).astype(float)
        freq = 330.0 - 40.0 * np.minimum(1.0, dt / 0.14)
        phase = 2.0 * np.pi * np.cumsum(freq) / SR
        env = mask * (1.0 - np.exp(-dt * 80.0)) * np.exp(-dt * 16.0)
        ping = 0.78 * np.sin(phase) + 0.22 * np.sin(phase * 2.0) * np.exp(-dt * 28.0)
        left += ping * env
        right += np.roll(ping * env, 8)
    return finish_stereo(lowpass(left, 1800.0), lowpass(right, 1800.0))


def gen_shield_activate() -> np.ndarray:
    dur = 0.55
    t = time_arr(dur)
    env = (1.0 - np.exp(-t * 22.0)) * np.exp(-t * 4.5)
    freq = 220.0 + 440.0 * (1.0 - np.exp(-t * 7.5))
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    sweep = 0.55 * np.sin(phase) + 0.30 * np.sin(phase * 1.5)
    lock = 0.28 * np.sin(2.0 * np.pi * 660.0 * t) * (1.0 - np.exp(-np.maximum(0.0, t - 0.14) * 35.0)) * np.exp(-t * 5.0)
    air = bandpass(pink_noise(len(t)), 900, 3200) * np.exp(-t * 5.2) * 0.18
    return finish_stereo((sweep + lock) * env + air, (sweep + lock) * env - air * 0.7)


def gen_finale_swell() -> np.ndarray:
    dur = 1.10
    t = time_arr(dur)
    env = (1.0 - np.exp(-t * 5.0)) * np.exp(-np.maximum(0.0, t - 0.35) * 3.0)
    freqs = [146.83, 220.00, 369.99, 440.00]
    amps = [0.40, 0.35, 0.24, 0.20]
    left = np.zeros_like(t)
    right = np.zeros_like(t)
    for idx, (f, a) in enumerate(zip(freqs, amps)):
        left += a * np.sin(2.0 * np.pi * f * t)
        right += a * np.sin(2.0 * np.pi * (f * 1.002) * t + idx * 0.3)
    return finish_stereo(lowpass(left * env, 2400.0), lowpass(right * env, 2400.0))


def main():
    builders = [
        ("sub_whoosh", gen_sub_whoosh),
        ("soft_pop", gen_soft_pop),
        ("bio_shimmer", gen_bio_shimmer),
        ("data_pulse", gen_data_pulse),
        ("thump_impact", gen_thump_impact),
        ("sugar_chime", gen_sugar_chime),
        ("mineral_drop", gen_mineral_drop),
        ("warm_bloom", gen_warm_bloom),
        ("alert_pulse", gen_alert_pulse),
        ("shield_activate", gen_shield_activate),
        ("finale_swell", gen_finale_swell),
    ]
    manifest = [save_wav(name, fn()) for name, fn in builders]
    print(json.dumps({"outDir": str(OUT_DIR).replace("\\", "/"), "sfx": manifest}, indent=2))


if __name__ == "__main__":
    main()
