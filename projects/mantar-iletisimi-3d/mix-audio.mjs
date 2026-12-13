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
const tInternet = wordAt('internet', 0, 5.8);

const cues = [
  { time: wordAt('dur', 0, 0.03), sfx: sfxPath('soft_pop'), gain: 0.28 },
  { time: Math.max(0, wordAt('ayaklarının', 0, 4.4) - 0.15), sfx: sfxPath('sub_whoosh'), gain: 0.34 },
  { time: tInternet, sfx: sfxPath('bio_shimmer'), gain: 0.28 },
  { time: tInternet + 0.15, sfx: sfxPath('data_pulse'), gain: 0.22 },
  { time: shotStart(1), sfx: sfxPath('sub_whoosh'), gain: 0.24 },
  { time: wordAt('mantarlar', 0, 9.2), sfx: sfxPath('soft_pop'), gain: 0.30 },
  { time: wordAt('ipliği', 0, 11.4), sfx: sfxPath('bio_shimmer'), gain: 0.25 },
  { time: shotStart(2), sfx: sfxPath('sub_whoosh'), gain: 0.22 },
  { time: wordAt('hayır', 0, 15.6), sfx: sfxPath('thump_impact'), gain: 0.36 },
  { time: wordAt('şekeri', 0, 17.5), sfx: sfxPath('sugar_chime'), gain: 0.28 },
  { time: wordAt('mineral', 0, 19.8), sfx: sfxPath('mineral_drop'), gain: 0.28 },
  { time: shotStart(3), sfx: sfxPath('sub_whoosh'), gain: 0.24 },
  { time: wordAt('besin', 0, 26.2), sfx: sfxPath('warm_bloom'), gain: 0.28 },
  { time: shotStart(4), sfx: sfxPath('sub_whoosh'), gain: 0.24 },
  { time: wordAt('saldırdığında', 0, 28.4), sfx: sfxPath('alert_pulse'), gain: 0.26 },
  { time: wordAt('sinyali', 0, 30.1), sfx: sfxPath('data_pulse'), gain: 0.26 },
  { time: wordAt('kalkanını', 0, 32.8), sfx: sfxPath('shield_activate'), gain: 0.30 },
  { time: shotStart(5), sfx: sfxPath('sub_whoosh'), gain: 0.24 },
  { time: wordAt('canlıdan', 0, 37.0), sfx: sfxPath('finale_swell'), gain: 0.28 },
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
