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
  { time: wordAt('gezegen', 0, 3.66), sfx: sfxPath('bio_shimmer'), gain: 0.28 },
  { time: shotStart(1), sfx: sfxPath('sub_whoosh'), gain: 0.26 },
  { time: wordAt('243', 0, 7.66), sfx: sfxPath('data_pulse'), gain: 0.28 },
  { time: wordAt('225', 0, 11.58), sfx: sfxPath('thump_impact'), gain: 0.34 },
  { time: wordAt('225', 0, 11.58) + 0.06, sfx: sfxPath('sugar_chime'), gain: 0.28 },
  { time: shotStart(2), sfx: sfxPath('sub_whoosh'), gain: 0.26 },
  { time: wordAt('ters', 0, 15.24), sfx: sfxPath('alert_pulse'), gain: 0.28 },
  { time: wordAt('batıdan', 0, 17.34), sfx: sfxPath('warm_bloom'), gain: 0.28 },
  { time: shotStart(3), sfx: sfxPath('sub_whoosh'), gain: 0.25 },
  { time: wordAt('büyürdün', 0, 22.42), sfx: sfxPath('finale_swell'), gain: 0.28 },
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
