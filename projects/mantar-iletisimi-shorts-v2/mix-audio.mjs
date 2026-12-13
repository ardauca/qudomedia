#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mixSoundtrack } from '../../.agents/skills/directing-stickman-videos/scripts/b-audio-mixer.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const timings = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/timings.json'), 'utf8'));
const words = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/words.json'), 'utf8'));

function wordAt(cleanTarget, occurrence = 0, fallback = 0) {
  let seen = 0;
  for (const w of words) {
    if (w.clean === cleanTarget) {
      if (seen === occurrence) return w.start;
      seen++;
    }
  }
  return fallback;
}

// 1. Broadcast vocal mastering (clarity EQ + punchy compression + loudness normalization)
const rawNarration = path.join(DIR, 'audio/narration.wav');
const masteredNarration = path.join(DIR, 'audio/narration_master.wav');
execFileSync('ffmpeg', [
  '-y', '-v', 'error',
  '-i', rawNarration,
  '-af', 'highpass=f=85,equalizer=f=3200:width_type=o:width=1.2:g=2.8,equalizer=f=180:width_type=o:width=1.0:g=1.5,acompressor=threshold=-18dB:ratio=3:attack=5:release=60:makeup=3dB,loudnorm=I=-15:TP=-1.5:LRA=7',
  '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le',
  masteredNarration,
], { stdio: 'pipe' });

// 2. Frame-accurate energetic SFX cues
const cues = [
  { time: wordAt('dur', 0, 0.18), sfx: 'pop', gain: 0.28 },
  { time: wordAt('ayaklarının', 0, 5.10), sfx: 'swish_fast', gain: 0.28 },
  { time: wordAt('internet', 0, 6.60), sfx: 'digital_up', gain: 0.22 },
  { time: wordAt('internet', 0, 6.60) + 0.14, sfx: 'pep', gain: 0.22 },
  { time: wordAt('mantarlar', 0, 11.10), sfx: 'bounce', gain: 0.26 },
  { time: wordAt('kökleri', 0, 15.00), sfx: 'pop2', gain: 0.24 },
  { time: wordAt('asla', 0, 19.80), sfx: 'impact_light', gain: 0.30 },
  { time: wordAt('asla', 0, 19.80) + 0.04, sfx: 'bong', gain: 0.22 },
  { time: wordAt('şekeri', 0, 22.40), sfx: 'coins', gain: 0.22 },
  { time: wordAt('mineral', 0, 25.00), sfx: 'glass_light', gain: 0.24 },
  { time: wordAt('şok', 0, 27.40), sfx: 'swish', gain: 0.26 },
  { time: wordAt('besin', 0, 32.50), sfx: 'swish2', gain: 0.26 },
  { time: wordAt('yolluyor', 0, 33.10), sfx: 'confirm2', gain: 0.24 },
  { time: wordAt('yolluyor', 0, 33.10) + 0.18, sfx: 'pep2', gain: 0.20 },
  { time: wordAt('saldırdığında', 0, 35.60), sfx: 'error', gain: 0.22 },
  { time: wordAt('sinyali', 0, 37.20), sfx: 'swish_fast', gain: 0.28 },
  { time: wordAt('kalkanını', 0, 41.20), sfx: 'confirm', gain: 0.24 },
  { time: wordAt('kalkanını', 0, 41.20) + 0.22, sfx: 'boing', gain: 0.24 },
  { time: wordAt('canlıdan', 0, 47.00), sfx: 'jingle_hit', gain: 0.18 },
];

const mixedTmp = path.join(DIR, 'audio/_mix_raw.wav');
const outPath = path.join(DIR, 'audio/final_mix.wav');

mixSoundtrack({
  voicePath: masteredNarration,
  duration: timings.duration,
  bgm: 'bgm-getting-it-done',
  bgmGain: 0.11,
  cues,
  outputAudioPath: mixedTmp,
});

// 3. Final -14 LUFS mastering pass
execFileSync('ffmpeg', [
  '-y', '-v', 'error',
  '-i', mixedTmp,
  '-af', 'loudnorm=I=-14:TP=-1.2:LRA=8',
  '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le',
  outPath,
], { stdio: 'pipe' });
fs.unlinkSync(mixedTmp);

console.log(JSON.stringify({ finalMix: outPath, duration: timings.duration, cueCount: cues.length }));
