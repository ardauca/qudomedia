#!/usr/bin/env python3
"""
Punctuation-Aware Turkish Silence Trimmer & Tempo Adjuster.
Adapted from kodlaciz/yumurta-stili (`tools/bosluk_kes.py`) for Qudo.

Shortens overly long silences based on trailing punctuation (preserving 40-80ms consonant
closures), joins segments with 8ms linear crossfades, and optionally tunes speech tempo
to land in the crisp Turkish Shorts band (2.4 - 2.9 words/sec).
"""
import argparse
import json
import pathlib
import subprocess
import sys

import numpy as np

SR = 24000
TARGETS = {"lead": 0.03, "end": 0.22, "comma": 0.14, "mid": 0.09, "tail": 0.30}


def load_words(words_json_path: pathlib.Path) -> list[dict]:
    data = json.loads(words_json_path.read_text(encoding="utf-8"))
    if isinstance(data, list):
        return data
    if isinstance(data, dict) and isinstance(data.get("words"), list):
        return data["words"]
    raise ValueError(f"Unsupported words.json format: {words_json_path}")


def classify_pause(t_sec: float, words: list[dict]) -> str:
    preceding = [w for w in words if float(w.get("start", 0.0)) < t_sec]
    if not preceding:
        return "lead"
    tok = str(preceding[-1].get("word", "")).rstrip("\"'”’)")
    last_ch = tok[-1:] if tok else ""
    if last_ch in ".:?!":
        return "end"
    if last_ch in ",;":
        return "comma"
    return "mid"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("in_audio")
    ap.add_argument("words_json")
    ap.add_argument("out_wav")
    ap.add_argument("--tempo", type=float, default=1.0)
    ap.add_argument("--auto-tempo", action="store_true")
    ap.add_argument("--target-wps", type=float, default=2.65)
    args = ap.parse_args()

    in_audio = pathlib.Path(args.in_audio).resolve()
    words_json = pathlib.Path(args.words_json).resolve()
    out_wav = pathlib.Path(args.out_wav).resolve()
    out_wav.parent.mkdir(parents=True, exist_ok=True)

    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(in_audio), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        capture_output=True,
        check=True,
    ).stdout
    y = np.frombuffer(raw, np.float32).copy()
    words = load_words(words_json)
    in_dur = len(y) / SR

    hop = SR // 100  # 10ms frames
    usable = (len(y) // hop) * hop
    frames = y[:usable].reshape(-1, hop)
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    db = 20.0 * np.log10(rms)
    thresh = float(np.percentile(db, 95) - 40.0)
    quiet = db < thresh

    runs = []
    i = 0
    while i < len(quiet):
        if quiet[i]:
            j = i
            while j < len(quiet) and quiet[j]:
                j += 1
            runs.append((i * hop, j * hop))
            i = j
        else:
            i += 1

    keep = []
    cur = 0
    pauses_trimmed = []
    for a, b in runs:
        dur = (b - a) / SR
        is_lead = (a == 0)
        is_tail = (b >= usable - hop)
        kind = "lead" if is_lead else "tail" if is_tail else classify_pause((a + b) / 2.0 / SR, words)
        tgt = TARGETS[kind]

        # Guard intra-word voiceless stop closures (< 80ms) from ever being clipped
        min_required = (tgt + 0.02) if (is_lead or is_tail) else max(tgt + 0.04, 0.08)
        if dur <= min_required:
            continue

        if is_lead:
            cut_a, cut_b = a, b - int(round(tgt * SR))
        elif is_tail:
            cut_a, cut_b = a + int(round(tgt * SR)), len(y)
        else:
            half = int(round(tgt * SR * 0.5))
            cut_a, cut_b = a + half, b - half

        if cut_a > cur:
            keep.append((cur, cut_a))
        cur = max(cut_b, cur)
        pauses_trimmed.append({
            "atSec": round(a / SR, 2),
            "kind": kind,
            "fromSec": round(dur, 3),
            "toSec": round(tgt, 3),
        })

    if cur < len(y):
        keep.append((cur, len(y)))
    if not keep:
        keep = [(0, len(y))]

    xf = int(round(0.008 * SR))  # 8ms linear crossfade
    out = y[keep[0][0] : keep[0][1]].copy()
    for a, b in keep[1:]:
        seg = y[a:b].copy()
        if len(out) > xf and len(seg) > xf:
            ramp = np.linspace(0.0, 1.0, xf, dtype=np.float32)
            out[-xf:] = out[-xf:] * (1.0 - ramp) + seg[:xf] * ramp
            seg = seg[xf:]
        out = np.concatenate([out, seg])

    trimmed_dur = len(out) / SR
    tempo = float(args.tempo)
    if args.auto_tempo and abs(tempo - 1.0) < 1e-4 and len(words) > 0:
        active_span = max(0.25, trimmed_dur - TARGETS["lead"] - TARGETS["tail"])
        post_trim_wps = len(words) / active_span
        tempo = max(1.0, min(1.32, float(args.target_wps) / post_trim_wps))
    tempo = round(tempo, 4)

    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-"]
    if abs(tempo - 1.0) > 0.005:
        cmd.extend(["-af", f"atempo={tempo}"])
    cmd.extend(["-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(out_wav)])
    subprocess.run(cmd, input=out.astype(np.float32).tobytes(), check=True)

    out_dur = trimmed_dur / tempo
    out_wps = round(len(words) / max(0.25, out_dur - (TARGETS["lead"] + TARGETS["tail"]) / tempo), 2) if words else 0.0

    print(json.dumps({
        "inDur": round(in_dur, 3),
        "trimmedDur": round(trimmed_dur, 3),
        "outDur": round(out_dur, 3),
        "tempo": tempo,
        "outWps": out_wps,
        "pausesTrimmed": len(pauses_trimmed),
    }, indent=2))


if __name__ == "__main__":
    main()
