#!/usr/bin/env python3
"""
One-Command Universal Turkish Voice Prep Pipeline for Qudo.
Accepts ANY clean audio (.wav / .mp3 / .m4a — AI Studio TTS, human mic, ElevenLabs, edge-tts)
plus script.txt or script.json, and emits:
  - narration.wav (silence-trimmed & optionally tempo-tuned 48kHz mono)
  - narration_master.wav (warm broadcast vocal EQ/compressor/-15 LUFS chain)
  - narration.m4a (192k AAC)
  - words.json, captions.json, timings.json, env.json (via GPU Whisper alignment)
"""
import argparse
import json
import pathlib
import re
import shutil
import subprocess
import sys


SCRIPTS_DIR = pathlib.Path(__file__).resolve().parent
ALIGN_PY = SCRIPTS_DIR / "align-voice-tr.py"
TRIM_PY = SCRIPTS_DIR / "trim-voice-tr.py"

MASTER_FILTER = (
    "highpass=f=80,"
    "equalizer=f=170:width_type=o:width=1.0:g=1.8,"
    "equalizer=f=3400:width_type=o:width=1.1:g=2.2,"
    "equalizer=f=7200:width_type=o:width=1.0:g=-1.5,"
    "acompressor=threshold=-18dB:ratio=2.8:attack=6:release=70:makeup=2.5dB,"
    "loudnorm=I=-15:TP=-1.5:LRA=7"
)


def run_step(cmd: list[str], capture: bool = False) -> str:
    res = subprocess.run(cmd, check=True, text=True, capture_output=capture)
    return res.stdout if capture else ""


def measure_volume(wav_path: pathlib.Path) -> dict:
    res = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(wav_path), "-af", "volumedetect", "-f", "null", "NUL" if sys.platform == "win32" else "/dev/null"],
        text=True,
        capture_output=True,
        check=True,
    )
    txt = (res.stdout or "") + "\n" + (res.stderr or "")
    mean_m = re.search(r"mean_volume:\s*([-+]?\d+(?:\.\d+)?)\s*dB", txt)
    max_m = re.search(r"max_volume:\s*([-+]?\d+(?:\.\d+)?)\s*dB", txt)
    return {
        "meanVolumeDb": float(mean_m.group(1)) if mean_m else None,
        "maxVolumeDb": float(max_m.group(1)) if max_m else None,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("raw_audio")
    ap.add_argument("script_path")
    ap.add_argument("out_dir")
    ap.add_argument("--tempo", type=float, default=1.0)
    ap.add_argument("--auto-tempo", action="store_true")
    ap.add_argument("--target-wps", type=float, default=2.65)
    ap.add_argument("--model", default="large-v3-turbo")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--no-trim", action="store_true")
    args = ap.parse_args()

    raw_audio = pathlib.Path(args.raw_audio).resolve()
    script_path = pathlib.Path(args.script_path).resolve()
    out_dir = pathlib.Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    py = sys.executable
    narration_wav = out_dir / "narration.wav"
    master_wav = out_dir / "narration_master.wav"
    narration_m4a = out_dir / "narration.m4a"
    raw_align_dir = out_dir / "_raw_align"

    trim_stats = None
    if args.no_trim:
        run_step([
            "ffmpeg", "-v", "error", "-y", "-i", str(raw_audio),
            "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(narration_wav),
        ])
    else:
        run_step([
            py, str(ALIGN_PY), str(raw_audio), str(script_path), str(raw_align_dir),
            "--model", args.model, "--fps", str(args.fps),
        ])
        trim_cmd = [
            py, str(TRIM_PY), str(raw_audio), str(raw_align_dir / "words.json"), str(narration_wav),
            "--tempo", str(args.tempo), "--target-wps", str(args.target_wps),
        ]
        if args.auto_tempo:
            trim_cmd.append("--auto-tempo")
        trim_out = run_step(trim_cmd, capture=True)
        trim_stats = json.loads(trim_out)

    align_out = run_step([
        py, str(ALIGN_PY), str(narration_wav), str(script_path), str(out_dir),
        "--model", args.model, "--fps", str(args.fps),
    ], capture=True)
    align_stats = json.loads(align_out)

    run_step([
        "ffmpeg", "-v", "error", "-y", "-i", str(narration_wav),
        "-af", MASTER_FILTER, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", str(master_wav),
    ])
    run_step([
        "ffmpeg", "-v", "error", "-y", "-i", str(master_wav),
        "-c:a", "aac", "-b:a", "192k", str(narration_m4a),
    ])

    if raw_align_dir.exists():
        shutil.rmtree(raw_align_dir, ignore_errors=True)

    vol = measure_volume(master_wav)
    report = {
        "outDir": str(out_dir),
        "narrationWav": str(narration_wav),
        "narrationMasterWav": str(master_wav),
        "narrationM4a": str(narration_m4a),
        "duration": align_stats["duration"],
        "wordsPerSec": align_stats["wordsPerSec"],
        "heardExact": align_stats["heardExact"],
        "model": align_stats["model"],
        "envFrames": align_stats["envFrames"],
        "trim": trim_stats,
        "masterVolume": vol,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
