#!/usr/bin/env node
/**
 * v2 High-Energy 9:16 (1080x1920 @ 30fps) Cinematic Renderer:
 * - Motion Design principles (squash/stretch, overshoot springs, 3 motion layers)
 * - Continuous camera choreography (vertical dive, push-ins, impact shake, zoom-out)
 * - Bioluminescent Kurzgesagt-inspired underground mycelium world + god-ray sky
 * - Viral kinetic Turkish captions (PoppinsExtraBold, thick dark stroke, spring pop)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { muxVideoAndAudio } from '../../.agents/skills/directing-stickman-videos/scripts/b-audio-mixer.mjs';

const require = createRequire(import.meta.url);
const { createCanvas, loadImage, GlobalFonts } = require('../../.agents/skills/directing-stickman-videos/node_modules/@napi-rs/canvas/index.js');

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const SKILL_ROOT = path.join(ROOT, '.agents/skills/directing-stickman-videos');
const V1_SPRITES = path.join(ROOT, 'projects/mantar-iletisimi-shorts/sprites');

const W = 1080;
const H = 1920;
const FPS = 30;

// Verified 100% Turkish-safe fonts
GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/fonts/Poppins-ExtraBold.ttf'), 'PoppinsExtraBold');
GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/fonts/Poppins-Bold.ttf'), 'PoppinsBold');
GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/fonts/Instrument-Sans-1.ttf'), 'InstrumentSans');

const timings = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/timings.json'), 'utf8'));
const words = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/words.json'), 'utf8'));
const DURATION = timings.duration;
const TOTAL_FRAMES = Math.ceil(DURATION * FPS);

const owlSprites = {
  closed: await loadImage(path.join(V1_SPRITES, 'owl_closed.png')),
  mid: await loadImage(path.join(V1_SPRITES, 'owl_mid.png')),
  open: await loadImage(path.join(V1_SPRITES, 'owl_open.png')),
  blink: await loadImage(path.join(V1_SPRITES, 'owl_blink.png')),
};

const C = {
  ink: '#141218',
  skyTop: '#CFE2DC',
  skyBot: '#F7EEDB',
  earthTop: '#242A40',
  earthMid: '#15192B',
  earthDeep: '#090C16',
  cyan: '#3DF5E0',
  teal: '#1F5A58',
  gold: '#FFD166',
  amber: '#F4A261',
  red: '#FF3B30',
  crimson: '#D7372C',
  moss: '#4F9A65',
  leafBright: '#80C968',
  cream: '#FAF4E6',
  mushroom: '#D94B38',
};

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = u => 1 - (1 - clamp(u)) ** 3;
const easeInOutCubic = u => {
  const t = clamp(u);
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
};
const springPop = u => {
  const t = clamp(u);
  if (t === 0 || t === 1) return t;
  return 1 - Math.exp(-7.2 * t) * Math.cos(11.5 * t);
};

function mixHex(c1, c2, u) {
  const p = (h, i) => parseInt(h.slice(i, i + 2), 16);
  const t = clamp(u);
  return `rgb(${Math.round(lerp(p(c1, 1), p(c2, 1), t))},${Math.round(lerp(p(c1, 3), p(c2, 3), t))},${Math.round(lerp(p(c1, 5), p(c2, 5), t))})`;
}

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

function computeSpeechLevels(audioPath, duration, fps = 30) {
  const raw = execFileSync('ffmpeg', [
    '-v', 'error', '-i', audioPath, '-f', 's16le', '-ac', '1', '-ar', '16000', 'pipe:1',
  ], { maxBuffer: 64 * 1024 * 1024 });
  const totalFrames = Math.ceil(duration * fps);
  const spf = Math.floor(16000 / fps);
  const levels = new Float32Array(totalFrames);
  for (let f = 0; f < totalFrames; f++) {
    let sum = 0;
    let count = 0;
    const s0 = f * spf;
    for (let i = 0; i < spf && (s0 + i) * 2 + 1 < raw.length; i++) {
      const v = raw.readInt16LE((s0 + i) * 2) / 32768;
      sum += v * v;
      count++;
    }
    levels[f] = count ? Math.min(1, Math.sqrt(sum / count) * 4.2) : 0;
  }
  return levels;
}

const speechLevels = computeSpeechLevels(path.join(DIR, 'audio/narration_master.wav'), DURATION, FPS);

// High-velocity 2-4 word kinetic TikTok/Shorts caption groups (0..101 = all 102 words)
const CAPTION_GROUPS = [
  { lines: [[0]], key: 0, big: true },
  { lines: [[1, 2], [3, 4, 5, 6]], key: 4 },
  { lines: [[7, 8, 9, 10], [11, 12, 13, 14, 15]], key: 13 },
  { lines: [[16, 17, 18, 19], [20, 21, 22]], key: 22 },
  { lines: [[23, 24, 25, 26], [27, 28, 29, 30]], key: 28 },
  { lines: [[31, 32, 33, 34, 35], [36]], key: 36, bigKey: true },
  { lines: [[37, 38, 39], [40, 41]], key: 40 },
  { lines: [[42, 43, 44], [45, 46, 47, 48]], key: 47 },
  { lines: [[49, 50], [51, 52]], key: 51 },
  { lines: [[53, 54, 55, 56], [57, 58]], key: 57 },
  { lines: [[59, 60, 61], [62, 63, 64, 65]], key: 64 },
  { lines: [[66, 67], [68, 69]], key: 69 },
  { lines: [[70, 71, 72], [73, 74]], key: 72 },
  { lines: [[75, 76, 77, 78], [79, 80, 81]], key: 80 },
  { lines: [[82, 83, 84, 85], [86, 87]], key: 83 },
  { lines: [[88, 89, 90, 91], [92, 93]], key: 92 },
  { lines: [[94, 95, 96], [97, 98, 99, 100, 101]], key: 98 },
];

const DISPLAY_SUFFIX = { 0: '!', 6: '?', 15: '!', 22: '!', 35: '?', 36: '!', 48: '!', 52: '!', 74: '!', 81: '!', 101: '!' };
const displayWord = idx => (words[idx]?.word || '') + (DISPLAY_SUFFIX[idx] || '');

const SHOT_BADGES = [
  { shot: 1, title: 'GİZLİ İNTERNET' },
  { shot: 2, title: 'MİSELYUM AĞI' },
  { shot: 3, title: 'ADİL TAKAS' },
  { shot: 4, title: 'ANNE AĞAÇ' },
  { shot: 5, title: 'TEHLİKE ALARMI' },
  { shot: 6, title: 'TEK CANLI ORMAN' },
];

// Event timestamps from real words.json
const T_DUR = wordAt('dur', 0, 0.18);
const T_DIVE = wordAt('ayaklarının', 0, 5.52);
const T_INTERNET = wordAt('internet', 0, 6.79);
const T_MUSHROOM = wordAt('mantarlar', 0, 11.17);
const T_HYPHAE = wordAt('ipliği', 0, 14.58);
const T_ASLA = wordAt('asla', 0, 19.75);
const T_SUGAR = wordAt('şekeri', 0, 22.47);
const T_MINERAL = wordAt('mineral', 0, 24.98);
const T_BESIN = wordAt('besin', 0, 32.80);
const T_YOLLUYOR = wordAt('yolluyor', 0, 33.06);
const T_ATTACK = wordAt('saldırdığında', 0, 35.64);
const T_SIGNAL = wordAt('sinyali', 0, 37.43);
const T_SHIELD = wordAt('kalkanını', 0, 41.32);
const T_CANLI = wordAt('canlıdan', 0, 46.89);

// Deterministic pseudo-random helper for ambient spores & strata
const det = (seed) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---------------- ATMOSPHERIC BACKGROUND & CAMERA ----------------

function drawFullWorldBackdrop(ctx, t, groundY) {
  // 1. Sky gradient (full width & extending high for camera dive)
  const skyG = ctx.createLinearGradient(0, -600, 0, groundY);
  skyG.addColorStop(0, C.skyTop);
  skyG.addColorStop(1, C.skyBot);
  ctx.fillStyle = skyG;
  ctx.fillRect(-300, -700, W + 600, groundY + 700);

  // Soft god rays from top-left sun
  ctx.save();
  ctx.translate(160, 220);
  ctx.rotate(Math.sin(t * 0.25) * 0.05);
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate(0.25 + i * 0.22);
    const rg = ctx.createLinearGradient(0, 0, 0, 1150);
    rg.addColorStop(0, 'rgba(255, 225, 140, 0.24)');
    rg.addColorStop(1, 'rgba(255, 225, 140, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(-45, 0);
    ctx.lineTo(45, 0);
    ctx.lineTo(150, 1150);
    ctx.lineTo(-150, 1150);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Distant layered forest hills (parallax depth)
  ctx.save();
  ctx.fillStyle = 'rgba(130, 165, 145, 0.28)';
  ctx.beginPath();
  ctx.moveTo(-300, groundY);
  for (let x = -300; x <= W + 300; x += 120) {
    ctx.lineTo(x, groundY - 95 - Math.sin(x * 0.008) * 45);
  }
  ctx.lineTo(W + 300, groundY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(95, 138, 115, 0.25)';
  ctx.beginPath();
  ctx.moveTo(-300, groundY);
  for (let x = -300; x <= W + 300; x += 90) {
    ctx.lineTo(x, groundY - 52 - Math.cos(x * 0.011 + 1.2) * 28);
  }
  ctx.lineTo(W + 300, groundY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Floating sunlit pollen particles
  ctx.save();
  for (let i = 0; i < 20; i++) {
    const px = ((det(i * 3) * 1200 + t * (16 + det(i) * 18)) % (W + 200)) - 100;
    const py = groundY - 40 - ((det(i * 7) * 520 + Math.sin(t * 1.3 + i) * 22));
    const pr = 2.5 + det(i * 11) * 3.5;
    ctx.globalAlpha = 0.35 + Math.sin(t * 2.5 + i) * 0.2;
    ctx.fillStyle = C.gold;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 2. Bioluminescent underground deep indigo earth
  const earthG = ctx.createLinearGradient(0, groundY, 0, H + 500);
  earthG.addColorStop(0, C.earthTop);
  earthG.addColorStop(0.35, C.earthMid);
  earthG.addColorStop(1, C.earthDeep);
  ctx.fillStyle = earthG;
  ctx.fillRect(-300, groundY, W + 600, H - groundY + 700);

  // Subtle strata & glowing underground micro-spores
  ctx.save();
  for (let i = 0; i < 28; i++) {
    const sx = det(i * 13 + 5) * (W + 200) - 100;
    const sy = groundY + 70 + det(i * 17 + 2) * 950 + Math.sin(t * 1.1 + i) * 10;
    const sr = 1.8 + det(i * 19) * 3.2;
    ctx.globalAlpha = 0.20 + Math.sin(t * 3 + i * 1.7) * 0.16;
    ctx.fillStyle = i % 2 === 0 ? C.cyan : C.gold;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Grass crest line separating sky & glowing underground
  ctx.save();
  ctx.fillStyle = '#3C7A52';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 6;
  ctx.fillRect(-300, groundY - 14, W + 600, 26);
  ctx.beginPath();
  ctx.moveTo(-300, groundY - 14);
  ctx.lineTo(W + 300, groundY - 14);
  ctx.moveTo(-300, groundY + 12);
  ctx.lineTo(W + 300, groundY + 12);
  ctx.stroke();
  ctx.restore();
}

// ---------------- SHARED ILLUSTRATION PRIMITIVES ----------------

function drawTree(ctx, x, groundY, h, canopyR, sway = 0, tint = C.moss, squashX = 1, squashY = 1, dimmed = false) {
  ctx.save();
  ctx.translate(x, groundY);
  ctx.rotate(sway);
  ctx.scale(squashX, squashY);

  // Trunk with curved bark shading
  ctx.fillStyle = dimmed ? '#57463E' : '#6A4738';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-h * 0.085, 0);
  ctx.quadraticCurveTo(-h * 0.05, -h * 0.48, -h * 0.04, -h * 0.74);
  ctx.lineTo(h * 0.04, -h * 0.74);
  ctx.quadraticCurveTo(h * 0.05, -h * 0.48, h * 0.085, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Branches
  ctx.beginPath();
  ctx.moveTo(-h * 0.02, -h * 0.48);
  ctx.lineTo(-canopyR * 0.44, -h * 0.68);
  ctx.moveTo(h * 0.02, -h * 0.54);
  ctx.lineTo(canopyR * 0.44, -h * 0.72);
  ctx.stroke();

  const blobs = [
    [-canopyR * 0.44, -h * 0.76, canopyR * 0.62],
    [canopyR * 0.44, -h * 0.75, canopyR * 0.58],
    [0, -h * 0.94, canopyR * 0.80],
  ];
  ctx.fillStyle = tint;
  for (const [bx, by, br] of blobs) {
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  for (const [bx, by, br] of blobs) {
    ctx.beginPath();
    ctx.arc(bx, by, br - 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rim highlight
  ctx.fillStyle = dimmed ? 'rgba(15,15,25,0.22)' : 'rgba(255,250,220,0.22)';
  ctx.beginPath();
  ctx.arc(-canopyR * 0.16, -h * 0.98, canopyR * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRoots(ctx, x, groundY, spanW, depthH, progress = 1, glow = 0) {
  ctx.save();
  ctx.translate(x, groundY + 10);
  const branches = [
    [-0.12, 0.24, -0.48, 0.70, -0.84, 0.94],
    [-0.04, 0.36, -0.20, 0.82, -0.32, 1.00],
    [0.05, 0.34, 0.24, 0.80, 0.36, 0.98],
    [0.14, 0.24, 0.50, 0.68, 0.84, 0.90],
  ];
  ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2, x3, y3] of branches) {
    const px1 = x1 * spanW * progress, py1 = y1 * depthH * progress;
    const px2 = x2 * spanW * progress, py2 = y2 * depthH * progress;
    const px3 = x3 * spanW * progress, py3 = y3 * depthH * progress;
    if (glow > 0.1) {
      ctx.strokeStyle = C.gold;
      ctx.globalAlpha = 0.22 * glow;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(px1, py1, px2, py2, px3, py3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = glow > 0 ? mixHex('#6E5746', '#F4C95D', glow * 0.72) : '#6E5746';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(px1, py1, px2, py2, px3, py3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBioFilament(ctx, pts, progress, pulsePhase, coreColor = C.gold, glowColor = C.cyan, width = 5.5) {
  if (progress <= 0.01) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1], p1 = pts[i];
      ctx.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
    }
    ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  };

  // Outer bloom
  ctx.globalAlpha = 0.24 * progress;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = width * 4.2;
  trace();
  ctx.stroke();

  // Mid glow
  ctx.globalAlpha = 0.48 * progress;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = width * 2.0;
  trace();
  ctx.stroke();

  // Core luminous thread
  ctx.globalAlpha = 0.95 * progress;
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = width;
  trace();
  ctx.stroke();

  // Comet signal dot with glowing trail
  if (progress > 0.55) {
    const segs = pts.length - 1;
    for (let trail = 3; trail >= 0; trail--) {
      const ph = (pulsePhase - trail * 0.025 + 1) % 1;
      const si = Math.floor(ph * segs) % segs;
      const lt = (ph * segs) % 1;
      const sx = lerp(pts[si][0], pts[si + 1][0], lt);
      const sy = lerp(pts[si][1], pts[si + 1][1], lt);
      ctx.globalAlpha = trail === 0 ? 1 : (0.55 - trail * 0.14);
      ctx.fillStyle = trail === 0 ? '#FFFFFF' : glowColor;
      ctx.beginPath();
      ctx.arc(sx, sy, width * (1.8 - trail * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSquashMushroom(ctx, x, groundY, sx = 1, sy = 1, capColor = C.mushroom) {
  if (sx <= 0.01 || sy <= 0.01) return;
  ctx.save();
  ctx.translate(x, groundY);
  ctx.scale(sx, sy);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';

  // Stem
  ctx.fillStyle = C.cream;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.quadraticCurveTo(-18, -62, -14, -92);
  ctx.lineTo(14, -92);
  ctx.quadraticCurveTo(18, -62, 22, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cap
  ctx.fillStyle = capColor;
  ctx.beginPath();
  ctx.moveTo(-66, -84);
  ctx.bezierCurveTo(-68, -162, 68, -162, 66, -84);
  ctx.quadraticCurveTo(0, -68, -66, -84);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = C.cream;
  for (const [px, py, pr] of [[-24, -114, 10], [18, -124, 12], [2, -98, 7], [-40, -96, 6]]) {
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLabelPill(ctx, x, y, text, bg = C.cream, fg = C.ink, alpha = 1, arrowDir = null) {
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '700 28px "PoppinsBold", "NotoSans", sans-serif';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width;
  const arrowSpace = arrowDir ? 28 : 0;
  const pw = tw + 38 + arrowSpace;
  const ph = 50;
  ctx.fillStyle = bg;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.roundRect(x - pw / 2, y - ph / 2, pw, ph, 25);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.fillText(text, arrowDir ? x - arrowSpace * 0.45 : x, y + 1);

  if (arrowDir) {
    const ax = x + tw / 2 + 5;
    const dir = arrowDir === 'up' ? -1 : 1;
    ctx.strokeStyle = fg;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, y - 9 * dir);
    ctx.lineTo(ax, y + 9 * dir);
    ctx.moveTo(ax - 6, y + 3 * dir);
    ctx.lineTo(ax, y + 9 * dir);
    ctx.lineTo(ax + 6, y + 3 * dir);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBeetle(ctx, x, y, angle = 0, scale = 1, wingPhase = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 3;
  const wy = Math.sin(wingPhase) * 7;
  ctx.beginPath();
  ctx.ellipse(-6, -15 + wy, 15, 7, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = C.red;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = C.ink;
  ctx.beginPath();
  ctx.arc(-16, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-22, -4);
  ctx.lineTo(-31, -11);
  ctx.moveTo(-22, 4);
  ctx.lineTo(-31, 11);
  ctx.stroke();
  ctx.restore();
}

// ---------------- 6 CINEMATIC CAMERA ACTS ----------------

function applyCamera(ctx, zoom, panX, panY, shakeX = 0, shakeY = 0) {
  ctx.translate(W / 2 + shakeX, H * 0.48 + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2 - panX, -H * 0.48 - panY);
}

function renderShot1(ctx, t) {
  // Dramatic vertical camera dive when "ayaklarının altında" is spoken!
  const diveU = easeInOutCubic((t - T_DIVE) / 0.85);
  const netU = easeOutCubic((t - T_INTERNET) / 0.75);
  const durImpact = t < 0.7 ? Math.sin(t * 28) * Math.max(0, 1 - t / 0.7) * 6 : 0;
  const zoom = lerp(1.08, 1.0, diveU);
  const panY = lerp(-155, 25, diveU);

  ctx.save();
  applyCamera(ctx, zoom, 0, panY, durImpact, 0);
  const groundY = 855;
  drawFullWorldBackdrop(ctx, t, groundY);

  drawRoots(ctx, 270, groundY, 240, 340, 0.35 + diveU * 0.65, netU);
  drawRoots(ctx, 810, groundY, 240, 340, 0.35 + diveU * 0.65, netU);

  if (netU > 0.03) {
    const p = (t * 1.15) % 1;
    drawBioFilament(ctx, [[270, 950], [410, 1055], [540, 1020], [670, 1085], [810, 965]], netU, p, C.gold, C.cyan, 6.5);
    drawBioFilament(ctx, [[215, 1040], [375, 1175], [550, 1150], [725, 1200], [860, 1055]], netU, (p + 0.38) % 1, C.cyan, C.gold, 5);
    drawBioFilament(ctx, [[310, 900], [490, 950], [645, 935], [780, 910]], netU, (p + 0.7) % 1, C.gold, C.cyan, 4.5);
    drawLabelPill(ctx, 540, 1265, 'YER ALTI İNTERNETİ', C.gold, C.ink, netU);
  }

  const sway = Math.sin(t * 1.9) * 0.03;
  drawTree(ctx, 270, groundY, 390, 122, sway, C.moss);
  drawTree(ctx, 810, groundY, 355, 112, -sway * 0.9, C.teal);
  const mPop = springPop((t - T_DIVE + 0.1) / 0.45);
  drawSquashMushroom(ctx, 540, groundY - 2, 0.78 * mPop, 0.78 * mPop);
  ctx.restore();
}

function renderShot2(ctx, t, sStart) {
  const pushU = easeOutCubic((t - sStart) / 6.5);
  const mushU = clamp((t - T_MUSHROOM) / 0.55);
  const pop = springPop(mushU);
  // Disney squash & stretch on mushroom burst
  const sx = 0.55 + pop * 0.85 + Math.sin(mushU * Math.PI) * 0.18;
  const sy = 0.55 + pop * 0.85 - Math.sin(mushU * Math.PI) * 0.16;
  const hyphU = easeOutCubic((t - T_HYPHAE) / 1.25);

  ctx.save();
  applyCamera(ctx, lerp(0.96, 1.09, pushU), 0, lerp(10, 55, pushU));
  const groundY = 820;
  drawFullWorldBackdrop(ctx, t, groundY);

  drawRoots(ctx, 220, groundY, 210, 350, 1, hyphU);
  drawRoots(ctx, 860, groundY, 210, 350, 1, hyphU);

  if (hyphU > 0.02) {
    const p = (t * 1.1) % 1;
    drawBioFilament(ctx, [[540, 845], [435, 925], [320, 965], [220, 995]], hyphU, p, C.cream, C.gold, 6.5);
    drawBioFilament(ctx, [[540, 865], [440, 1040], [315, 1120], [195, 1090]], hyphU, (p + 0.32) % 1, C.cyan, C.gold, 5.5);
    drawBioFilament(ctx, [[540, 845], [645, 925], [760, 965], [860, 995]], hyphU, (p + 0.18) % 1, C.cream, C.gold, 6.5);
    drawBioFilament(ctx, [[540, 865], [650, 1045], [775, 1125], [880, 1090]], hyphU, (p + 0.52) % 1, C.cyan, C.gold, 5.5);
    for (const [nx, ny] of [[220, 995], [195, 1090], [860, 995], [880, 1090]]) {
      const r = (10 + Math.sin(t * 8 + nx) * 2.5) * hyphU;
      ctx.save();
      ctx.fillStyle = C.cyan;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(nx, ny, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    drawLabelPill(ctx, 540, 1245, 'MİSELYUM İPLİKLERİ', C.cream, C.ink, hyphU);
  }

  // Spore shockwave ring when mushroom pops
  if (mushU > 0 && mushU < 1) {
    ctx.save();
    ctx.globalAlpha = (1 - mushU) * 0.7;
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(540, 740, 40 + mushU * 190, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawTree(ctx, 220, groundY, 325, 98, Math.sin(t * 1.5) * 0.025, C.moss);
  drawTree(ctx, 860, groundY, 325, 98, -Math.sin(t * 1.5) * 0.025, C.teal);
  drawSquashMushroom(ctx, 540, groundY - 2, sx, sy);
  ctx.restore();
}

function renderShot3(ctx, t, sStart) {
  const aslaAge = t - T_ASLA;
  const impactShake = aslaAge > 0 && aslaAge < 0.45 ? Math.sin(aslaAge * 60) * (1 - aslaAge / 0.45) * 12 : 0;
  const sugarU = easeOutCubic((t - T_SUGAR) / 0.55);
  const mineralU = easeOutCubic((t - T_MINERAL) / 0.55);

  ctx.save();
  applyCamera(ctx, 1.02 + Math.sin((t - sStart) * 0.6) * 0.02, 0, 30, impactShake, impactShake * 0.5);
  const groundY = 875;
  drawFullWorldBackdrop(ctx, t, groundY);

  // Rotating sun
  ctx.save();
  ctx.translate(185, 515);
  ctx.rotate(t * 0.7);
  ctx.strokeStyle = C.amber;
  ctx.lineWidth = 6.5;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 58, Math.sin(a) * 58);
    ctx.lineTo(Math.cos(a) * 82, Math.sin(a) * 82);
    ctx.stroke();
  }
  ctx.fillStyle = C.gold;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawRoots(ctx, 315, groundY, 230, 320, 1, 0.75);
  drawTree(ctx, 315, groundY, 395, 125, Math.sin(t * 1.7) * 0.025, C.leafBright);
  drawSquashMushroom(ctx, 745, groundY - 2, 1.42, 1.42);

  drawBioFilament(ctx, [[315, 1020], [530, 1085], [745, 995]], 1, (t * 1.1) % 1, C.gold, C.cyan, 6.5);

  // Brief punchy "BEDAVA? -> ASLA!" stamp between T_ASLA and T_SUGAR
  if (aslaAge > 0 && t < T_SUGAR + 0.4) {
    const badgeAlpha = t < T_SUGAR ? springPop(aslaAge / 0.25) : Math.max(0, 1 - (t - T_SUGAR) / 0.4);
    drawLabelPill(ctx, 645, 595, 'BEDAVA? ASLA!', C.red, '#FFFFFF', badgeAlpha);
  }

  // Golden sugar stream
  if (sugarU > 0.02) {
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.72 + i * 0.2) % 1;
      const sx = p < 0.45 ? 315 : lerp(315, 745, (p - 0.45) / 0.55);
      const sy = p < 0.45 ? lerp(615, 1020, p / 0.45) : lerp(1020, 995, (p - 0.45) / 0.55) + Math.sin((p - 0.45) * 6) * 32;
      ctx.save();
      ctx.globalAlpha = sugarU;
      ctx.fillStyle = C.gold;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    drawLabelPill(ctx, 315, 445, 'ŞEKER', C.gold, C.ink, sugarU, 'down');
  }

  // Cyan mineral diamonds rising
  if (mineralU > 0.02) {
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.72 + i * 0.2 + 0.1) % 1;
      const mx = p < 0.35 ? 745 : lerp(745, 315, (p - 0.35) / 0.65);
      const my = p < 0.35 ? lerp(1200, 1005, p / 0.35) : lerp(1005, 915, (p - 0.35) / 0.65) - Math.sin((p - 0.35) * 6) * 32;
      ctx.save();
      ctx.globalAlpha = mineralU;
      ctx.fillStyle = C.cyan;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(mx, my - 15);
      ctx.lineTo(mx + 14, my);
      ctx.lineTo(mx, my + 15);
      ctx.lineTo(mx - 14, my);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    drawLabelPill(ctx, 745, 1265, 'SU & MİNERAL', C.cyan, C.ink, mineralU, 'up');
  }
  ctx.restore();
}

function renderShot4(ctx, t) {
  const feedU = easeInOutCubic((t - T_BESIN) / 1.8);
  const bloomPop = springPop((t - T_YOLLUYOR) / 0.6);

  ctx.save();
  applyCamera(ctx, lerp(1.0, 1.07, feedU), lerp(-20, 45, feedU), 35);
  const groundY = 890;
  drawFullWorldBackdrop(ctx, t, groundY);

  // Dark shade cloud clearing as Mother Tree feeds sapling
  ctx.save();
  ctx.globalAlpha = 0.80 - feedU * 0.45;
  ctx.fillStyle = '#7C8594';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(765, 550, 48, 0, Math.PI * 2);
  ctx.arc(825, 538, 58, 0, Math.PI * 2);
  ctx.arc(885, 556, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawRoots(ctx, 255, groundY, 225, 310, 1, 0.9);
  drawRoots(ctx, 810, groundY, 130, 190, 1, feedU);

  drawBioFilament(ctx, [[255, 1030], [440, 1130], [625, 1085], [810, 1015]], 1, (t * 1.15) % 1, C.gold, C.cyan, 7);

  drawTree(ctx, 255, groundY, 455, 142, Math.sin(t * 1.3) * 0.015, C.teal);
  drawLabelPill(ctx, 255, 420, 'ANNE AĞAÇ', C.teal, '#FFFFFF', 1);

  const sapScale = lerp(0.76, 1.08, feedU);
  const droop = lerp(-0.26, 0.02, bloomPop);
  const sapColor = mixHex('#8E8F72', C.leafBright, feedU);
  const sx = 1 + Math.sin(clamp((t - T_YOLLUYOR) / 0.5) * Math.PI) * 0.14;
  const sy = 1 - Math.sin(clamp((t - T_YOLLUYOR) / 0.5) * Math.PI) * 0.12;
  drawTree(ctx, 810, groundY, 200 * sapScale, 64 * sapScale, droop, sapColor, sx, sy, feedU < 0.4);

  // Sapling energy meter bar
  const pct = Math.round(lerp(15, 100, feedU));
  ctx.save();
  ctx.fillStyle = C.cream;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(725, 622, 170, 38, 19);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pct > 55 ? C.leafBright : C.red;
  ctx.beginPath();
  ctx.roundRect(733, 630, Math.max(18, 154 * (pct / 100)), 22, 11);
  ctx.fill();
  ctx.restore();
  drawLabelPill(ctx, 810, 580, `FİDAN %${pct}`, feedU > 0.5 ? C.leafBright : C.cream, C.ink, 1);

  if (feedU > 0.02) {
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.85 + i * 0.2) % 1;
      const nx = lerp(255, 810, p);
      const ny = lerp(1030, 1015, p) + Math.sin(p * Math.PI) * 65;
      ctx.save();
      ctx.fillStyle = C.gold;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(nx, ny, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

function renderShot5(ctx, t) {
  const atkU = clamp((t - T_ATTACK) / 0.5);
  const sigU = clamp((t - T_SIGNAL) / 1.1);
  const shdPop = springPop((t - T_SHIELD) / 0.5);
  const shake = atkU > 0 && t < T_SIGNAL ? Math.sin(t * 50) * 6 : 0;

  ctx.save();
  applyCamera(ctx, lerp(1.0, 1.05, shdPop), 0, 30, shake, 0);
  const groundY = 890;
  drawFullWorldBackdrop(ctx, t, groundY);

  drawRoots(ctx, 270, groundY, 200, 300, 1, 0.5);
  drawRoots(ctx, 810, groundY, 200, 300, 1, shdPop * 0.9);

  drawTree(ctx, 270, groundY, 370, 116, Math.sin(t * 34) * 0.022 * (1 - shdPop * 0.5), '#688354');
  drawTree(ctx, 810, groundY, 370, 116, Math.sin(t * 1.5) * 0.015, C.teal);

  // 4 buzzing beetles on left tree
  for (let i = 0; i < 4; i++) {
    const bx = 165 + i * 56 + Math.sin(t * 6.5 + i * 1.8) * 16;
    const by = 510 + (i % 2) * 58 + Math.cos(t * 7 + i) * 14;
    drawBeetle(ctx, bx, by, Math.sin(t * 9 + i) * 0.22, 1.15, t * 32 + i);
  }

  // Crimson alarm waves
  if (atkU > 0.05) {
    const r = 115 + ((t * 125) % 90);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - (r - 115) / 90) * 0.8;
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(270, 565, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // High-speed crimson SOS pulse underground
  drawBioFilament(ctx, [[270, 1020], [450, 1110], [630, 1065], [810, 1015]], 1, (t * 2.2) % 1, sigU > 0 ? C.red : C.gold, C.red, 7);
  if (sigU > 0.02) {
    drawLabelPill(ctx, 540, 1255, 'TEHLİKE SİNYALİ!', C.red, '#FFFFFF', clamp(sigU * 2));
  }

  // Cyan energy dome shield + bouncing beetle
  if (shdPop > 0.02) {
    ctx.save();
    ctx.globalAlpha = 0.26 * shdPop;
    ctx.fillStyle = C.cyan;
    ctx.beginPath();
    ctx.arc(810, 690, 205 * shdPop, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.95 * shdPop;
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 7;
    ctx.setLineDash([20, 12]);
    ctx.lineDashOffset = -t * 45;
    ctx.stroke();
    ctx.restore();

    const bc = (t * 1.1) % 1;
    const hitX = 595;
    const bx = bc < 0.45 ? lerp(410, hitX, bc / 0.45) : lerp(hitX, 430, (bc - 0.45) / 0.55);
    const by = 635 - Math.sin(bc * Math.PI) * 45;
    drawBeetle(ctx, bx, by, bc < 0.45 ? Math.PI : -0.45 - (bc - 0.45) * 4, 1.15, t * 34);
    drawLabelPill(ctx, 810, 445, 'SAVUNMA KALKANI', C.cyan, C.ink, shdPop);
  }
  ctx.restore();
}

function renderShot6(ctx, t, sStart) {
  const outU = easeInOutCubic((t - sStart) / 4.5);
  const canliU = easeOutCubic((t - T_CANLI) / 0.8);

  ctx.save();
  applyCamera(ctx, lerp(1.10, 0.90, outU), 0, lerp(10, 50, outU));
  const groundY = 875;
  drawFullWorldBackdrop(ctx, t, groundY);

  const treeXs = [130, 270, 405, 540, 675, 810, 950];
  const treeHs = [235, 295, 355, 405, 340, 290, 240];
  const treeColors = [C.teal, C.moss, C.leafBright, C.teal, C.moss, C.leafBright, C.teal];

  for (let i = 0; i < treeXs.length; i++) {
    drawRoots(ctx, treeXs[i], groundY, 130, 240, 1, 0.92);
  }

  const p = (t * 0.95) % 1;
  drawBioFilament(ctx, [[130, 985], [335, 1065], [540, 1005], [745, 1075], [950, 985]], 1, p, C.gold, C.cyan, 7);
  drawBioFilament(ctx, [[130, 1070], [330, 1175], [540, 1145], [750, 1185], [950, 1065]], 1, (p + 0.35) % 1, C.cyan, C.gold, 5.5);
  drawBioFilament(ctx, [[270, 945], [540, 920], [810, 955]], 1, (p + 0.65) % 1, C.gold, C.cyan, 5);

  for (let i = 0; i < treeXs.length; i++) {
    drawTree(ctx, treeXs[i], groundY, treeHs[i], treeHs[i] * 0.31, Math.sin(t * 1.4 + i) * 0.018, treeColors[i]);
  }
  drawSquashMushroom(ctx, 470, groundY - 2, 0.82, 0.82);
  drawSquashMushroom(ctx, 615, groundY - 2, 0.90, 0.90);

  drawLabelPill(ctx, 540, 1265, 'TEK BİR DEV ORGANİZMA', C.gold, C.ink, 0.55 + canliU * 0.45);
  ctx.restore();
}

// ---------------- VIRAL KINETIC CAPTIONS ----------------

function drawViralCaptions(ctx, t) {
  const gi = CAPTION_GROUPS.findIndex((g, i) => {
    const gStart = words[g.lines[0][0]]?.start ?? 0;
    const nextIdx = CAPTION_GROUPS[i + 1]?.lines?.[0]?.[0];
    const gEnd = i === CAPTION_GROUPS.length - 1 ? DURATION : (words[nextIdx]?.start ?? DURATION) - 0.012;
    return t >= gStart && t < gEnd;
  });
  if (gi < 0) return;
  const grp = CAPTION_GROUPS[gi];
  const cardStart = words[grp.lines[0][0]]?.start ?? 0;

  let baseFont = grp.big ? 96 : 58;
  ctx.save();
  const isKeyW = wi => wi === grp.key;
  for (; baseFont >= 38; baseFont -= 2) {
    ctx.font = `800 ${baseFont}px "PoppinsExtraBold", "NotoSans", sans-serif`;
    const maxLineW = Math.max(...grp.lines.map(li => {
      const sp = baseFont * 0.42;
      return li.reduce((sum, wi) => {
        const sc = isKeyW(wi) && grp.bigKey ? 1.24 : 1.05;
        return sum + ctx.measureText(displayWord(wi)).width * sc + (isKeyW(wi) ? 38 : 0);
      }, 0) + Math.max(0, li.length - 1) * sp;
    }));
    if (maxLineW <= 930) break;
  }

  const lineH = Math.round(baseFont * 1.38);
  const baseY = grp.lines.length === 1 ? 225 : 185;
  const spaceW = baseFont * 0.42;
  ctx.font = `800 ${baseFont}px "PoppinsExtraBold", "NotoSans", sans-serif`;
  ctx.textBaseline = 'middle';

  grp.lines.forEach((lineIndices, li) => {
    const cy = baseY + li * lineH;
    const widths = lineIndices.map(wi => ctx.measureText(displayWord(wi)).width);
    const totalW = widths.reduce((sum, w, idx) => sum + w + (isKeyW(lineIndices[idx]) ? 38 : 0), 0) + Math.max(0, widths.length - 1) * spaceW;
    let cx = W / 2 - totalW / 2;

    lineIndices.forEach((wi, pos) => {
      const wObj = words[wi];
      if (!wObj) return;
      const txt = displayWord(wi);
      const wW = widths[pos];
      const key = isKeyW(wi);
      if (key) cx += 19;

      const u = clamp((t - wObj.start) / 0.16);
      const active = t >= wObj.start;
      const pop = active ? springPop(u) : 0;
      const scale = active ? lerp(0.84, key ? (grp.bigKey ? 1.20 : 1.08) : 1.03, pop) : 0.96;
      const yLift = active ? (1 - easeOutCubic(u)) * 11 : (1 - easeOutCubic(clamp((t - cardStart) / 0.12))) * 7;

      const wordCx = cx + wW / 2;
      const wordCy = cy + yLift;

      ctx.save();
      ctx.translate(wordCx, wordCy);
      ctx.scale(scale, scale);

      if (key && active) {
        ctx.save();
        ctx.fillStyle = C.red;
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.roundRect(-wW / 2 - 15, -baseFont * 0.58, wW + 30, baseFont * 1.16, 14);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Crisp dark stroke + shadow without bleeding into neighboring words
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = Math.max(9, baseFont * 0.16);
      ctx.textAlign = 'center';
      ctx.strokeText(txt, 0, 0);

      ctx.fillStyle = !active ? 'rgba(255,255,255,0.65)' : key ? '#FFFFFF' : C.gold;
      if (active && !key && t > wObj.end + 0.15) ctx.fillStyle = '#FFFFFF';
      ctx.fillText(txt, 0, 0);
      ctx.restore();

      cx += wW + (key ? 19 : 0) + spaceW;
    });
  });
  ctx.restore();
}

// ---------------- OWL PRESENTER & BADGE ----------------

function drawOwlPresenter(ctx, t, frameIdx) {
  const level = speechLevels[Math.min(frameIdx, speechLevels.length - 1)] || 0;
  const blinkMod = t % 3.1;
  const isBlinking = level < 0.14 && blinkMod > 2.95;

  let sprite = owlSprites.closed;
  if (isBlinking) sprite = owlSprites.blink;
  else if (level >= 0.32) sprite = owlSprites.open;
  else if (level >= 0.13) sprite = owlSprites.mid;

  // Disney squash & stretch driven by speech energy
  const bob = Math.sin(t * 3.0) * 4.5 - level * 8;
  const tilt = Math.sin(t * 3.8) * (0.018 + level * 0.032);
  const sx = 1 - level * 0.035;
  const sy = 1 + level * 0.05;

  const targetH = 425;
  const targetW = (sprite.width / sprite.height) * targetH;
  const cx = 790;
  const bottomY = 1875 + bob;

  ctx.save();
  // Soft luminous editorial halo behind owl so it stands out cleanly over deep indigo soil
  const halo = ctx.createRadialGradient(cx, bottomY - targetH * 0.48, 30, cx, bottomY - targetH * 0.48, 250);
  halo.addColorStop(0, 'rgba(250, 244, 230, 0.38)');
  halo.addColorStop(1, 'rgba(250, 244, 230, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, bottomY - targetH * 0.48, 250, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(cx, bottomY);
  ctx.rotate(tilt);
  ctx.scale(sx, sy);
  ctx.drawImage(sprite, -targetW / 2, -targetH, targetW, targetH);
  ctx.restore();
}

function drawBottomBadge(ctx, t, activeShotIdx) {
  const badge = SHOT_BADGES[activeShotIdx] || SHOT_BADGES[0];
  const progress = clamp(t / DURATION);

  ctx.save();
  ctx.fillStyle = 'rgba(250, 244, 230, 0.94)';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.roundRect(68, 1715, 470, 108, 22);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = C.teal;
  ctx.beginPath();
  ctx.roundRect(86, 1733, 94, 42, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px "PoppinsBold", "NotoSans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(`0${badge.shot} / 06`, 133, 1755);

  ctx.fillStyle = C.ink;
  ctx.font = '700 27px "PoppinsBold", "NotoSans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(badge.title, 196, 1755);

  ctx.fillStyle = '#D7CFC2';
  ctx.beginPath();
  ctx.roundRect(86, 1794, 434, 10, 5);
  ctx.fill();
  ctx.fillStyle = C.red;
  ctx.beginPath();
  ctx.roundRect(86, 1794, Math.max(10, 434 * progress), 10, 5);
  ctx.fill();
  ctx.restore();
}

function getShotIndex(t) {
  for (let i = 0; i < timings.shots.length; i++) {
    if (t < timings.shots[i].end) return i;
  }
  return timings.shots.length - 1;
}

const SCENE_FNS = [renderShot1, renderShot2, renderShot3, renderShot4, renderShot5, renderShot6];

// ---------------- RENDER & PIPE TO FFMPEG ----------------
const silentMp4 = path.join(DIR, '_silent.mp4');
const finalMp4 = path.join(DIR, 'final.mp4');

const ff = spawn('ffmpeg', [
  '-y', '-v', 'error',
  '-f', 'rawvideo',
  '-pix_fmt', 'rgba',
  '-s', `${W}x${H}`,
  '-r', String(FPS),
  '-i', 'pipe:0',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '17',
  '-pix_fmt', 'yuv420p',
  silentMp4,
], { stdio: ['pipe', 'inherit', 'inherit'] });

const ffExit = new Promise((resolve, reject) => {
  ff.on('error', reject);
  ff.on('close', code => code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`)));
});

const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');

for (let f = 0; f < TOTAL_FRAMES; f++) {
  const t = f / FPS;
  const si = getShotIndex(t);
  const shotStart = timings.shots[si].start;
  const transU = si > 0 ? clamp((t - shotStart) / 0.22) : 1;

  if (transU < 1 && si > 0) {
    ctx.save();
    ctx.globalAlpha = 1 - easeOutCubic(transU);
    SCENE_FNS[si - 1](ctx, t, timings.shots[si - 1].start);
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha = easeOutCubic(transU);
  SCENE_FNS[si](ctx, t, shotStart);
  ctx.restore();

  drawViralCaptions(ctx, t);
  drawBottomBadge(ctx, t, si);
  drawOwlPresenter(ctx, t, f);

  const rawBuf = canvas.data();
  if (!ff.stdin.write(rawBuf)) {
    await once(ff.stdin, 'drain');
  }
}

ff.stdin.end();
await ffExit;

muxVideoAndAudio(silentMp4, path.join(DIR, 'audio/final_mix.wav'), finalMp4);
fs.unlinkSync(silentMp4);

console.log(JSON.stringify({ finalMp4, width: W, height: H, fps: FPS, frames: TOTAL_FRAMES, duration: DURATION }));
