#!/usr/bin/env python3
"""
Local GPU expressive Turkish TTS via Chatterbox Multilingual V3 + faster-whisper word alignment.
Emits the exact same output contract as scripts/narrate-tr.mjs:
  narration.wav, narration.m4a, words.json, captions.json, timings.json

Usage:
  .venv-tts\\Scripts\\python.exe scripts/narrate-chatterbox.py <script.json> <output_dir>
      [--exaggeration 0.72] [--cfg 0.35] [--ref <ref.wav>] [--speed 1.0]
"""
import argparse
import json
import re
import subprocess
from pathlib import Path

import torch
import torchaudio as ta


def tr_clean(token: str) -> str:
    s = (token or "").replace("İ", "i").replace("I", "ı").lower()
    return re.sub(r"[^\w']+", "", s, flags=re.UNICODE)


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def build_silence(out_wav: Path, dur_sec: float) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=48000:cl=mono",
            "-t",
            f"{dur_sec:.4f}",
            "-c:a",
            "pcm_s16le",
            str(out_wav),
        ],
        check=True,
    )


def trim_and_resample(in_wav: Path, out_wav: Path, speed: float = 1.0) -> float:
    af_parts = [
        "silenceremove=start_periods=1:start_silence=0.04:start_threshold=-48dB",
        "areverse",
        "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-48dB",
        "areverse",
    ]
    if abs(speed - 1.0) > 0.01:
        af_parts.append(f"atempo={speed:.3f}")
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-i",
            str(in_wav),
            "-ar",
            "48000",
            "-ac",
            "1",
            "-af",
            ",".join(af_parts),
            "-c:a",
            "pcm_s16le",
            str(out_wav),
        ],
        check=True,
    )
    return ffprobe_duration(out_wav)


def align_line_words(tokens: list[str], line_start: float, line_dur: float, whisper_words: list[dict]) -> list[dict]:
    """
    Align scripted tokens cleanly onto faster-whisper word timestamps when counts/order match,
    with character-weighted monotonic interpolation fallback so Turkish spelling is 100% preserved.
    """
    n = len(tokens)
    if n == 0:
        return []

    # Collect whisper timestamps aligned monotonically with scripted tokens
    mapped: list[tuple[float, float] | None] = [None] * n
    if whisper_words:
        wi = 0
        for ti, tok in enumerate(tokens):
            tc = tr_clean(tok)
            if not tc:
                continue
            # Look ahead up to 3 whisper tokens for a close prefix/substring match
            found = None
            for k in range(wi, min(len(whisper_words), wi + 4)):
                wc = tr_clean(whisper_words[k]["word"])
                if not wc:
                    continue
                if wc == tc or (len(tc) >= 3 and (wc.startswith(tc[:3]) or tc.startswith(wc[:3]))):
                    found = k
                    break
            if found is not None:
                ws = max(0.0, float(whisper_words[found]["start"]))
                we = max(ws + 0.06, float(whisper_words[found]["end"]))
                mapped[ti] = (ws, we)
                wi = found + 1

    # Fill any gaps by monotonic interpolation between anchored bounds
    anchors = [(i, mapped[i]) for i in range(n) if mapped[i] is not None]
    out: list[dict] = []
    if not anchors:
        weights = [max(1, len(tr_clean(t)) or len(t)) for t in tokens]
        tot = sum(weights) or 1
        cur = line_start
        for tok, w in zip(tokens, weights):
            d = max(0.06, (line_dur * w) / tot)
            out.append({"word": tok, "clean": tr_clean(tok), "start": round(cur, 3), "end": round(min(line_start + line_dur, cur + d), 3)})
            cur += d
        return out

    # Ensure strictly monotonic fills for unmapped spans
    results = list(mapped)
    # Leading unmapped
    first_i, (first_s, _) = anchors[0]
    if first_i > 0:
        span_t = max(0.06 * first_i, first_s)
        weights = [max(1, len(tr_clean(tokens[j]))) for j in range(first_i)]
        tot = sum(weights) or 1
        cur = 0.0
        for j in range(first_i):
            d = span_t * weights[j] / tot
            results[j] = (cur, cur + max(0.05, d))
            cur += d
    # Interior unmapped spans
    for a_idx in range(len(anchors) - 1):
        i0, (_, e0) = anchors[a_idx]
        i1, (s1, _) = anchors[a_idx + 1]
        if i1 - i0 > 1:
            span_s = e0
            span_d = max(0.05 * (i1 - i0 - 1), s1 - e0)
            weights = [max(1, len(tr_clean(tokens[j]))) for j in range(i0 + 1, i1)]
            tot = sum(weights) or 1
            cur = span_s
            for j, w in zip(range(i0 + 1, i1), weights):
                d = span_d * w / tot
                results[j] = (cur, cur + max(0.05, d))
                cur += d
    # Trailing unmapped
    last_i, (_, last_e) = anchors[-1]
    if last_i < n - 1:
        span_d = max(0.06 * (n - 1 - last_i), line_dur - last_e)
        weights = [max(1, len(tr_clean(tokens[j]))) for j in range(last_i + 1, n)]
        tot = sum(weights) or 1
        cur = last_e
        for j, w in zip(range(last_i + 1, n), weights):
            d = span_d * w / tot
            results[j] = (cur, cur + max(0.05, d))
            cur += d

    for tok, span in zip(tokens, results):
        s, e = span  # type: ignore
        abs_s = round(line_start + max(0.0, s), 3)
        abs_e = round(line_start + min(line_dur, max(s + 0.06, e)), 3)
        out.append({"word": tok, "clean": tr_clean(tok), "start": abs_s, "end": abs_e})
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description="Expressive Turkish TTS via Chatterbox Multilingual V3 + faster-whisper.")
    parser.add_argument("script_json")
    parser.add_argument("out_dir")
    parser.add_argument("--exaggeration", type=float, default=None)
    parser.add_argument("--cfg", type=float, default=None)
    parser.add_argument("--ref", default=None)
    parser.add_argument("--speed", type=float, default=None)
    parser.add_argument("--t3", default="v3", choices=["v2", "v3"])
    args = parser.parse_args()

    spec = json.loads(Path(args.script_json).read_text(encoding="utf-8"))
    lines = spec.get("lines", [])
    if not lines:
        raise ValueError("script.json must contain a non-empty lines array")

    exaggeration = args.exaggeration if args.exaggeration is not None else float(spec.get("exaggeration", 0.72))
    cfg_weight = args.cfg if args.cfg is not None else float(spec.get("cfgWeight", 0.35))
    speed = args.speed if args.speed is not None else float(spec.get("speed", 1.0))
    ref_audio = args.ref or spec.get("refAudio")
    lead_sec = float(spec.get("leadSec", 0.15))
    tail_sec = float(spec.get("tailSec", 0.45))
    intra_gap = float(spec.get("intraGapSec", 0.12))
    shot_gap = float(spec.get("shotGapSec", 0.22))

    out_dir = Path(args.out_dir).resolve()
    lines_dir = out_dir / "tts_lines"
    lines_dir.mkdir(parents=True, exist_ok=True)

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"[chatterbox] device={device} t3={args.t3} exag={exaggeration} cfg={cfg_weight} speed={speed} ref={ref_audio}")

    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    import inspect
    sig = inspect.signature(ChatterboxMultilingualTTS.from_pretrained)
    if "t3_model" in sig.parameters:
        model = ChatterboxMultilingualTTS.from_pretrained(device=device, t3_model=args.t3)
    else:
        model = ChatterboxMultilingualTTS.from_pretrained(device=device)

    trimmed_files: list[Path] = []
    line_durations: list[float] = []
    for i, line in enumerate(lines):
        txt = str(line.get("text", "")).strip()
        raw_wav = lines_dir / f"line_{i:02d}_raw.wav"
        trim_wav = lines_dir / f"line_{i:02d}_trim.wav"
        kwargs = {
            "language_id": "tr",
            "exaggeration": exaggeration,
            "cfg_weight": cfg_weight,
        }
        if ref_audio:
            kwargs["audio_prompt_path"] = str(Path(ref_audio).resolve())
        wav = model.generate(txt, **kwargs)
        ta.save(str(raw_wav), wav.cpu(), model.sr)
        dur = trim_and_resample(raw_wav, trim_wav, speed=speed)
        trimmed_files.append(trim_wav)
        line_durations.append(dur)
        print(f"  line {i+1}/{len(lines)} ({dur:.2f}s): {txt}")

    # Free VRAM before loading faster-whisper
    del model
    if torch.cuda.is_available():
        torch.cuda.empty_cache()

    # Build lead/tail/gaps & concatenate
    lead_wav = lines_dir / "lead.wav"
    tail_wav = lines_dir / "tail.wav"
    gap_intra_wav = lines_dir / "gap_intra.wav"
    gap_shot_wav = lines_dir / "gap_shot.wav"
    build_silence(lead_wav, lead_sec)
    build_silence(tail_wav, tail_sec)
    build_silence(gap_intra_wav, intra_gap)
    build_silence(gap_shot_wav, shot_gap)

    concat_entries: list[Path] = [lead_wav]
    line_starts: list[float] = []
    cursor = lead_sec
    for i, (tf, ld) in enumerate(zip(trimmed_files, line_durations)):
        line_starts.append(cursor)
        concat_entries.append(tf)
        cursor += ld
        if i < len(trimmed_files) - 1:
            same_shot = lines[i].get("shot", i + 1) == lines[i + 1].get("shot", i + 2)
            g_dur = intra_gap if same_shot else shot_gap
            concat_entries.append(gap_intra_wav if same_shot else gap_shot_wav)
            cursor += g_dur
    concat_entries.append(tail_wav)

    concat_txt = lines_dir / "concat.txt"
    concat_txt.write_text(
        "\n".join(f"file '{str(p).replace(chr(92), '/')}'" for p in concat_entries) + "\n",
        encoding="utf-8",
    )

    narration_wav = out_dir / "narration.wav"
    narration_m4a = out_dir / "narration.m4a"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_txt),
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(narration_wav),
        ],
        check=True,
    )
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(narration_wav), "-c:a", "aac", "-b:a", "192k", str(narration_m4a)],
        check=True,
    )
    total_dur = round(ffprobe_duration(narration_wav), 3)

    # Word-level alignment via faster-whisper on each trimmed line
    from faster_whisper import WhisperModel

    compute_type = "float16" if device == "cuda" else "int8"
    w_model = WhisperModel("small", device=device, compute_type=compute_type)

    all_words: list[dict] = []
    captions: list[dict] = []
    shot_bounds: dict[int, dict] = {}
    transcriptions: list[str] = []

    for i, (line, tf, l_start, l_dur) in enumerate(zip(lines, trimmed_files, line_starts, line_durations)):
        segments, _ = w_model.transcribe(str(tf), language="tr", word_timestamps=True, beam_size=5)
        w_words = []
        seg_texts = []
        for seg in segments:
            seg_texts.append(seg.text.strip())
            if seg.words:
                for w in seg.words:
                    w_words.append({"word": w.word.strip(), "start": w.start, "end": w.end})
        transcriptions.append(" ".join(seg_texts).strip())

        raw_tokens = [re.sub(r"^[,.;:!?\"'()]+|[,.;:!?\"'()]+$", "", t) for t in str(line["text"]).split()]
        raw_tokens = [t for t in raw_tokens if t]
        aligned = align_line_words(raw_tokens, l_start, l_dur, w_words)
        for item in aligned:
            item["index"] = len(all_words)
            all_words.append(item)

        shot_id = int(line.get("shot", i + 1))
        cap_start = round(l_start, 3)
        cap_end = round(l_start + l_dur, 3)
        cap_text = str(line.get("caption") or line["text"]).strip()
        captions.append({"start": cap_start, "end": cap_end, "text": cap_text, "shot": shot_id})

        if shot_id not in shot_bounds:
            shot_bounds[shot_id] = {"shot": shot_id, "start": cap_start, "end": cap_end}
        else:
            shot_bounds[shot_id]["end"] = cap_end

    ordered_shots = sorted(shot_bounds.values(), key=lambda s: s["shot"])
    shots = []
    for idx, s in enumerate(ordered_shots):
        st = 0.0 if idx == 0 else round((ordered_shots[idx - 1]["end"] + s["start"]) / 2.0, 3)
        en = total_dur if idx == len(ordered_shots) - 1 else round((s["end"] + ordered_shots[idx + 1]["start"]) / 2.0, 3)
        shots.append({"shot": s["shot"], "start": st, "end": en})

    result = {
        "engine": "chatterbox-multilingual",
        "exaggeration": exaggeration,
        "cfgWeight": cfg_weight,
        "speed": speed,
        "refAudio": ref_audio,
        "boundaryMode": "whisper-small-tr",
        "leadSec": lead_sec,
        "tailSec": tail_sec,
        "duration": total_dur,
        "whisperTranscriptions": transcriptions,
        "words": all_words,
        "captions": captions,
        "shots": shots,
    }
    (out_dir / "timings.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (out_dir / "captions.json").write_text(
        json.dumps([{"start": c["start"], "end": c["end"], "text": c["text"]} for c in captions], indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    (out_dir / "words.json").write_text(json.dumps(all_words, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(json.dumps({
        "narrationWav": str(narration_wav),
        "narrationM4a": str(narration_m4a),
        "duration": total_dur,
        "wordCount": len(all_words),
        "shotCount": len(shots),
        "transcriptions": transcriptions,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
