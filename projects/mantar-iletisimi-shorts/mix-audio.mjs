#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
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

const cues = [
  { time: wordAt('ayaklarının', 0, 4.29), sfx: 'swish', gain: 0.24 },
  { time: wordAt('internet', 0, 5.74), sfx: 'digital_up', gain: 0.20 },
  { time: wordAt('internet', 0, 5.74) + 0.16, sfx: 'pop', gain: 0.22 },
  { time: wordAt('mantarlar', 0, 10.01), sfx: 'bounce', gain: 0.24 },
  { time: wordAt('kökleri', 0, 13.48), sfx: 'pop2', gain: 0.24 },
  { time: wordAt('şeker', 0, 21.06), sfx: 'coins', gain: 0.20 },
  { time: wordAt('mineral', 0, 23.41), sfx: 'glass_light', gain: 0.22 },
  { time: wordAt('besin', 0, 31.45), sfx: 'swish2', gain: 0.24 },
  { time: wordAt('yollar', 0, 31.73) + 0.35, sfx: 'confirm2', gain: 0.22 },
  { time: wordAt('saldırdığında', 0, 34.44), sfx: 'bong', gain: 0.22 },
  { time: wordAt('sinyali', 0, 35.55), sfx: 'swish_fast', gain: 0.24 },
  { time: wordAt('savunma', 0, 40.31), sfx: 'boing', gain: 0.22 },
  { time: wordAt('organizmadan', 0, 47.06), sfx: 'jingle_hit', gain: 0.16 },
];

const outPath = path.join(DIR, 'audio/final_mix.wav');
mixSoundtrack({
  voicePath: path.join(DIR, 'audio/narration.wav'),
  duration: timings.duration,
  bgm: 'bgm-investigations',
  bgmGain: 0.085,
  cues,
  outputAudioPath: outPath,
});

console.log(JSON.stringify({ finalMix: outPath, duration: timings.duration, cueCount: cues.length }));
