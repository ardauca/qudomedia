#!/usr/bin/env node
/**
 * v3 High-Craft 9:16 (1080x1920 @ 30fps) Renderer:
 * - Zero BGM (dry Chatterbox expressive Turkish voice + synced SFX only)
 * - Sleek 6-segment top story progress bar (replaces bulky bottom-left badge)
 * - Unobstructed upper/mid bioluminescent stage
 * - Lower-third viral kinetic Turkish captions (PoppinsExtraBold, spacious stroke)
 * - Articulated 2-bone IK Qudo Owl Presenter gesturing dynamically with both arms + magnifying glass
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
const RIG_DIR = path.join(ROOT, 'mascots/main/rig');

const W = 1080;
const H = 1920;
const FPS = 30;

GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/fonts/Poppins-ExtraBold.ttf'), 'PoppinsExtraBold');
GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/fonts/Poppins-Bold.ttf'), 'PoppinsBold');

const timings = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/timings.json'), 'utf8'));
const words = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/words.json'), 'utf8'));
const rigMeta = JSON.parse(fs.readFileSync(path.join(RIG_DIR, 'rig.json'), 'utf8'));

const DURATION = timings.duration;
const TOTAL_FRAMES = Math.ceil(DURATION * FPS);

const torsoSprites = {
  closed: await loadImage(path.join(RIG_DIR, 'torso_closed.png')),
  mid: await loadImage(path.join(RIG_DIR, 'torso_mid.png')),
  open: await loadImage(path.join(RIG_DIR, 'torso_open.png')),
  blink: await loadImage(path.join(RIG_DIR, 'torso_blink.png')),
};

const C = {
  ink: '#141218',
  owlInk: rigMeta.colors.ink,
  sleeveCream: rigMeta.colors.sleeveCream,
  sleeveShade: rigMeta.colors.sleeveShade,
  featherBrown: rigMeta.colors.featherBrown,
  brass: rigMeta.colors.brass,
  lens: rigMeta.colors.lens,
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

// All 107 words (indices 0..106) chunked cleanly for lower-third kinetic captions
const CAPTION_GROUPS = [
  { lines: [[0, 1, 2]], key: 0, big: true },
  { lines: [[3, 4], [5, 6, 7, 8]], key: 6 },
  { lines: [[9, 10, 11, 12], [13, 14, 15, 16, 17]], key: 15 },
  { lines: [[18, 19, 20, 21], [22, 23, 24]], key: 24 },
  { lines: [[25, 26, 27, 28], [29, 30, 31, 32]], key: 30 },
  { lines: [[33, 34, 35, 36, 37], [38, 39, 40]], key: 40, bigKey: true },
  { lines: [[41, 42, 43], [44, 45]], key: 44 },
  { lines: [[46, 47, 48], [49, 50, 51, 52]], key: 51 },
  { lines: [[53, 54, 55], [56, 57]], key: 55 },
  { lines: [[58, 59, 60, 61], [62, 63]], key: 62 },
  { lines: [[64, 65, 66, 67], [68, 69, 70]], key: 69 },
  { lines: [[71, 72], [73, 74]], key: 74 },
  { lines: [[75, 76, 77], [78, 79]], key: 77 },
  { lines: [[80, 81, 82, 83], [84, 85, 86]], key: 85 },
  { lines: [[87, 88, 89, 90], [91, 92]], key: 88 },
  { lines: [[93, 94, 95], [96, 97, 98]], key: 97 },
  { lines: [[99, 100, 101, 102], [103, 104, 105, 106]], key: 103 },
];

const DISPLAY_SUFFIX = { 2: '!', 8: '?', 17: '!', 24: '!', 37: '?', 40: '!', 52: '!', 57: '!', 79: '!', 86: '!', 106: '!' };
const displayWord = idx => (words[idx]?.word || '') + (DISPLAY_SUFFIX[idx] || '');

// Key word timestamps
const T_DUR = wordAt('dur', 0, 0.15);
const T_DIVE = wordAt('ayaklarının', 0, 6.21);
const T_INTERNET = wordAt('internet', 0, 7.71);
const T_MUSHROOM = wordAt('mantarlar', 0, 10.95);
const T_HYPHAE = wordAt('ipliği', 0, 13.76);
const T_HAYIR = wordAt('hayır', 0, 19.00);
const T_SUGAR = wordAt('şekeri', 0, 21.42);
const T_MINERAL = wordAt('mineral', 0, 23.66);
const T_BESIN = wordAt('besin', 0, 32.29);
const T_YOLLUYOR = wordAt('yolluyor', 0, 32.71);
const T_ATTACK = wordAt('saldırdığında', 0, 34.54);
const T_SIGNAL = wordAt('sinyali', 0, 36.24);
const T_SHIELD = wordAt('kalkanını', 0, 40.24);
const T_CANLI = wordAt('canlıdan', 0, 45.30);

const det = seed => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---------------- STAGE BACKDROP & CAMERA ----------------

function drawFullWorldBackdrop(ctx, t, groundY) {
  const skyG = ctx.createLinearGradient(0, -600, 0, groundY);
  skyG.addColorStop(0, C.skyTop);
  skyG.addColorStop(1, C.skyBot);
  ctx.fillStyle = skyG;
  ctx.fillRect(-300, -700, W + 600, groundY + 700);

  // Rotating golden god rays
  ctx.save();
  ctx.translate(160, 150);
  ctx.rotate(Math.sin(t * 0.25) * 0.05);
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate(0.25 + i * 0.22);
    const rg = ctx.createLinearGradient(0, 0, 0, 1050);
    rg.addColorStop(0, 'rgba(255, 225, 140, 0.24)');
    rg.addColorStop(1, 'rgba(255, 225, 140, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(-45, 0);
    ctx.lineTo(45, 0);
    ctx.lineTo(150, 1050);
    ctx.lineTo(-150, 1050);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Parallax hills
  ctx.save();
  ctx.fillStyle = 'rgba(130, 165, 145, 0.28)';
  ctx.beginPath();
  ctx.moveTo(-300, groundY);
  for (let x = -300; x <= W + 300; x += 120) ctx.lineTo(x, groundY - 90 - Math.sin(x * 0.008) * 40);
  ctx.lineTo(W + 300, groundY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(95, 138, 115, 0.25)';
  ctx.beginPath();
  ctx.moveTo(-300, groundY);
  for (let x = -300; x <= W + 300; x += 90) ctx.lineTo(x, groundY - 48 - Math.cos(x * 0.011 + 1.2) * 26);
  ctx.lineTo(W + 300, groundY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Floating sunlit pollen
  ctx.save();
  for (let i = 0; i < 18; i++) {
    const px = ((det(i * 3) * 1200 + t * (16 + det(i) * 18)) % (W + 200)) - 100;
    const py = groundY - 40 - (det(i * 7) * 460 + Math.sin(t * 1.3 + i) * 20);
    ctx.globalAlpha = 0.35 + Math.sin(t * 2.5 + i) * 0.2;
    ctx.fillStyle = C.gold;
    ctx.beginPath();
    ctx.arc(px, py, 2.5 + det(i * 11) * 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Deep bioluminescent earth extending seamlessly down behind lower captions & owl
  const earthG = ctx.createLinearGradient(0, groundY, 0, H + 500);
  earthG.addColorStop(0, C.earthTop);
  earthG.addColorStop(0.32, C.earthMid);
  earthG.addColorStop(1, C.earthDeep);
  ctx.fillStyle = earthG;
  ctx.fillRect(-300, groundY, W + 600, H - groundY + 700);

  // Underground micro-spores
  ctx.save();
  for (let i = 0; i < 28; i++) {
    const sx = det(i * 13 + 5) * (W + 200) - 100;
    const sy = groundY + 60 + det(i * 17 + 2) * 1050 + Math.sin(t * 1.1 + i) * 10;
    ctx.globalAlpha = 0.20 + Math.sin(t * 3 + i * 1.7) * 0.16;
    ctx.fillStyle = i % 2 === 0 ? C.cyan : C.gold;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.8 + det(i * 19) * 3.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Grass line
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

function drawTree(ctx, x, groundY, h, canopyR, sway = 0, tint = C.moss, squashX = 1, squashY = 1, dimmed = false) {
  ctx.save();
  ctx.translate(x, groundY);
  ctx.rotate(sway);
  ctx.scale(squashX, squashY);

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

  ctx.globalAlpha = 0.24 * progress;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = width * 4.2;
  trace();
  ctx.stroke();

  ctx.globalAlpha = 0.48 * progress;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = width * 2.0;
  trace();
  ctx.stroke();

  ctx.globalAlpha = 0.95 * progress;
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = width;
  trace();
  ctx.stroke();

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
  ctx.fillStyle = C.cream;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.quadraticCurveTo(-18, -62, -14, -92);
  ctx.lineTo(14, -92);
  ctx.quadraticCurveTo(18, -62, 22, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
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
  ctx.font = '700 28px "PoppinsBold", sans-serif';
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

// ---------------- 6 UNOBSTRUCTED UPPER/MID SCENES (y ~ 80..1180) ----------------

function applyCamera(ctx, zoom, panX, panY, shakeX = 0, shakeY = 0) {
  ctx.translate(W / 2 + shakeX, 640 + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2 - panX, -640 - panY);
}

function renderShot1(ctx, t) {
  const diveU = easeInOutCubic((t - T_DIVE) / 0.85);
  const netU = easeOutCubic((t - T_INTERNET) / 0.75);
  const durImpact = t < 0.7 ? Math.sin(t * 28) * Math.max(0, 1 - t / 0.7) * 6 : 0;
  const zoom = lerp(1.08, 1.0, diveU);
  const panY = lerp(-135, 35, diveU);

  ctx.save();
  applyCamera(ctx, zoom, 0, panY, durImpact, 0);
  const groundY = 690;
  drawFullWorldBackdrop(ctx, t, groundY);

  drawRoots(ctx, 270, groundY, 235, 330, 0.35 + diveU * 0.65, netU);
  drawRoots(ctx, 810, groundY, 235, 330, 0.35 + diveU * 0.65, netU);

  if (netU > 0.03) {
    const p = (t * 1.15) % 1;
    drawBioFilament(ctx, [[270, 815], [410, 915], [540, 880], [670, 945], [810, 830]], netU, p, C.gold, C.cyan, 6.5);
    drawBioFilament(ctx, [[215, 905], [375, 1030], [550, 1005], [725, 1055], [860, 915]], netU, (p + 0.38) % 1, C.cyan, C.gold, 5);
    drawBioFilament(ctx, [[310, 765], [490, 815], [645, 800], [780, 775]], netU, (p + 0.7) % 1, C.gold, C.cyan, 4.5);
    drawLabelPill(ctx, 540, 1110, 'YER ALTI İNTERNETİ', C.gold, C.ink, netU);
  }

  const sway = Math.sin(t * 1.9) * 0.03;
  drawTree(ctx, 270, groundY, 415, 130, sway, C.moss);
  drawTree(ctx, 810, groundY, 375, 118, -sway * 0.9, C.teal);
  const mPop = springPop((t - T_DIVE + 0.1) / 0.45);
  drawSquashMushroom(ctx, 540, groundY - 2, 0.80 * mPop, 0.80 * mPop);
  ctx.restore();
}

function renderShot2(ctx, t, sStart) {
  const pushU = easeOutCubic((t - sStart) / 6.5);
  const mushU = clamp((t - T_MUSHROOM) / 0.55);
  const pop = springPop(mushU);
  const sx = 0.55 + pop * 0.85 + Math.sin(mushU * Math.PI) * 0.18;
  const sy = 0.55 + pop * 0.85 - Math.sin(mushU * Math.PI) * 0.16;
  const hyphU = easeOutCubic((t - T_HYPHAE) / 1.25);

  ctx.save();
  applyCamera(ctx, lerp(0.97, 1.07, pushU), 0, lerp(10, 45, pushU));
  const groundY = 690;
  drawFullWorldBackdrop(ctx, t, groundY);

  drawRoots(ctx, 220, groundY, 210, 340, 1, hyphU);
  drawRoots(ctx, 860, groundY, 210, 340, 1, hyphU);

  if (hyphU > 0.02) {
    const p = (t * 1.1) % 1;
    drawBioFilament(ctx, [[540, 715], [435, 795], [320, 835], [220, 865]], hyphU, p, C.cream, C.gold, 6.5);
    drawBioFilament(ctx, [[540, 735], [440, 910], [315, 990], [195, 960]], hyphU, (p + 0.32) % 1, C.cyan, C.gold, 5.5);
    drawBioFilament(ctx, [[540, 715], [645, 795], [760, 835], [860, 865]], hyphU, (p + 0.18) % 1, C.cream, C.gold, 6.5);
    drawBioFilament(ctx, [[540, 735], [650, 915], [775, 995], [880, 960]], hyphU, (p + 0.52) % 1, C.cyan, C.gold, 5.5);
    for (const [nx, ny] of [[220, 865], [195, 960], [860, 865], [880, 960]]) {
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
    drawLabelPill(ctx, 540, 1095, 'MİSELYUM İPLİKLERİ', C.cream, C.ink, hyphU);
  }

  if (mushU > 0 && mushU < 1) {
    ctx.save();
    ctx.globalAlpha = (1 - mushU) * 0.7;
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(540, 610, 40 + mushU * 190, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawTree(ctx, 220, groundY, 355, 105, Math.sin(t * 1.5) * 0.025, C.moss);
  drawTree(ctx, 860, groundY, 355, 105, -Math.sin(t * 1.5) * 0.025, C.teal);
  drawSquashMushroom(ctx, 540, groundY - 2, sx, sy);
  ctx.restore();
}

function renderShot3(ctx, t, sStart) {
  const hayirAge = t - T_HAYIR;
  const impactShake = hayirAge > 0 && hayirAge < 0.45 ? Math.sin(hayirAge * 60) * (1 - hayirAge / 0.45) * 11 : 0;
  const sugarU = easeOutCubic((t - T_SUGAR) / 0.55);
  const mineralU = easeOutCubic((t - T_MINERAL) / 0.55);

  ctx.save();
  applyCamera(ctx, 1.02 + Math.sin((t - sStart) * 0.6) * 0.02, 0, 20, impactShake, impactShake * 0.5);
  const groundY = 720;
  drawFullWorldBackdrop(ctx, t, groundY);

  // Rotating sun
  ctx.save();
  ctx.translate(185, 340);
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
  drawTree(ctx, 315, groundY, 420, 132, Math.sin(t * 1.7) * 0.025, C.leafBright);
  drawSquashMushroom(ctx, 745, groundY - 2, 1.45, 1.45);

  drawBioFilament(ctx, [[315, 865], [530, 930], [745, 840]], 1, (t * 1.1) % 1, C.gold, C.cyan, 6.5);

  if (hayirAge > 0 && t < T_SUGAR + 0.4) {
    const badgeAlpha = t < T_SUGAR ? springPop(hayirAge / 0.25) : Math.max(0, 1 - (t - T_SUGAR) / 0.4);
    drawLabelPill(ctx, 645, 440, 'BEDAVA? HAYIR!', C.red, '#FFFFFF', badgeAlpha);
  }

  if (sugarU > 0.02) {
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.72 + i * 0.2) % 1;
      const sx = p < 0.45 ? 315 : lerp(315, 745, (p - 0.45) / 0.55);
      const sy = p < 0.45 ? lerp(460, 865, p / 0.45) : lerp(865, 840, (p - 0.45) / 0.55) + Math.sin((p - 0.45) * 6) * 32;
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
    drawLabelPill(ctx, 315, 255, 'ŞEKER', C.gold, C.ink, sugarU, 'down');
  }

  if (mineralU > 0.02) {
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.72 + i * 0.2 + 0.1) % 1;
      const mx = p < 0.35 ? 745 : lerp(745, 315, (p - 0.35) / 0.65);
      const my = p < 0.35 ? lerp(1045, 850, p / 0.35) : lerp(850, 760, (p - 0.35) / 0.65) - Math.sin((p - 0.35) * 6) * 32;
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
    drawLabelPill(ctx, 745, 1110, 'SU & MİNERAL', C.cyan, C.ink, mineralU, 'up');
  }
  ctx.restore();
}

function renderShot4(ctx, t) {
  const feedU = easeInOutCubic((t - T_BESIN) / 1.8);
  const bloomPop = springPop((t - T_YOLLUYOR) / 0.6);

  ctx.save();
  applyCamera(ctx, lerp(1.0, 1.06, feedU), lerp(-20, 40, feedU), 25);
  const groundY = 735;
  drawFullWorldBackdrop(ctx, t, groundY);

  ctx.save();
  ctx.globalAlpha = 0.80 - feedU * 0.45;
  ctx.fillStyle = '#7C8594';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(765, 395, 48, 0, Math.PI * 2);
  ctx.arc(825, 383, 58, 0, Math.PI * 2);
  ctx.arc(885, 401, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawRoots(ctx, 255, groundY, 225, 310, 1, 0.9);
  drawRoots(ctx, 810, groundY, 130, 190, 1, feedU);

  drawBioFilament(ctx, [[255, 875], [440, 975], [625, 930], [810, 860]], 1, (t * 1.15) % 1, C.gold, C.cyan, 7);

  drawTree(ctx, 255, groundY, 475, 148, Math.sin(t * 1.3) * 0.015, C.teal);
  drawLabelPill(ctx, 255, 225, 'ANNE AĞAÇ', C.teal, '#FFFFFF', 1);

  const sapScale = lerp(0.76, 1.10, feedU);
  const droop = lerp(-0.26, 0.02, bloomPop);
  const sapColor = mixHex('#8E8F72', C.leafBright, feedU);
  const sx = 1 + Math.sin(clamp((t - T_YOLLUYOR) / 0.5) * Math.PI) * 0.14;
  const sy = 1 - Math.sin(clamp((t - T_YOLLUYOR) / 0.5) * Math.PI) * 0.12;
  drawTree(ctx, 810, groundY, 205 * sapScale, 66 * sapScale, droop, sapColor, sx, sy, feedU < 0.4);

  const pct = Math.round(lerp(15, 100, feedU));
  ctx.save();
  ctx.fillStyle = C.cream;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(725, 467, 170, 38, 19);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pct > 55 ? C.leafBright : C.red;
  ctx.beginPath();
  ctx.roundRect(733, 475, Math.max(18, 154 * (pct / 100)), 22, 11);
  ctx.fill();
  ctx.restore();
  drawLabelPill(ctx, 810, 425, `FİDAN %${pct}`, feedU > 0.5 ? C.leafBright : C.cream, C.ink, 1);

  if (feedU > 0.02) {
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.85 + i * 0.2) % 1;
      const nx = lerp(255, 810, p);
      const ny = lerp(875, 860, p) + Math.sin(p * Math.PI) * 65;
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
  applyCamera(ctx, lerp(1.0, 1.05, shdPop), 0, 20, shake, 0);
  const groundY = 735;
  drawFullWorldBackdrop(ctx, t, groundY);

  drawRoots(ctx, 270, groundY, 200, 300, 1, 0.5);
  drawRoots(ctx, 810, groundY, 200, 300, 1, shdPop * 0.9);

  drawTree(ctx, 270, groundY, 395, 122, Math.sin(t * 34) * 0.022 * (1 - shdPop * 0.5), '#688354');
  drawTree(ctx, 810, groundY, 395, 122, Math.sin(t * 1.5) * 0.015, C.teal);

  for (let i = 0; i < 4; i++) {
    const bx = 165 + i * 56 + Math.sin(t * 6.5 + i * 1.8) * 16;
    const by = 345 + (i % 2) * 58 + Math.cos(t * 7 + i) * 14;
    drawBeetle(ctx, bx, by, Math.sin(t * 9 + i) * 0.22, 1.18, t * 32 + i);
  }

  if (atkU > 0.05) {
    const r = 120 + ((t * 125) % 90);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - (r - 120) / 90) * 0.8;
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(270, 405, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawBioFilament(ctx, [[270, 865], [450, 955], [630, 910], [810, 860]], 1, (t * 2.2) % 1, sigU > 0 ? C.red : C.gold, C.red, 7);
  if (sigU > 0.02) {
    drawLabelPill(ctx, 540, 1095, 'TEHLİKE SİNYALİ!', C.red, '#FFFFFF', clamp(sigU * 2));
  }

  if (shdPop > 0.02) {
    ctx.save();
    ctx.globalAlpha = 0.26 * shdPop;
    ctx.fillStyle = C.cyan;
    ctx.beginPath();
    ctx.arc(810, 525, 215 * shdPop, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.95 * shdPop;
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 7;
    ctx.setLineDash([20, 12]);
    ctx.lineDashOffset = -t * 45;
    ctx.stroke();
    ctx.restore();

    const bc = (t * 1.1) % 1;
    const hitX = 590;
    const bx = bc < 0.45 ? lerp(410, hitX, bc / 0.45) : lerp(hitX, 430, (bc - 0.45) / 0.55);
    const by = 475 - Math.sin(bc * Math.PI) * 45;
    drawBeetle(ctx, bx, by, bc < 0.45 ? Math.PI : -0.45 - (bc - 0.45) * 4, 1.18, t * 34);
    drawLabelPill(ctx, 810, 260, 'SAVUNMA KALKANI', C.cyan, C.ink, shdPop);
  }
  ctx.restore();
}

function renderShot6(ctx, t, sStart) {
  const outU = easeInOutCubic((t - sStart) / 4.5);
  const canliU = easeOutCubic((t - T_CANLI) / 0.8);

  ctx.save();
  applyCamera(ctx, lerp(1.08, 0.90, outU), 0, lerp(10, 40, outU));
  const groundY = 720;
  drawFullWorldBackdrop(ctx, t, groundY);

  const treeXs = [130, 270, 405, 540, 675, 810, 950];
  const treeHs = [255, 315, 375, 425, 360, 310, 260];
  const treeColors = [C.teal, C.moss, C.leafBright, C.teal, C.moss, C.leafBright, C.teal];

  for (let i = 0; i < treeXs.length; i++) drawRoots(ctx, treeXs[i], groundY, 130, 240, 1, 0.92);

  const p = (t * 0.95) % 1;
  drawBioFilament(ctx, [[130, 830], [335, 910], [540, 850], [745, 920], [950, 830]], 1, p, C.gold, C.cyan, 7);
  drawBioFilament(ctx, [[130, 915], [330, 1020], [540, 990], [750, 1030], [950, 910]], 1, (p + 0.35) % 1, C.cyan, C.gold, 5.5);
  drawBioFilament(ctx, [[270, 790], [540, 765], [810, 800]], 1, (p + 0.65) % 1, C.gold, C.cyan, 5);

  for (let i = 0; i < treeXs.length; i++) {
    drawTree(ctx, treeXs[i], groundY, treeHs[i], treeHs[i] * 0.31, Math.sin(t * 1.4 + i) * 0.018, treeColors[i]);
  }
  drawSquashMushroom(ctx, 470, groundY - 2, 0.84, 0.84);
  drawSquashMushroom(ctx, 615, groundY - 2, 0.92, 0.92);

  drawLabelPill(ctx, 540, 1110, 'TEK BİR DEV ORGANİZMA', C.gold, C.ink, 0.55 + canliU * 0.45);
  ctx.restore();
}

// ---------------- SLEEK TOP STORY PROGRESS BAR ----------------

function drawTopProgressBar(ctx, t, activeShotIdx) {
  const segCount = timings.shots.length;
  const totalW = 940;
  const gap = 12;
  const segW = (totalW - gap * (segCount - 1)) / segCount;
  const startX = (W - totalW) / 2;
  const y = 44;
  const h = 9;

  ctx.save();
  for (let i = 0; i < segCount; i++) {
    const sx = startX + i * (segW + gap);
    const sh = timings.shots[i];
    const fillU = i < activeShotIdx ? 1 : i > activeShotIdx ? 0 : clamp((t - sh.start) / Math.max(0.1, sh.end - sh.start));

    // Glass track
    ctx.fillStyle = 'rgba(20, 18, 24, 0.24)';
    ctx.beginPath();
    ctx.roundRect(sx, y, segW, h, 4.5);
    ctx.fill();

    if (fillU > 0.005) {
      ctx.fillStyle = i < activeShotIdx ? C.gold : C.cyan;
      ctx.beginPath();
      ctx.roundRect(sx, y, Math.max(8, segW * fillU), h, 4.5);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------- LOWER-THIRD VIRAL CAPTIONS (y ~ 1235..1385) ----------------

function drawLowerCaptions(ctx, t) {
  const gi = CAPTION_GROUPS.findIndex((g, i) => {
    const gStart = words[g.lines[0][0]]?.start ?? 0;
    const nextIdx = CAPTION_GROUPS[i + 1]?.lines?.[0]?.[0];
    const gEnd = i === CAPTION_GROUPS.length - 1 ? DURATION : (words[nextIdx]?.start ?? DURATION) - 0.012;
    return t >= gStart && t < gEnd;
  });
  if (gi < 0) return;
  const grp = CAPTION_GROUPS[gi];
  const cardStart = words[grp.lines[0][0]]?.start ?? 0;

  let baseFont = grp.big ? 68 : 54;
  ctx.save();
  const isKeyW = wi => wi === grp.key;
  for (; baseFont >= 36; baseFont -= 2) {
    ctx.font = `800 ${baseFont}px "PoppinsExtraBold", sans-serif`;
    const maxLineW = Math.max(...grp.lines.map(li => {
      const sp = baseFont * 0.42;
      return li.reduce((sum, wi) => {
        const sc = isKeyW(wi) && grp.bigKey ? 1.20 : 1.05;
        return sum + ctx.measureText(displayWord(wi)).width * sc + (isKeyW(wi) ? 36 : 0);
      }, 0) + Math.max(0, li.length - 1) * sp;
    }));
    if (maxLineW <= 940) break;
  }

  const lineH = Math.round(baseFont * 1.36);
  const baseY = grp.lines.length === 1 ? 1310 : 1272;
  const spaceW = baseFont * 0.42;
  ctx.font = `800 ${baseFont}px "PoppinsExtraBold", sans-serif`;
  ctx.textBaseline = 'middle';

  grp.lines.forEach((lineIndices, li) => {
    const cy = baseY + li * lineH;
    const widths = lineIndices.map(wi => ctx.measureText(displayWord(wi)).width);
    const totalW = widths.reduce((sum, w, idx) => sum + w + (isKeyW(lineIndices[idx]) ? 36 : 0), 0) + Math.max(0, widths.length - 1) * spaceW;
    let cx = W / 2 - totalW / 2;

    lineIndices.forEach((wi, pos) => {
      const wObj = words[wi];
      if (!wObj) return;
      const txt = displayWord(wi);
      const wW = widths[pos];
      const key = isKeyW(wi);
      if (key) cx += 18;

      const u = clamp((t - wObj.start) / 0.16);
      const active = t >= wObj.start;
      const pop = active ? springPop(u) : 0;
      const scale = active ? lerp(0.84, key ? (grp.bigKey ? 1.18 : 1.08) : 1.03, pop) : 0.96;
      const yLift = active ? (1 - easeOutCubic(u)) * 10 : (1 - easeOutCubic(clamp((t - cardStart) / 0.12))) * 6;

      ctx.save();
      ctx.translate(cx + wW / 2, cy + yLift);
      ctx.scale(scale, scale);

      if (key && active) {
        ctx.save();
        ctx.fillStyle = C.red;
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.roundRect(-wW / 2 - 14, -baseFont * 0.58, wW + 28, baseFont * 1.16, 14);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = Math.max(8, baseFont * 0.16);
      ctx.textAlign = 'center';
      ctx.strokeText(txt, 0, 0);

      ctx.fillStyle = !active ? 'rgba(255,255,255,0.58)' : key ? '#FFFFFF' : C.gold;
      if (active && !key && t > wObj.end + 0.15) ctx.fillStyle = '#FFFFFF';
      ctx.fillText(txt, 0, 0);
      ctx.restore();

      cx += wW + (key ? 18 : 0) + spaceW;
    });
  });
  ctx.restore();
}

// ---------------- ARTICULATED 2-BONE IK OWL ARMS & PRESENTER ----------------

function solve2BoneArm(origin, target, len1, len2, dirHint) {
  let dx = target[0] - origin[0];
  let dy = target[1] - origin[1];
  let d = Math.hypot(dx, dy);
  if (d < 1e-4) {
    dx = dirHint[0];
    dy = dirHint[1];
    d = Math.hypot(dx, dy) || 1;
  }
  const minD = Math.abs(len1 - len2) + 4;
  const maxD = (len1 + len2) * 0.985;
  const clamped = Math.max(minD, Math.min(maxD, d));
  const ux = dx / d;
  const uy = dy / d;
  const q = (len1 * len1 - len2 * len2 + clamped * clamped) / (2 * clamped);
  const h = Math.sqrt(Math.max(0, len1 * len1 - q * q));
  // Candidate elbows (+perp and -perp); pick the one aligned with outward-downward dirHint
  const c1 = [origin[0] + q * ux - h * uy, origin[1] + q * uy + h * ux];
  const c2 = [origin[0] + q * ux + h * uy, origin[1] + q * uy - h * ux];
  const s1 = (c1[0] - origin[0]) * dirHint[0] + (c1[1] - origin[1]) * dirHint[1];
  const s2 = (c2[0] - origin[0]) * dirHint[0] + (c2[1] - origin[1]) * dirHint[1];
  const elbow = s1 >= s2 ? c1 : c2;
  const ex = origin[0] + ux * clamped;
  const ey = origin[1] + uy * clamped;
  return [origin, elbow, [ex, ey]];
}

function drawOwlHand(ctx, wx, wy, angle, side, pose = 'open') {
  ctx.save();
  ctx.translate(wx, wy);
  ctx.rotate(angle);
  if (side < 0) ctx.scale(-1, 1);

  ctx.fillStyle = C.featherBrown;
  ctx.strokeStyle = C.owlInk;
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (pose === 'rest') {
    // Calm relaxed closed owl hand resting at waist
    ctx.beginPath();
    ctx.ellipse(2, 0, 14, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(4, -5); ctx.lineTo(11, -4);
    ctx.moveTo(4, 3); ctx.lineTo(11, 4);
    ctx.stroke();
  } else if (pose === 'point') {
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(8, -5);
    ctx.lineTo(29, -8);
    ctx.arc(29, -3.5, 4.5, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(8, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (pose === 'stop') {
    ctx.beginPath();
    ctx.roundRect(-13, -20, 26, 32, 11);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-4, -16); ctx.lineTo(-4, -4);
    ctx.moveTo(4, -16); ctx.lineTo(4, -4);
    ctx.stroke();
  } else if (pose === 'magnifier' || pose === 'magnifier_rest') {
    ctx.save();
    if (pose === 'magnifier_rest') {
      // Held casually downward at waist level
      ctx.translate(6, 4);
      ctx.rotate(1.85);
    } else {
      // Held out clearly to the side away from the owl's head
      ctx.translate(10, -4);
      ctx.rotate(0.45);
    }
    ctx.fillStyle = C.owlInk;
    ctx.beginPath();
    ctx.roundRect(-4, -16, 8, 24, 3);
    ctx.fill();
    ctx.fillStyle = C.lens;
    ctx.strokeStyle = C.brass;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(0, -42, 25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = C.owlInk;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, -42, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.arc(0, -42, 16, -2.3, -1.4);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.ellipse(2, 0, 14, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Expressive open palm with 3 warm feather fingers
    ctx.beginPath();
    ctx.ellipse(2, 0, 15, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (const [fx, fy] of [[14, -8], [18, 0], [14, 8]]) {
      ctx.beginPath();
      ctx.ellipse(fx, fy, 6.5, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawOwlArm(ctx, shoulder, target, len1, len2, dirHint, side, handPose) {
  const [sh, el, wr] = solve2BoneArm(shoulder, target, len1, len2, dirHint);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = C.owlInk;
  ctx.lineWidth = 31;
  ctx.beginPath();
  ctx.moveTo(sh[0], sh[1]);
  ctx.lineTo(el[0], el[1]);
  ctx.stroke();
  ctx.strokeStyle = C.sleeveCream;
  ctx.lineWidth = 21;
  ctx.beginPath();
  ctx.moveTo(sh[0], sh[1]);
  ctx.lineTo(el[0], el[1]);
  ctx.stroke();

  ctx.strokeStyle = C.owlInk;
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.moveTo(el[0], el[1]);
  ctx.lineTo(wr[0], wr[1]);
  ctx.stroke();
  ctx.strokeStyle = C.featherBrown;
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.moveTo(el[0], el[1]);
  ctx.lineTo(wr[0], wr[1]);
  ctx.stroke();

  // Rolled cream cuff band neatly capping the upper sleeve before the brown forearm
  const cuffAngle = Math.atan2(el[1] - sh[1], el[0] - sh[0]);
  ctx.save();
  ctx.translate(el[0], el[1]);
  ctx.rotate(cuffAngle);
  ctx.fillStyle = C.sleeveCream;
  ctx.strokeStyle = C.owlInk;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-10, -13, 14, 26, 5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const handAngle = Math.atan2(wr[1] - el[1], wr[0] - el[0]);
  drawOwlHand(ctx, wr[0], wr[1], handAngle, side, handPose);
  ctx.restore();
}

const inWin = (t, start, dur) => t >= start && t <= start + dur;

// Rest-first natural owl choreography (~70% relaxed waist rest tucked close to vest)
function getOwlGestureTargets(t, si, level) {
  const breathL = Math.sin(t * 2.2) * 3.0;
  const breathR = Math.cos(t * 2.0) * 3.0;
  const beat = Math.sin(t * 7.0) * (3 + level * 10);

  // Calm default rest pose tucked naturally down beside lower vest
  let lOff = [-28, 94 + breathL];
  let rOff = [36, 86 + breathR];
  let lPose = 'rest';
  let rPose = 'magnifier_rest';

  if (inWin(t, T_DUR, 1.25)) {
    lOff = [-74, 22 - beat * 0.4];
    lPose = 'stop';
  } else if (inWin(t, T_INTERNET - 0.15, 1.55)) {
    rOff = [98, -6 - level * 8];
    rPose = 'magnifier';
  } else if (inWin(t, T_MUSHROOM - 0.15, 1.55)) {
    lOff = [-78, 28 - beat * 0.4];
    lPose = 'open';
  } else if (inWin(t, T_HAYIR - 0.15, 1.35)) {
    lOff = [-78, 20 + Math.sin(t * 12) * 7];
    lPose = 'stop';
  } else if (inWin(t, T_SUGAR - 0.15, 1.35)) {
    lOff = [-80, 24 - beat * 0.4];
    lPose = 'open';
  } else if (inWin(t, T_MINERAL - 0.25, 1.45)) {
    rOff = [88, 20 - beat * 0.4];
    rPose = 'magnifier';
  } else if (inWin(t, T_BESIN - 0.2, 1.55)) {
    rOff = [90, 26 - beat * 0.4];
    rPose = 'point';
  } else if (inWin(t, T_SHIELD - 0.2, 1.45)) {
    lOff = [-76, 20];
    lPose = 'stop';
  } else if (inWin(t, T_CANLI - 0.2, 1.85)) {
    lOff = [-86, 26 - beat * 0.3];
    rOff = [92, 24 - beat * 0.3];
    lPose = 'open';
    rPose = 'magnifier';
  }
  return { lOff, rOff, lPose, rPose };
}

let smoothL = [-28, 94];
let smoothR = [36, 86];

function drawArticulatedOwl(ctx, t, frameIdx, si) {
  const level = speechLevels[Math.min(frameIdx, speechLevels.length - 1)] || 0;
  const blinkMod = t % 3.1;
  const isBlinking = level < 0.14 && blinkMod > 2.95;

  let torso = torsoSprites.closed;
  if (isBlinking) torso = torsoSprites.blink;
  else if (level >= 0.32) torso = torsoSprites.open;
  else if (level >= 0.13) torso = torsoSprites.mid;

  const bob = Math.sin(t * 2.8) * 3.5 - level * 6;
  const tilt = Math.sin(t * 3.2) * (0.010 + level * 0.018);
  const sx = 1 - level * 0.025;
  const sy = 1 + level * 0.038;

  const targetH = 420;
  const targetW = (torso.width / torso.height) * targetH;
  const cx = 578;
  const bottomY = 1892 + bob;

  ctx.save();
  const halo = ctx.createRadialGradient(cx - targetW * 0.10, bottomY - targetH * 0.48, 35, cx - targetW * 0.10, bottomY - targetH * 0.48, 290);
  halo.addColorStop(0, 'rgba(250, 244, 230, 0.34)');
  halo.addColorStop(1, 'rgba(250, 244, 230, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx - targetW * 0.10, bottomY - targetH * 0.48, 290, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(cx, bottomY);
  ctx.rotate(tilt);
  ctx.scale(sx, sy);

  const imgX0 = -targetW / 2;
  const imgY0 = -targetH;
  const shL = [imgX0 + rigMeta.leftShoulder[0] * targetW, imgY0 + rigMeta.leftShoulder[1] * targetH];
  const shR = [imgX0 + rigMeta.rightShoulder[0] * targetW, imgY0 + rigMeta.rightShoulder[1] * targetH];

  const { lOff, rOff, lPose, rPose } = getOwlGestureTargets(t, si, level);
  smoothL[0] = lerp(smoothL[0], lOff[0], 0.18);
  smoothL[1] = lerp(smoothL[1], lOff[1], 0.18);
  smoothR[0] = lerp(smoothR[0], rOff[0], 0.18);
  smoothR[1] = lerp(smoothR[1], rOff[1], 0.18);

  const targetL = [shL[0] + smoothL[0], shL[1] + smoothL[1]];
  const targetR = [shR[0] + smoothR[0], shR[1] + smoothR[1]];

  // Proportioned 2-bone IK arms (len1=56, len2=52) tucked naturally downward beside torso
  drawOwlArm(ctx, shL, targetL, 56, 52, [-0.8, 0.8], -1, lPose);
  drawOwlArm(ctx, shR, targetR, 56, 52, [0.8, 0.8], 1, rPose);
  ctx.drawImage(torso, imgX0, imgY0, targetW, targetH);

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

  drawTopProgressBar(ctx, t, si);
  drawLowerCaptions(ctx, t);
  drawArticulatedOwl(ctx, t, f, si);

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
