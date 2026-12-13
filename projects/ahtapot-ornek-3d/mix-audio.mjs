#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mixSoundtrack } from '../../.agents/skills/directing-stickman-videos/scripts/b-audio-mixer.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const SFX_DIR = path.join(ROOT, 'assets/sfx');
const sfxPath = name => path.join(SFX_DIR, `${name}.wav`);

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

const shotStart = idx => timings.shots[idx]?.start ?? 0;

const cues = [
  { time: wordAt('dur', 0, 0.0), sfx: sfxPath('soft_pop'), gain: 0.28 },
  { time: wordAt('üç', 0, 2.12), sfx: sfxPath('soft_pop'), gain: 0.30 },
  { time: wordAt('kalbi', 0, 2.36), sfx: sfxPath('bio_shimmer'), gain: 0.28 },
  { time: shotStart(1), sfx: sfxPath('sub_whoosh'), gain: 0.26 },
  { time: wordAt('mavi', 0, 6.14), sfx: sfxPath('data_pulse'), gain: 0.26 },
  { time: wordAt('yüzdüğünde', 0, 8.96), sfx: sfxPath('bio_shimmer'), gain: 0.24 },
  { time: wordAt('durur', 0, 9.90), sfx: sfxPath('thump_impact'), gain: 0.36 },
  { time: shotStart(2), sfx: sfxPath('sub_whoosh'), gain: 0.24 },
  { time: wordAt('yürümeyi', 0, 12.12), sfx: sfxPath('warm_bloom'), gain: 0.26 },
  { time: wordAt('seçer', 0, 12.54), sfx: sfxPath('finale_swell'), gain: 0.28 },
];

const mixedTmp = path.join(DIR, 'audio/_mix_raw.wav');
const outPath = path.join(DIR, 'audio/final_mix.wav');

mixSoundtrack({
  voicePath: path.join(DIR, 'audio/narration_master.wav'),
  duration: timings.duration,
  bgm: null,
  cues,
  outputAudioPath: mixedTmp,
});

execFileSync('ffmpeg', [
  '-y', '-v', 'error',
  '-i', mixedTmp,
  '-af', 'loudnorm=I=-14:TP=-1.2:LRA=8',
  '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le',
  outPath,
], { stdio: 'pipe' });
fs.unlinkSync(mixedTmp);

console.log(JSON.stringify({ finalMix: outPath, duration: timings.duration, bgm: null, cueCount: cues.length }));
