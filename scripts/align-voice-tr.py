#!/usr/bin/env python3
"""
GPU Turkish Word Aligner & p95-Normalized Lip-Sync Envelope Generator.
Adapted from kodlaciz/yumurta-stili (`kelime_saat.py` + `zarf.py`) for Qudo (.venv-tts).

Supports BOTH plain .txt scripts and Qudo script.json files, aligns Whisper timestamps
back onto the EXACT script spelling (preventing Whisper typos in captions), computes
frame-accurate p95-normalized mouth envelopes, and reports heardExact / wordsPerSec.
"""
import argparse
import difflib
import json
import pathlib
import re
import subprocess
import sys

import numpy as np
import torch
from faster_whisper import WhisperModel


def norm_tr(word: str) -> str:
    w = str(word or "").replace("İ", "i").replace("I", "ı").lower()
    return re.sub(r"[^\wçğıöşüâîû']", "", w)


def load_script(script_path: pathlib.Path):
    raw_text = script_path.read_text(encoding="utf-8")
    tokens = []
    line_specs = []
    if script_path.suffix.lower() == ".json":
        data = json.loads(raw_text)
        lines = data.get("lines", [])
        for idx, line in enumerate(lines):
            txt = str(line.get("text", "")).strip()
            if not txt:
                continue
            shot_id = int(line.get("shot", idx + 1))
            line_words = txt.split()
            start_idx = len(tokens)
            tokens.extend(line_words)
            line_specs.append({
                "shot": shot_id,
                "text": str(line.get("caption") or txt).strip(),
                "wordStart": start_idx,
                "wordEnd": len(tokens) - 1,
            })
    else:
        chunks = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", raw_text) if s.strip()]
        for idx, chunk in enumerate(chunks):
            c_words = chunk.split()
            start_idx = len(tokens)
            tokens.extend(c_words)
            line_specs.append({
                "shot": idx + 1,
                "text": chunk,
                "wordStart": start_idx,
                "wordEnd": len(tokens) - 1,
            })
    if not tokens:
        raise ValueError(f"Script produced zero tokens: {script_path}")
    return tokens, line_specs


def ffprobe_duration(audio_path: pathlib.Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(audio_path),
        ],
        text=True,
    ).strip()
    return float(out)


def load_whisper(model_name: str, device: str, compute_type: str):
    candidates = [model_name] if model_name == "small" else [model_name, "small"]
    last_err = None
    for cand in candidates:
        try:
            model = WhisperModel(cand, device=device, compute_type=compute_type)
            return model, cand
        except Exception as err:
            last_err = err
    raise RuntimeError(f"Failed to load faster-whisper models {candidates}: {last_err}")


def compute_envelope(audio_path: pathlib.Path, duration: float, fps: int) -> list[float]:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(audio_path), "-ac", "1", "-ar", "24000", "-f", "f32le", "-"],
        capture_output=True,
        check=True,
    ).stdout
    samples = np.frombuffer(raw, np.float32)
    hop = max(1, 24000 // fps)
    n_frames = max(int(np.ceil(duration * fps)), len(samples) // hop)
    rms = np.zeros(n_frames, dtype=np.float32)
    for i in range(n_frames):
        seg = samples[i * hop : (i + 1) * hop]
        if len(seg):
            rms[i] = float(np.sqrt(np.mean(seg ** 2)))
    active = rms[rms > 1e-4]
    ref = float(np.percentile(active, 95)) if active.size else 1.0
    env = np.clip(rms / max(ref, 1e-6), 0.0, 1.0)
    env = np.convolve(env, np.array([0.25, 0.5, 0.25], dtype=np.float32), mode="same")
    return [round(float(v), 3) for v in env]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("voice_path")
    ap.add_argument("script_path")
    ap.add_argument("out_dir")
    ap.add_argument("--model", default="large-v3-turbo")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--lang", default="tr")
    args = ap.parse_args()

    voice_path = pathlib.Path(args.voice_path).resolve()
    script_path = pathlib.Path(args.script_path).resolve()
    out_dir = pathlib.Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    script_words, line_specs = load_script(script_path)
    duration = round(ffprobe_duration(voice_path), 3)

    use_cuda = torch.cuda.is_available()
    device = "cuda" if use_cuda else "cpu"
    compute_type = "int8_float16" if use_cuda else "int8"

    model, used_model = load_whisper(args.model, device, compute_type)
    segments, _ = model.transcribe(
        str(voice_path),
        language=args.lang,
        word_timestamps=True,
        vad_filter=False,
    )

    heard = []
    for seg in segments:
        for w in (seg.words or []):
            tok = (w.word or "").strip()
            if tok:
                heard.append({"w": tok, "s": float(w.start), "e": float(w.end)})

    A = [norm_tr(w) for w in script_words]
    B = [norm_tr(h["w"]) for h in heard]
    sm = difflib.SequenceMatcher(a=A, b=B, autojunk=False)
    times = [None] * len(script_words)
    mismatches = []

    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                times[i1 + k] = (heard[j1 + k]["s"], heard[j1 + k]["e"])
        else:
            if tag != "delete" and j2 > j1:
                s = heard[j1]["s"]
                e = max(s + 0.08, heard[j2 - 1]["e"])
                n = i2 - i1
                if n > 0:
                    for k in range(n):
                        times[i1 + k] = (s + (e - s) * k / n, s + (e - s) * (k + 1) / n)
            mismatches.append([" ".join(A[i1:i2]), " ".join(B[j1:j2])])

    # Interpolate any remaining gaps (words Whisper skipped)
    for i, val in enumerate(times):
        if val is None:
            prev_t = next((times[j][1] for j in range(i - 1, -1, -1) if times[j] is not None), 0.0)
            nxt_t = next((times[j][0] for j in range(i + 1, len(times)) if times[j] is not None), min(duration, prev_t + 0.25))
            times[i] = (prev_t, max(prev_t + 0.06, nxt_t))

    heard_exact = sum(i2 - i1 for tag, i1, i2, _, _ in sm.get_opcodes() if tag == "equal")

    words_out = []
    for idx, (orig_w, (st, en)) in enumerate(zip(script_words, times)):
        s_clamped = round(max(0.0, min(duration, float(st))), 3)
        e_clamped = round(max(min(duration, s_clamped + 0.05), min(duration, float(en))), 3)
        words_out.append({
            "index": idx,
            "word": orig_w,
            "clean": norm_tr(orig_w).replace("'", ""),
            "start": s_clamped,
            "end": e_clamped,
        })

    captions_out = []
    shot_map = {}
    for ls in line_specs:
        ws = words_out[ls["wordStart"]]["start"]
        we = words_out[ls["wordEnd"]]["end"]
        captions_out.append({"start": ws, "end": we, "text": ls["text"], "shot": ls["shot"]})
        sid = ls["shot"]
        if sid not in shot_map:
            shot_map[sid] = {"shot": sid, "start": ws, "end": we}
        else:
            shot_map[sid]["end"] = we

    ordered_shots = sorted(shot_map.values(), key=lambda x: x["shot"])
    shots_out = []
    for idx, sh in enumerate(ordered_shots):
        s_t = 0.0 if idx == 0 else round((ordered_shots[idx - 1]["end"] + sh["start"]) / 2.0, 3)
        e_t = duration if idx == len(ordered_shots) - 1 else round((sh["end"] + ordered_shots[idx + 1]["start"]) / 2.0, 3)
        shots_out.append({"shot": sh["shot"], "start": s_t, "end": e_t})

    env_out = compute_envelope(voice_path, duration, args.fps)
    gaps_over_035 = [
        [words_out[i]["word"], round(words_out[i + 1]["start"] - words_out[i]["end"], 2)]
        for i in range(len(words_out) - 1)
        if words_out[i + 1]["start"] - words_out[i]["end"] > 0.35
    ]

    speech_span = max(0.2, (words_out[-1]["end"] - words_out[0]["start"]) if words_out else duration)
    wps = round(len(words_out) / speech_span, 2)

    (out_dir / "words.json").write_text(json.dumps(words_out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (out_dir / "captions.json").write_text(
        json.dumps([{"start": c["start"], "end": c["end"], "text": c["text"]} for c in captions_out], ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (out_dir / "env.json").write_text(json.dumps(env_out) + "\n", encoding="utf-8")

    timings_out = {
        "source": str(voice_path),
        "model": used_model,
        "duration": duration,
        "fps": args.fps,
        "wordsPerSec": wps,
        "heardExact": heard_exact,
        "totalWords": len(words_out),
        "words": words_out,
        "captions": captions_out,
        "shots": shots_out,
    }
    (out_dir / "timings.json").write_text(json.dumps(timings_out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "model": used_model,
        "device": device,
        "duration": duration,
        "wordsPerSec": wps,
        "heardExact": f"{heard_exact}/{len(words_out)}",
        "envFrames": len(env_out),
        "gapsOver035": gaps_over_035,
        "mismatches": mismatches[:12],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
