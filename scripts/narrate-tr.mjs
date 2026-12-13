#!/usr/bin/env node
// Windows + Turkish Unicode-safe neural TTS + WordBoundary generator via edge-tts + ffmpeg.
// Supports both single-stream synthesis AND expressive per-line rate/pitch prosody!
// Emits: narration.wav, narration.m4a, words.json, captions.json, timings.json
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const positional = args.filter(a => !a.startsWith('--'));
const [specPath, outDir] = positional;

if (!specPath || !outDir) {
  console.error('Usage: node scripts/narrate-tr.mjs <script.json> <output_dir> [--wav]');
  process.exit(1);
}

const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const voice = spec.voice || 'tr-TR-AhmetNeural';
const rate = spec.rate || '+0%';
const pitch = spec.pitch || '+0Hz';
const leadSec = spec.leadSec ?? 0.20;
const tailSec = spec.tailSec ?? 0.45;
const intraGapSec = spec.intraGapSec ?? 0.10;
const shotGapSec = spec.shotGapSec ?? 0.20;
const lines = Array.isArray(spec.lines) ? spec.lines : [];
if (!lines.length) throw new Error('script.json must contain a non-empty lines array');

const resolvedOutDir = path.resolve(outDir);
const audioDir = path.join(resolvedOutDir, 'tts_lines');
fs.mkdirSync(resolvedOutDir, { recursive: true });
fs.mkdirSync(audioDir, { recursive: true });

const pythonExe = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const sleepMs = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const toConcatUri = p => p.replace(/\\/g, '/').replace(/'/g, "'\\''");

function ffprobeDuration(file) {
  return parseFloat(execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
  ], { encoding: 'utf8' }).trim());
}

const cleanToken = s => String(s || '')
  .toLocaleLowerCase('tr-TR')
  .replace(/[^\p{L}\p{N}']+/gu, '');

const normTokens = txt => String(txt || '')
  .split(/[\s—–-]+/)
  .map(cleanToken)
  .filter(Boolean);

const hasPerLine = Boolean(spec.perLine) || lines.some(l => l.rate || l.pitch || l.voice);

const narrationWav = path.join(resolvedOutDir, 'narration.wav');
const narrationM4a = path.join(resolvedOutDir, 'narration.m4a');

if (hasPerLine) {
  // -------- EXPRESSIVE PER-LINE PROSODY SYNTHESIS --------
  const tasks = lines.map((l, idx) => {
    const pad = String(idx).padStart(2, '0');
    return {
      index: idx,
      text: String(l.text || '').trim(),
      voice: l.voice || voice,
      rate: l.rate || rate,
      pitch: l.pitch || pitch,
      out_mp3: path.join(audioDir, `line_${pad}_raw.mp3`),
      out_bounds: path.join(audioDir, `line_${pad}_bounds.json`),
    };
  });
  const reqJson = path.join(audioDir, 'tts_perline_request.json');
  fs.writeFileSync(reqJson, JSON.stringify({ tasks }, null, 2), 'utf8');

  const pyPerLine = `
import asyncio, json, sys, edge_tts

with open(sys.argv[1], "r", encoding="utf-8") as rf:
    tasks = json.load(rf)["tasks"]

async def synth_one(t):
    for attempt in range(1, 6):
        try:
            comm = edge_tts.Communicate(t["text"], t["voice"], rate=t["rate"], pitch=t["pitch"], boundary="WordBoundary")
            words = []
            sentences = []
            with open(t["out_mp3"], "wb") as f:
                async for chunk in comm.stream():
                    ctype = chunk.get("type")
                    if ctype == "audio":
                        f.write(chunk["data"])
                    elif ctype == "WordBoundary":
                        words.append({
                            "word": chunk.get("text", ""),
                            "offsetSec": round(chunk.get("offset", 0) / 1e7, 4),
                            "durSec": round(chunk.get("duration", 0) / 1e7, 4),
                        })
                    elif ctype == "SentenceBoundary":
                        sentences.append({
                            "text": chunk.get("text", ""),
                            "offsetSec": round(chunk.get("offset", 0) / 1e7, 4),
                            "durSec": round(chunk.get("duration", 0) / 1e7, 4),
                        })
            if words or sentences:
                with open(t["out_bounds"], "w", encoding="utf-8") as bf:
                    json.dump({"words": words, "sentences": sentences}, bf, ensure_ascii=False, indent=2)
                return
        except Exception:
            if attempt == 5:
                raise
        await asyncio.sleep(attempt * 1.2)
    raise RuntimeError(f"Empty boundaries for line {t['index']}")

async def main():
    for t in tasks:
        await synth_one(t)

asyncio.run(main())
`;

  execFileSync(pythonExe, ['-c', pyPerLine, reqJson], {
    stdio: 'pipe',
    env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
  });

  const leadWav = path.join(audioDir, 'lead.wav');
  const tailWav = path.join(audioDir, 'tail.wav');
  const gapIntraWav = path.join(audioDir, 'gap_intra.wav');
  const gapShotWav = path.join(audioDir, 'gap_shot.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(leadSec), leadWav]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(tailSec), tailWav]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(intraGapSec), gapIntraWav]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(shotGapSec), gapShotWav]);

  const concatFiles = [leadWav];
  const allWords = [];
  const captions = [];
  const shotBounds = new Map();
  let cursorSec = leadSec;

  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    const pad = String(i).padStart(2, '0');
    const rawWav = path.join(audioDir, `line_${pad}_raw.wav`);
    const trimWav = path.join(audioDir, `line_${pad}_trim.wav`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', t.out_mp3, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', rawWav]);

    const bData = JSON.parse(fs.readFileSync(t.out_bounds, 'utf8'));
    const rawWords = Array.isArray(bData?.words) ? bData.words : [];
    const firstOffset = rawWords[0]?.offsetSec ?? 0;
    const trimStart = Math.max(0, Math.min(firstOffset - 0.02, 0.25));

    execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-ss', String(trimStart.toFixed(4)), '-i', rawWav,
      '-ar', '48000', '-ac', '1', '-af', 'areverse,silenceremove=start_periods=1:start_silence=0.02:start_threshold=-45dB,afade=t=in:st=0:d=0.010,areverse,afade=t=in:st=0:d=0.006',
      '-c:a', 'pcm_s16le', trimWav,
    ]);
    const lineDur = ffprobeDuration(trimWav);
    const lineStart = cursorSec;
    const shift = lineStart - trimStart;

    let lineFirstStart = null;
    let lineLastEnd = null;
    for (const w of rawWords) {
      const ws = +Math.max(lineStart, w.offsetSec + shift).toFixed(3);
      const we = +Math.min(lineStart + lineDur, ws + Math.max(0.06, w.durSec)).toFixed(3);
      if (lineFirstStart === null) lineFirstStart = ws;
      lineLastEnd = we;
      allWords.push({
        index: allWords.length,
        word: String(w.word || ''),
        clean: cleanToken(w.word),
        start: ws,
        end: we,
      });
    }

    const shotId = Number(lines[i].shot ?? (i + 1));
    const capStart = +(lineFirstStart ?? lineStart).toFixed(3);
    const capEnd = +(lineLastEnd ?? (lineStart + lineDur)).toFixed(3);
    const capText = String(lines[i].caption || lines[i].text).trim();
    captions.push({ start: capStart, end: capEnd, text: capText, shot: shotId });
    if (!shotBounds.has(shotId)) shotBounds.set(shotId, { shot: shotId, start: capStart, end: capEnd });
    else shotBounds.get(shotId).end = capEnd;

    concatFiles.push(trimWav);
    cursorSec += lineDur;
    if (i < tasks.length - 1) {
      const customGap = lines[i].gapAfterSec;
      if (Number.isFinite(customGap) && customGap > 0) {
        const customGapWav = path.join(audioDir, `gap_line_${pad}.wav`);
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(customGap), customGapWav]);
        concatFiles.push(customGapWav);
        cursorSec += customGap;
      } else if (!Number.isFinite(customGap)) {
        const sameShot = (lines[i].shot ?? (i + 1)) === (lines[i + 1].shot ?? (i + 2));
        concatFiles.push(sameShot ? gapIntraWav : gapShotWav);
        cursorSec += sameShot ? intraGapSec : shotGapSec;
      }
    }
  }
  concatFiles.push(tailWav);

  const listPath = path.join(audioDir, 'concat.txt');
  fs.writeFileSync(listPath, concatFiles.map(p => `file '${toConcatUri(p)}'`).join('\n'), 'utf8');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', narrationWav]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', narrationWav, '-c:a', 'aac', '-b:a', '192k', narrationM4a]);

  const totalDur = +ffprobeDuration(narrationWav).toFixed(3);
  const orderedShots = [...shotBounds.values()].sort((a, b) => a.shot - b.shot);
  const shots = orderedShots.map((s, idx) => ({
    shot: s.shot,
    start: idx === 0 ? 0 : +((orderedShots[idx - 1].end + s.start) / 2).toFixed(3),
    end: idx === orderedShots.length - 1 ? totalDur : +((s.end + orderedShots[idx + 1].start) / 2).toFixed(3),
  }));

  const result = { voice, rate, pitch, boundaryMode: 'word-per-line', leadSec, tailSec, duration: totalDur, words: allWords, captions, shots };
  fs.writeFileSync(path.join(resolvedOutDir, 'timings.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(resolvedOutDir, 'captions.json'), JSON.stringify(captions.map(({ start, end, text }) => ({ start, end, text })), null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(resolvedOutDir, 'words.json'), JSON.stringify(allWords, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ narrationWav, narrationM4a, duration: totalDur, boundaryMode: 'word-per-line', wordCount: allWords.length, captionCount: captions.length, shotCount: shots.length }));
  process.exit(0);
}

// -------- SINGLE-STREAM CONTINUOUS SYNTHESIS --------
const fullText = lines.map(l => String(l.text || '').trim()).filter(Boolean).join(' ');
if (!fullText) throw new Error('script.json lines produced empty speech text');

const rawMp3 = path.join(audioDir, 'continuous_raw.mp3');
const rawBoundsJson = path.join(audioDir, 'continuous_bounds.json');
const reqJson = path.join(audioDir, 'tts_request.json');

fs.writeFileSync(reqJson, JSON.stringify({
  text: fullText,
  voice,
  rate,
  pitch,
  out_mp3: rawMp3,
  out_bounds: rawBoundsJson,
}, null, 2), 'utf8');

const pyRunner = `
import asyncio, json, sys, edge_tts

with open(sys.argv[1], "r", encoding="utf-8") as rf:
    req = json.load(rf)

async def main():
    comm = edge_tts.Communicate(req["text"], req["voice"], rate=req["rate"], pitch=req["pitch"], boundary="WordBoundary")
    words = []
    sentences = []
    with open(req["out_mp3"], "wb") as f:
        async for chunk in comm.stream():
            ctype = chunk.get("type")
            if ctype == "audio":
                f.write(chunk["data"])
            elif ctype == "WordBoundary":
                words.append({
                    "word": chunk.get("text", ""),
                    "offsetSec": round(chunk.get("offset", 0) / 1e7, 4),
                    "durSec": round(chunk.get("duration", 0) / 1e7, 4),
                })
            elif ctype == "SentenceBoundary":
                sentences.append({
                    "text": chunk.get("text", ""),
                    "offsetSec": round(chunk.get("offset", 0) / 1e7, 4),
                    "durSec": round(chunk.get("duration", 0) / 1e7, 4),
                })
    with open(req["out_bounds"], "w", encoding="utf-8") as bf:
        json.dump({"words": words, "sentences": sentences}, bf, ensure_ascii=False, indent=2)

asyncio.run(main())
`;

let synthesized = false;
let lastErr = null;
for (let attempt = 1; attempt <= 5; attempt++) {
  try {
    execFileSync(pythonExe, ['-c', pyRunner, reqJson], {
      stdio: 'pipe',
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });
    if (fs.existsSync(rawMp3) && fs.statSync(rawMp3).size > 2048 && fs.existsSync(rawBoundsJson)) {
      synthesized = true;
      break;
    }
  } catch (err) {
    lastErr = err;
    if (attempt === 5) throw err;
  }
  sleepMs(Math.round(attempt * 1500));
}
if (!synthesized) {
  throw lastErr || new Error(`edge-tts synthesis failed for voice ${voice}`);
}

const boundsData = JSON.parse(fs.readFileSync(rawBoundsJson, 'utf8'));
const rawWordBounds = Array.isArray(boundsData?.words) ? boundsData.words : [];
const rawSentenceBounds = Array.isArray(boundsData?.sentences) ? boundsData.sentences : [];

const rawWav = path.join(audioDir, 'continuous_raw.wav');
const trimWav = path.join(audioDir, 'continuous_trimmed.wav');
const leadWav = path.join(audioDir, 'lead.wav');
const tailWav = path.join(audioDir, 'tail.wav');

execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', rawMp3, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', rawWav]);
const rawWavDur = ffprobeDuration(rawWav);

let boundaryMode = 'word';
let effectiveBounds = rawWordBounds;

if (!effectiveBounds.length && rawSentenceBounds.length) {
  boundaryMode = 'sentence_fallback';
  effectiveBounds = [];
  for (const sb of rawSentenceBounds) {
    const tokens = String(sb.text || '').trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const weights = tokens.map(t => Math.max(1, cleanToken(t).length || t.length));
    const totalW = weights.reduce((a, b) => a + b, 0);
    let cursor = sb.offsetSec;
    for (let i = 0; i < tokens.length; i++) {
      const dur = Math.max(0.06, (sb.durSec * weights[i]) / totalW);
      effectiveBounds.push({ word: tokens[i], offsetSec: +cursor.toFixed(4), durSec: +dur.toFixed(4) });
      cursor += dur;
    }
  }
}

if (!effectiveBounds.length) {
  boundaryMode = 'duration_fallback';
  const tokens = fullText.split(/\s+/).filter(Boolean);
  const weights = tokens.map(t => Math.max(1, cleanToken(t).length || t.length));
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  const usableDur = Math.max(0.2, rawWavDur - 0.1);
  let cursor = 0.05;
  effectiveBounds = tokens.map((tok, i) => {
    const dur = Math.max(0.06, (usableDur * weights[i]) / totalW);
    const entry = { word: tok, offsetSec: +cursor.toFixed(4), durSec: +dur.toFixed(4) };
    cursor += dur;
    return entry;
  });
}

const firstOffset = effectiveBounds[0]?.offsetSec ?? 0;
const trimStart = Math.max(0, Math.min(firstOffset - 0.03, 0.25));

execFileSync('ffmpeg', [
  '-v', 'error', '-y', '-ss', String(trimStart.toFixed(4)), '-i', rawWav,
  '-ar', '48000', '-ac', '1', '-af', 'areverse,silenceremove=start_periods=1:start_silence=0.04:start_threshold=-45dB,areverse',
  '-c:a', 'pcm_s16le', trimWav,
]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(leadSec), leadWav]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(tailSec), tailWav]);

const listPath = path.join(audioDir, 'concat.txt');
fs.writeFileSync(listPath, [leadWav, trimWav, tailWav].map(p => `file '${toConcatUri(p)}'`).join('\n'), 'utf8');

execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', narrationWav]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', narrationWav, '-c:a', 'aac', '-b:a', '192k', narrationM4a]);

const totalDur = +ffprobeDuration(narrationWav).toFixed(3);
const shift = leadSec - trimStart;
const words = effectiveBounds.map((w, index) => {
  const start = +Math.max(0, w.offsetSec + shift).toFixed(3);
  const end = +Math.min(totalDur, start + Math.max(0.06, w.durSec)).toFixed(3);
  return { index, word: String(w.word || ''), clean: cleanToken(w.word), start, end };
});

const captions = [];
const shotBounds = new Map();
let wi = 0;

for (let li = 0; li < lines.length; li++) {
  const line = lines[li];
  const expected = normTokens(line.text);
  const startIdx = wi;
  let matched = 0;
  while (wi < words.length && matched < expected.length) {
    if (!words[wi].clean) { wi++; continue; }
    matched++;
    wi++;
  }
  const firstWord = words[Math.min(startIdx, words.length - 1)];
  const lastWord = words[Math.max(startIdx, Math.min(wi - 1, words.length - 1))];
  const start = +firstWord.start.toFixed(3);
  const nextWord = words[wi];
  const rawEnd = li === lines.length - 1
    ? +Math.min(totalDur - 0.12, lastWord.end + 0.18).toFixed(3)
    : nextWord ? +Math.max(lastWord.end, (lastWord.end + nextWord.start) / 2).toFixed(3) : lastWord.end;
  const capText = String(line.caption || line.text).trim();
  const shotId = Number(line.shot ?? (li + 1));
  captions.push({ start, end: rawEnd, text: capText, shot: shotId });
  if (!shotBounds.has(shotId)) shotBounds.set(shotId, { shot: shotId, start, end: rawEnd });
  else shotBounds.get(shotId).end = rawEnd;
}

const orderedShots = [...shotBounds.values()].sort((a, b) => a.shot - b.shot);
const shots = orderedShots.map((s, idx) => ({
  shot: s.shot,
  start: idx === 0 ? 0 : +((orderedShots[idx - 1].end + s.start) / 2).toFixed(3),
  end: idx === orderedShots.length - 1 ? totalDur : +((s.end + orderedShots[idx + 1].start) / 2).toFixed(3),
}));

const result = { voice, rate, pitch, boundaryMode, leadSec, tailSec, duration: totalDur, words, captions, shots };
fs.writeFileSync(path.join(resolvedOutDir, 'timings.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(resolvedOutDir, 'captions.json'), JSON.stringify(captions.map(({ start, end, text }) => ({ start, end, text })), null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(resolvedOutDir, 'words.json'), JSON.stringify(words, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ narrationWav, narrationM4a, duration: totalDur, boundaryMode, wordCount: words.length, captionCount: captions.length, shotCount: shots.length }));
