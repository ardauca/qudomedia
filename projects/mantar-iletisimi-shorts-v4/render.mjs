#!/usr/bin/env node
/**
 * v4 Kurzgesagt/Vox-Grade 9:16 (1080x1920 @ 30fps) Renderer:
 * - Safe-zone studio layout: stage (y=75..1120), lower-third short-chunk captions (y=1192),
 *   centered expressive Qudo Owl (y=1295..1660), unobstructed Shorts UI bottom zone (y=1665..1920)
 * - 6 completely distinct cinematic compositions (camera dive, macro mushroom + microscope zoom,
 *   clean 2-lane symbiosis exchange, chiaroscuro Anne Ağaç, beetle alarm + hex bio-shield,
 *   epic 9-tree pull-back living organism + owl wink finale)
 * - Expressive eye-tracking, blinking, 6 emotions, winking Qudo Owl with curved 2-bone IK arms
 *   and on-demand magnifying glass (zero rest artifact beside vest)
 * - Zero BGM (dry cohesive Turkish narration + modern studio Foley SFX only)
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
const STAGE_BOTTOM = 1135;

GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/fonts/Poppins-ExtraBold.ttf'), 'PoppinsExtraBold');
GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/fonts/Poppins-Bold.ttf'), 'PoppinsBold');

const timings = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/timings.json'), 'utf8'));
const words = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/words.json'), 'utf8'));
const rigMeta = JSON.parse(fs.readFileSync(path.join(RIG_DIR, 'rig.json'), 'utf8'));

const DURATION = timings.duration;
const TOTAL_FRAMES = Math.ceil(DURATION * FPS);

const eyeBlankSprites = {
  closed: await loadImage(path.join(RIG_DIR, 'torso_eyes_blank_closed.png')),
  mid: await loadImage(path.join(RIG_DIR, 'torso_eyes_blank_mid.png')),
  open: await loadImage(path.join(RIG_DIR, 'torso_eyes_blank_open.png')),
};

const C = {
  ink: '#141218',
  owlInk: rigMeta.colors.ink,
  sleeveCream: rigMeta.colors.sleeveCream,
  featherBrown: rigMeta.colors.featherBrown,
  brass: rigMeta.colors.brass,
  lens: rigMeta.colors.lens,
  deckTop: '#080C18',
  deckBot: '#05070F',
  skyTop: '#BDDAD3',
  skyBot: '#FBF2DC',
  twilightTop: '#8EB5B8',
  twilightBot: '#FFE4B8',
  earthTop: '#262C42',
  earthMid: '#151A2C',
  earthDeep: '#090D1A',
  cyan: '#3DF5E0',
  cyanSoft: '#88FFF0',
  teal: '#1F5A58',
  gold: '#FFD166',
  amber: '#F4A261',
  red: '#E63946',
  moss: '#4D9B64',
  leafBright: '#82CD69',
  cream: '#FAF4E6',
  mushroom: '#DA4C39',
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
  return 1 - Math.exp(-7.4 * t) * Math.cos(11.0 * t);
};

function mixHex(c1, c2, u) {
  const p = (h, i) => parseInt(h.slice(i, i + 2), 16);
  const t = clamp(u);
  return `rgb(${Math.round(lerp(p(c1, 1), p(c2, 1), t))},${Math.round(lerp(p(c1, 3), p(c2, 3), t))},${Math.round(lerp(p(c1, 5), p(c2, 5), t))})`;
}

const det = seed => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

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
    levels[f] = count ? Math.min(1, Math.sqrt(sum / count) * 4.4) : 0;
  }
  return levels;
}

const speechLevels = computeSpeechLevels(path.join(DIR, 'audio/narration_master.wav'), DURATION, FPS);

// All 107 words (0..106) chunked into crisp 2-4 word high-tempo Shorts groups (max 3 words/line)
const CAPTION_GROUPS = [
  { lines: [[0, 1, 2]], key: 0, big: true },
  { lines: [[3, 4, 5]], key: 3 },
  { lines: [[6, 7, 8]], key: 6, bigKey: true },
  { lines: [[9, 10], [11, 12]], key: 12 },
  { lines: [[13, 14, 15], [16, 17]], key: 15, bigKey: true },
  { lines: [[18, 19], [20, 21]], key: 21 },
  { lines: [[22, 23], [24]], key: 24, bigKey: true },
  { lines: [[25, 26], [27, 28]], key: 26 },
  { lines: [[29, 30], [31, 32]], key: 30 },
  { lines: [[33, 34, 35], [36, 37]], key: 35 },
  { lines: [[38, 39, 40]], key: 40, big: true, bigKey: true },
  { lines: [[41, 42], [43, 44, 45]], key: 44 },
  { lines: [[46, 47, 48]], key: 46 },
  { lines: [[49, 50], [51, 52]], key: 51, bigKey: true },
  { lines: [[53, 54], [55, 56, 57]], key: 55 },
  { lines: [[58, 59, 60], [61, 62, 63]], key: 62 },
  { lines: [[64, 65, 66]], key: 65 },
  { lines: [[67, 68], [69, 70]], key: 69 },
  { lines: [[71, 72], [73, 74]], key: 73 },
  { lines: [[75, 76], [77, 78, 79]], key: 77, bigKey: true },
  { lines: [[80, 81], [82, 83]], key: 80 },
  { lines: [[84, 85, 86]], key: 85, bigKey: true },
  { lines: [[87, 88, 89], [90, 91, 92]], key: 88 },
  { lines: [[93, 94, 95]], key: 93 },
  { lines: [[96, 97, 98]], key: 97, bigKey: true },
  { lines: [[99, 100], [101, 102]], key: 101 },
  { lines: [[103, 104], [105, 106]], key: 106, bigKey: true },
];

const DISPLAY_SUFFIX = {
  2: '!', 8: '?', 17: '!', 23: ',', 24: '!', 32: '.', 37: '?', 40: '!',
  45: ';', 52: '!', 57: '!', 63: ',', 70: '.', 79: '!', 86: '!', 92: ',', 98: '.', 106: '!',
};
const displayWord = idx => (words[idx]?.word || '') + (DISPLAY_SUFFIX[idx] || '');

// Key synced word timestamps
const T_DUR = wordAt('dur', 0, 0.14);
const T_AYAKLARININ = wordAt('ayaklarının', 0, 4.90);
const T_INTERNET = wordAt('internet', 0, 6.54);
const T_MANTARLAR = wordAt('mantarlar', 0, 10.28);
const T_MILYARLARCA = wordAt('milyarlarca', 0, 11.10);
const T_IPLIGI = wordAt('ipliği', 0, 13.00);
const T_HAYIR = wordAt('hayır', 0, 17.18);
const T_SEKERI = wordAt('şekeri', 0, 19.05);
const T_MINERAL = wordAt('mineral', 0, 21.65);
const T_GOLGEDE = wordAt('gölgede', 0, 24.70);
const T_BESIN = wordAt('besin', 0, 28.89);
const T_YOLLUYOR = wordAt('yolluyor', 0, 29.16);
const T_SALDIRDIGINDA = wordAt('saldırdığında', 0, 31.02);
const T_SINYALI = wordAt('sinyali', 0, 32.85);
const T_KALKANINI = wordAt('kalkanını', 0, 36.00);
const T_CANLIDAN = wordAt('canlıdan', 0, 41.01);
const T_BAK = wordAt('bak', 0, 44.90);

// ---------------- KURZGESAGT / VOX ART HELPERS ----------------

function drawSkyWithSunbeams(ctx, groundY, t, topCol = C.skyTop, botCol = C.skyBot, rayAlpha = 0.25) {
  const skyG = ctx.createLinearGradient(0, -650, 0, groundY);
  skyG.addColorStop(0, topCol);
  skyG.addColorStop(1, botCol);
  ctx.fillStyle = skyG;
  ctx.fillRect(-350, -700, W + 700, groundY + 700);

  // Soft warm volumetric god rays
  ctx.save();
  ctx.translate(150, -40);
  ctx.rotate(Math.sin(t * 0.22) * 0.04);
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate(0.20 + i * 0.20);
    const rg = ctx.createLinearGradient(0, 0, 0, 1150);
    rg.addColorStop(0, `rgba(255, 224, 145, ${rayAlpha})`);
    rg.addColorStop(1, 'rgba(255, 224, 145, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(-48, 0);
    ctx.lineTo(48, 0);
    ctx.lineTo(175, 1150);
    ctx.lineTo(-175, 1150);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Soft distant silhouette hills
  ctx.save();
  ctx.fillStyle = 'rgba(115, 152, 134, 0.28)';
  ctx.beginPath();
  ctx.moveTo(-350, groundY);
  for (let x = -350; x <= W + 350; x += 90) {
    ctx.lineTo(x, groundY - 96 - Math.sin(x * 0.007) * 42 - Math.cos(x * 0.015) * 14);
  }
  ctx.lineTo(W + 350, groundY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(84, 126, 105, 0.26)';
  ctx.beginPath();
  ctx.moveTo(-350, groundY);
  for (let x = -350; x <= W + 350; x += 80) {
    ctx.lineTo(x, groundY - 52 - Math.cos(x * 0.011 + 1.1) * 26);
  }
  ctx.lineTo(W + 350, groundY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSoilStrata(ctx, groundY, depthH, t, tintRed = 0) {
  const earthG = ctx.createLinearGradient(0, groundY, 0, groundY + depthH);
  earthG.addColorStop(0, mixHex(C.earthTop, '#3B1924', tintRed));
  earthG.addColorStop(0.28, mixHex(C.earthMid, '#25111B', tintRed));
  earthG.addColorStop(0.85, C.deckTop);
  earthG.addColorStop(1, C.deckTop);
  ctx.fillStyle = earthG;
  ctx.fillRect(-350, groundY, W + 700, depthH);

  // Layered organic soil strata contours
  ctx.save();
  for (let s = 0; s < 3; s++) {
    const syBase = groundY + 125 + s * 175;
    ctx.fillStyle = s === 0 ? 'rgba(12, 16, 30, 0.24)' : s === 1 ? 'rgba(8, 11, 22, 0.34)' : 'rgba(5, 7, 15, 0.44)';
    ctx.beginPath();
    ctx.moveTo(-350, groundY + depthH);
    ctx.lineTo(-350, syBase);
    for (let x = -350; x <= W + 350; x += 90) {
      ctx.lineTo(x, syBase + Math.sin(x * 0.009 + s * 2.1) * 22 + Math.cos(x * 0.02 + s) * 9);
    }
    ctx.lineTo(W + 350, groundY + depthH);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle buried pebbles & organic mineral flecks
  for (let i = 0; i < 24; i++) {
    const px = det(i * 19 + 3) * (W + 240) - 120;
    const py = groundY + 45 + det(i * 23 + 7) * (depthH - 120);
    const rx = 5 + det(i * 7) * 9;
    const ry = 3 + det(i * 11) * 5;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(det(i * 13) * Math.PI);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(65, 78, 108, 0.32)' : 'rgba(28, 35, 58, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Drifting bioluminescent spores underground
  for (let i = 0; i < 26; i++) {
    const sx = det(i * 13 + 5) * (W + 200) - 100;
    const sy = groundY + 55 + det(i * 17 + 2) * (depthH - 90) + Math.sin(t * 1.15 + i) * 12;
    ctx.globalAlpha = 0.22 + Math.sin(t * 2.9 + i * 1.7) * 0.16;
    ctx.fillStyle = i % 2 === 0 ? C.cyan : C.gold;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.8 + det(i * 19) * 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Mossy turf horizon band
  ctx.save();
  ctx.fillStyle = '#3C7A52';
  ctx.fillRect(-350, groundY - 12, W + 700, 24);
  ctx.fillStyle = '#539A67';
  ctx.fillRect(-350, groundY - 12, W + 700, 9);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-350, groundY - 12); ctx.lineTo(W + 350, groundY - 12);
  ctx.moveTo(-350, groundY + 12); ctx.lineTo(W + 350, groundY + 12);
  ctx.stroke();
  ctx.restore();
}

function drawRichTree(ctx, x, groundY, h, canopyR, sway = 0, tint = C.moss, squashX = 1, squashY = 1, dimmed = false) {
  ctx.save();
  ctx.translate(x, groundY);
  ctx.rotate(sway);
  ctx.scale(squashX, squashY);

  // Tapered organic trunk with wood shadow
  ctx.fillStyle = dimmed ? '#52423A' : '#6A4637';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 5.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-h * 0.088, 0);
  ctx.quadraticCurveTo(-h * 0.045, -h * 0.48, -h * 0.036, -h * 0.74);
  ctx.lineTo(h * 0.036, -h * 0.74);
  ctx.quadraticCurveTo(h * 0.045, -h * 0.48, h * 0.088, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle shaded side of bark
  ctx.fillStyle = 'rgba(20, 12, 10, 0.20)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(h * 0.085, 0);
  ctx.quadraticCurveTo(h * 0.042, -h * 0.48, h * 0.034, -h * 0.73);
  ctx.lineTo(0, -h * 0.73);
  ctx.closePath();
  ctx.fill();

  // Branch forks
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-h * 0.015, -h * 0.48); ctx.quadraticCurveTo(-canopyR * 0.25, -h * 0.62, -canopyR * 0.42, -h * 0.70);
  ctx.moveTo(h * 0.015, -h * 0.54); ctx.quadraticCurveTo(canopyR * 0.25, -h * 0.66, canopyR * 0.42, -h * 0.73);
  ctx.stroke();

  // Multi-lobed Kurzgesagt canopy (dark shadow ring, base fill, bright sun rim)
  const blobs = [
    [-canopyR * 0.46, -h * 0.76, canopyR * 0.62],
    [canopyR * 0.46, -h * 0.75, canopyR * 0.58],
    [0, -h * 0.94, canopyR * 0.80],
  ];
  ctx.fillStyle = tint;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 5.5;
  for (const [bx, by, br] of blobs) {
    ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  for (const [bx, by, br] of blobs) {
    ctx.beginPath(); ctx.arc(bx, by, br - 3, 0, Math.PI * 2); ctx.fill();
  }

  // Lower-right canopy shade crescent
  ctx.fillStyle = dimmed ? 'rgba(10,12,24,0.28)' : 'rgba(12, 32, 26, 0.18)';
  ctx.beginPath();
  ctx.arc(canopyR * 0.22, -h * 0.78, canopyR * 0.60, -0.3, Math.PI * 0.9);
  ctx.fill();

  // Sunlit top-left highlight blob
  ctx.fillStyle = dimmed ? 'rgba(255,255,255,0.06)' : 'rgba(255, 250, 215, 0.25)';
  ctx.beginPath();
  ctx.arc(-canopyR * 0.22, -h * 0.99, canopyR * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawOrganicRoots(ctx, x, groundY, spanW, depthH, progress = 1, glow = 0) {
  ctx.save();
  ctx.translate(x, groundY + 10);
  const trunks = [
    [-0.14, 0.24, -0.46, 0.66, -0.82, 0.92],
    [-0.04, 0.36, -0.18, 0.82, -0.30, 1.00],
    [0.05, 0.34, 0.22, 0.80, 0.34, 0.98],
    [0.14, 0.24, 0.48, 0.65, 0.82, 0.90],
  ];
  ctx.lineCap = 'round';
  for (let i = 0; i < trunks.length; i++) {
    const [x1, y1, x2, y2, x3, y3] = trunks[i];
    const px1 = x1 * spanW * progress, py1 = y1 * depthH * progress;
    const px2 = x2 * spanW * progress, py2 = y2 * depthH * progress;
    const px3 = x3 * spanW * progress, py3 = y3 * depthH * progress;

    if (glow > 0.08) {
      ctx.strokeStyle = C.gold;
      ctx.globalAlpha = 0.22 * glow;
      ctx.lineWidth = 13;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(px1, py1, px2, py2, px3, py3); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = glow > 0 ? mixHex('#6F5747', '#F4C95D', glow * 0.75) : '#6F5747';
    ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(px1, py1, px2, py2, px3, py3); ctx.stroke();

    // Secondary organic forked rootlets
    if (progress > 0.45) {
      const mx = lerp(px1, px2, 0.62), my = lerp(py1, py2, 0.62);
      const sx = mx + (i < 2 ? -0.18 : 0.18) * spanW * progress;
      const sy = my + 0.18 * depthH * progress;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.quadraticCurveTo(lerp(mx, sx, 0.5), my + 0.06 * depthH, sx, sy);
      ctx.stroke();

      const tx = lerp(px2, px3, 0.55), ty = lerp(py2, py3, 0.55);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + (i % 2 === 0 ? -18 : 18), ty + 24);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawBioFilament(ctx, pts, progress, pulsePhase, coreColor = C.gold, glowColor = C.cyan, width = 4.5, withPacket = true) {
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

  ctx.globalAlpha = 0.22 * progress;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = width * 4.0;
  trace(); ctx.stroke();

  ctx.globalAlpha = 0.46 * progress;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = width * 1.9;
  trace(); ctx.stroke();

  ctx.globalAlpha = 0.92 * progress;
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = width;
  trace(); ctx.stroke();

  if (withPacket && progress > 0.52) {
    const segs = pts.length - 1;
    for (let trail = 2; trail >= 0; trail--) {
      const ph = (pulsePhase - trail * 0.028 + 1) % 1;
      const si = Math.floor(ph * segs) % segs;
      const lt = (ph * segs) % 1;
      const sx = lerp(pts[si][0], pts[si + 1][0], lt);
      const sy = lerp(pts[si][1], pts[si + 1][1], lt);
      ctx.globalAlpha = trail === 0 ? 1 : (0.55 - trail * 0.16);
      ctx.fillStyle = trail === 0 ? '#FFFFFF' : glowColor;
      ctx.beginPath();
      ctx.arc(sx, sy, width * (1.75 - trail * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawDenseMyceliumWeb(ctx, strands, progress, t, coreA = C.gold, glowA = C.cyan, coreB = C.cyan, glowB = C.gold) {
  if (progress <= 0.01) return;
  for (let i = 0; i < strands.length; i++) {
    const s = strands[i];
    const localP = clamp((progress - (s.delay || 0)) / (1 - (s.delay || 0) * 0.6));
    if (localP <= 0.01) continue;
    const core = s.alt ? coreB : coreA;
    const glow = s.alt ? glowB : glowA;
    const phase = (t * (s.speed || 0.85) + i * 0.19) % 1;
    drawBioFilament(ctx, s.pts, localP, phase, core, glow, s.w || 3.2, s.packet !== false);
  }
  // Pulsing neural junction nodes
  for (let i = 0; i < strands.length; i += 2) {
    const pts = strands[i].pts;
    const mid = pts[Math.floor(pts.length / 2)];
    const r = (4.5 + Math.sin(t * 5.5 + i) * 1.6) * progress;
    ctx.save();
    ctx.globalAlpha = 0.85 * progress;
    ctx.fillStyle = i % 4 === 0 ? C.gold : C.cyan;
    ctx.beginPath(); ctx.arc(mid[0], mid[1], r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(mid[0], mid[1], r * 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawHeroMushroom(ctx, x, groundY, sx = 1, sy = 1, t = 0, capColor = C.mushroom, glow = 0.35) {
  if (sx <= 0.01 || sy <= 0.01) return;
  ctx.save();
  ctx.translate(x, groundY);
  ctx.scale(sx, sy);

  // Soft bioluminescent halo underneath gills
  if (glow > 0.02) {
    const hg = ctx.createRadialGradient(0, -68, 6, 0, -68, 92);
    hg.addColorStop(0, `rgba(61, 245, 224, ${glow * 0.55})`);
    hg.addColorStop(1, 'rgba(61, 245, 224, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(0, -68, 92, 0, Math.PI * 2); ctx.fill();
  }

  // Mossy base tuft
  ctx.fillStyle = C.moss;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 36, 9, 0, Math.PI, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  // Gently curved shaded stalk
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 5.5;
  ctx.lineJoin = 'round';
  ctx.fillStyle = C.cream;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.quadraticCurveTo(-19, -56, -13, -92);
  ctx.lineTo(13, -92);
  ctx.quadraticCurveTo(21, -56, 22, 0);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // Gill rim shadow underneath cap
  ctx.fillStyle = '#D9CDB6';
  ctx.beginPath();
  ctx.ellipse(0, -83, 62, 14, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  // Main domed cap
  ctx.fillStyle = capColor;
  ctx.beginPath();
  ctx.moveTo(-68, -84);
  ctx.bezierCurveTo(-72, -166, 72, -166, 68, -84);
  ctx.quadraticCurveTo(0, -70, -68, -84);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // Rim highlight along top-left of cap
  ctx.fillStyle = 'rgba(255, 240, 210, 0.24)';
  ctx.beginPath();
  ctx.ellipse(-22, -124, 34, 16, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Cream spots
  ctx.fillStyle = C.cream;
  for (const [px, py, pr] of [[-26, -112, 10], [18, -126, 12], [2, -97, 7], [-43, -96, 6], [38, -100, 7]]) {
    ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawLabelPill(ctx, x, y, text, bg = C.cream, fg = C.ink, alpha = 1, arrowDir = null) {
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '700 26px "PoppinsBold", sans-serif';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width;
  const arrowSpace = arrowDir ? 28 : 0;
  const pw = tw + 38 + arrowSpace;
  const ph = 48;

  // Soft elevation shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.roundRect(x - pw / 2, y - ph / 2 + 5, pw, ph, 24);
  ctx.fill();

  ctx.fillStyle = bg;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x - pw / 2, y - ph / 2, pw, ph, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.fillText(text, arrowDir ? x - arrowSpace * 0.45 : x, y + 1);
  if (arrowDir) {
    const ax = x + tw / 2 + 4;
    const dir = arrowDir === 'up' ? -1 : 1;
    ctx.strokeStyle = fg;
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, y - 8 * dir); ctx.lineTo(ax, y + 8 * dir);
    ctx.moveTo(ax - 6, y + 2 * dir); ctx.lineTo(ax, y + 8 * dir); ctx.lineTo(ax + 6, y + 2 * dir);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRichBeetle(ctx, x, y, angle = 0, scale = 1, wingPhase = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Translucent fluttering wings
  const wy = Math.sin(wingPhase) * 8;
  ctx.fillStyle = 'rgba(230, 248, 255, 0.80)';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(-4, -15 + wy, 16, 7, -0.45, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Legs
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  for (const lx of [-8, 0, 8]) {
    ctx.moveTo(lx, 10); ctx.lineTo(lx - 4, 17);
  }
  ctx.stroke();

  // Armored crimson shell + highlight
  ctx.fillStyle = C.red;
  ctx.lineWidth = 3.8;
  ctx.beginPath(); ctx.ellipse(0, 0, 18, 12.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath(); ctx.ellipse(-3, -4, 9, 4, -0.2, 0, Math.PI * 2); ctx.fill();

  // Head + antennae
  ctx.fillStyle = C.ink;
  ctx.beginPath(); ctx.arc(-16, 0, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-22, -4); ctx.lineTo(-31, -11);
  ctx.moveTo(-22, 4); ctx.lineTo(-31, 11);
  ctx.stroke();
  ctx.restore();
}

// ---------------- 6 DISTINCT KURZGESAGT / VOX SCENES (y = 75..1120) ----------------

function applyCamera(ctx, zoom, panX, panY, shakeX = 0, shakeY = 0) {
  ctx.translate(W / 2 + shakeX, 580 + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2 - panX, -580 - panY);
}

// SHOT 1: Instant forest motion hook -> deep vertical dive revealing dense glowing underground internet
const SHOT1_STRANDS = [
  { pts: [[245, 680], [390, 775], [540, 735], [690, 795], [835, 695]], w: 5.5, speed: 1.05, delay: 0.00 },
  { pts: [[180, 770], [360, 895], [540, 860], [720, 910], [895, 780]], w: 5.0, speed: 0.90, delay: 0.06, alt: true },
  { pts: [[285, 625], [460, 665], [625, 650], [795, 635]], w: 3.8, speed: 1.25, delay: 0.10 },
  { pts: [[120, 845], [305, 975], [530, 955], [755, 995], [960, 855]], w: 4.0, speed: 0.80, delay: 0.12 },
  { pts: [[220, 725], [350, 820], [500, 830], [635, 760], [840, 750]], w: 3.0, speed: 1.15, delay: 0.15, alt: true },
  { pts: [[310, 695], [435, 865], [575, 920], [710, 840], [820, 710]], w: 2.8, speed: 0.95, delay: 0.18 },
  { pts: [[90, 675], [220, 745], [380, 715], [540, 785], [705, 720], [920, 760]], w: 2.6, speed: 1.05, delay: 0.22, alt: true },
  { pts: [[160, 910], [340, 1020], [545, 1015], [740, 1035], [910, 920]], w: 3.2, speed: 0.78, delay: 0.26 },
  { pts: [[260, 645], [310, 780], [455, 795], [540, 860]], w: 2.2, speed: 1.1, delay: 0.20, packet: false },
  { pts: [[820, 655], [760, 785], [615, 805], [540, 860]], w: 2.2, speed: 1.1, delay: 0.20, packet: false },
  { pts: [[360, 895], [440, 965], [540, 955], [645, 975], [720, 910]], w: 2.4, speed: 1.0, delay: 0.28, alt: true },
  { pts: [[205, 815], [315, 740], [490, 710], [670, 745], [875, 825]], w: 2.3, speed: 0.92, delay: 0.24 },
];

function renderShot1(ctx, t) {
  const hookPop = easeOutCubic(t / 0.65);
  const diveU = easeInOutCubic((t - T_AYAKLARININ + 0.15) / 1.15);
  const netU = easeOutCubic((t - T_INTERNET + 0.35) / 0.85);
  const durImpact = t < 0.6 ? Math.sin(t * 28) * Math.max(0, 1 - t / 0.6) * 5 : 0;

  // Hook opens closer on lush forest; dives deeply underground so horizon rises near top
  const zoom = lerp(1.16, 1.03, diveU);
  const panY = lerp(-245, 185, diveU);

  ctx.save();
  applyCamera(ctx, zoom, 0, panY, durImpact, 0);
  const groundY = 540;
  drawSkyWithSunbeams(ctx, groundY, t);
  drawSoilStrata(ctx, groundY, 1150, t);

  // Instant hook motion: drifting sunlit leaves & mysterious "?!" silence ripples on trees
  for (let i = 0; i < 8; i++) {
    const lx = ((det(i * 5) * 1150 + t * (48 + det(i) * 36)) % (W + 160)) - 80;
    const ly = 190 + det(i * 9) * 310 + Math.sin(t * 2.4 + i) * 28;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(t * 1.4 + i);
    ctx.fillStyle = i % 2 === 0 ? C.leafBright : C.gold;
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Underground teasing glow pulsing even before full dive so first 3s have visual life underground
  const teaseGlow = Math.max(netU, 0.22 + 0.18 * Math.sin(t * 3.8)) * hookPop;
  drawOrganicRoots(ctx, 255, groundY, 265, 365, 0.50 + diveU * 0.50, teaseGlow);
  drawOrganicRoots(ctx, 825, groundY, 265, 365, 0.50 + diveU * 0.50, teaseGlow);

  // Dense multi-filament glowing internet web (revealed sharply during dive)
  drawDenseMyceliumWeb(ctx, SHOT1_STRANDS, Math.max(netU, teaseGlow * 0.42), t);

  if (netU > 0.04) {
    drawLabelPill(ctx, 540, 1140, 'YER ALTI İNTERNETİ', C.gold, C.ink, netU);
  }

  // Silence "?" ripple above left tree during first 4s
  if (t < 4.5) {
    const qAlpha = (1 - easeOutCubic((t - 3.6) / 0.9)) * clamp(t / 0.3);
    const waveR = 45 + ((t * 48) % 65);
    ctx.save();
    ctx.globalAlpha = qAlpha * Math.max(0, 1 - (waveR - 45) / 65) * 0.55;
    ctx.strokeStyle = C.teal;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(255, 220, waveR, -Math.PI * 0.85, -Math.PI * 0.15); ctx.stroke();
    ctx.restore();
  }

  const sway = Math.sin(t * 1.9) * 0.03;
  drawRichTree(ctx, 255, groundY, 415, 132, sway, C.moss);
  drawRichTree(ctx, 825, groundY, 375, 118, -sway * 0.9, C.teal);
  const mPop = springPop((t - 1.1) / 0.55);
  drawHeroMushroom(ctx, 540, groundY - 2, 0.78 * mPop, 0.78 * mPop, t, C.mushroom, 0.35 + netU * 0.4);
  ctx.restore();
}

// SHOT 2: Macro Hero Mushroom Cluster -> Microscopic Circular Hyphae Lens Zoom
const SHOT2_MICRO_STRANDS = Array.from({ length: 14 }, (_, i) => {
  const angle = -Math.PI + (i / 13) * Math.PI * 2;
  const cx = 540, cy = 585;
  const r0 = 75, r1 = 295;
  const mx = cx + Math.cos(angle + 0.18) * ((r0 + r1) * 0.52);
  const my = cy + Math.sin(angle + 0.18) * ((r0 + r1) * 0.52);
  return {
    pts: [
      [cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0],
      [mx, my],
      [cx + Math.cos(angle - 0.12) * r1, cy + Math.sin(angle - 0.12) * r1],
    ],
    w: i % 3 === 0 ? 4.2 : 2.6,
    speed: 1.0 + (i % 4) * 0.18,
    delay: (i % 5) * 0.08,
    alt: i % 2 === 1,
  };
});

function renderShot2(ctx, t, sStart) {
  const mushU = clamp((t - T_MANTARLAR) / 0.55);
  const pop = springPop(mushU);
  const msx = 0.65 + pop * 0.55 + Math.sin(mushU * Math.PI) * 0.16;
  const msy = 0.65 + pop * 0.55 - Math.sin(mushU * Math.PI) * 0.14;
  const microU = easeOutCubic((t - T_MILYARLARCA) / 0.75);
  const hyphU = easeOutCubic((t - T_IPLIGI + 0.3) / 1.0);

  ctx.save();
  applyCamera(ctx, lerp(1.06, 1.0, microU), 0, 20);
  const groundY = 665;
  drawSkyWithSunbeams(ctx, groundY, t, '#9DBEC0', '#F5E7CE', 0.22);
  drawSoilStrata(ctx, groundY, 750, t);

  // Foreground trees dimmed softly to frame hero mushroom cluster
  drawOrganicRoots(ctx, 185, groundY, 195, 340, 1, 0.45 + hyphU * 0.5);
  drawOrganicRoots(ctx, 895, groundY, 195, 340, 1, 0.45 + hyphU * 0.5);
  drawRichTree(ctx, 185, groundY, 345, 98, Math.sin(t * 1.4) * 0.02, C.moss, 1, 1, true);
  drawRichTree(ctx, 895, groundY, 345, 98, -Math.sin(t * 1.4) * 0.02, C.teal, 1, 1, true);

  // Underground glow strands fanning from hero mushrooms
  drawBioFilament(ctx, [[540, 680], [400, 780], [185, 835]], 0.5 + hyphU * 0.5, (t * 1.1) % 1, C.gold, C.cyan, 4.5);
  drawBioFilament(ctx, [[540, 680], [680, 780], [895, 835]], 0.5 + hyphU * 0.5, (t * 1.1 + 0.4) % 1, C.gold, C.cyan, 4.5);

  // Hero 3-mushroom cluster
  drawHeroMushroom(ctx, 430, groundY - 2, 0.68 * msx, 0.68 * msy, t, '#E07A48', 0.4);
  drawHeroMushroom(ctx, 648, groundY - 2, 0.74 * msx, 0.74 * msy, t, '#E07A48', 0.4);
  drawHeroMushroom(ctx, 540, groundY, 1.18 * msx, 1.18 * msy, t, C.mushroom, 0.65);

  // Spore burst ring when "mantarlar!" lands
  if (mushU > 0 && mushU < 1) {
    ctx.save();
    ctx.globalAlpha = (1 - mushU) * 0.75;
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(540, 560, 45 + mushU * 230, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Distinct second beat: circular Microscopic Lens Zoom revealing ultra-dense hyphae network!
  if (microU > 0.02) {
    const lensR = 278 * springPop(microU);
    const lcx = 540, lcy = 580;

    ctx.save();
    ctx.beginPath(); ctx.arc(lcx, lcy, lensR, 0, Math.PI * 2); ctx.clip();

    // Deep microscope chamber
    const mg = ctx.createRadialGradient(lcx, lcy, 20, lcx, lcy, lensR);
    mg.addColorStop(0, '#162742');
    mg.addColorStop(1, '#070B16');
    ctx.fillStyle = mg;
    ctx.fillRect(lcx - lensR, lcy - lensR, lensR * 2, lensR * 2);

    // Magnified golden root cross-section at center
    ctx.fillStyle = '#8F6A47';
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(lcx, lcy, 74, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 209, 102, 0.25)';
    ctx.beginPath(); ctx.arc(lcx, lcy, 46, 0, Math.PI * 2); ctx.fill();

    // Ultra-dense glowing microscopic hyphae filaments radiating & wrapping!
    drawDenseMyceliumWeb(ctx, SHOT2_MICRO_STRANDS, clamp(0.35 + microU * 0.65 + hyphU * 0.35), t * 1.25);

    // Microscope specular glass sweep
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath(); ctx.ellipse(lcx - lensR * 0.32, lcy - lensR * 0.34, lensR * 0.45, lensR * 0.16, -0.55, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Crisp brass/cyan microscope ring border
    ctx.save();
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(lcx, lcy, lensR, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(lcx, lcy, lensR + 4, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    drawLabelPill(ctx, 540, 965, 'MİSELYUM İPLİKLERİ', C.cream, C.ink, microU);
  }
  ctx.restore();
}

// SHOT 3: Clean 2-Lane Symbiosis Exchange (ZERO sun/label overlap)
function renderShot3(ctx, t, sStart) {
  const hayirAge = t - T_HAYIR;
  const impactShake = hayirAge > 0 && hayirAge < 0.40 ? Math.sin(hayirAge * 62) * (1 - hayirAge / 0.40) * 10 : 0;
  const sugarU = easeOutCubic((t - T_SEKERI + 0.25) / 0.55);
  const mineralU = easeOutCubic((t - T_MINERAL + 0.25) / 0.55);

  ctx.save();
  applyCamera(ctx, 1.02 + Math.sin((t - sStart) * 0.6) * 0.015, 0, 15, impactShake, impactShake * 0.45);
  const groundY = 695;
  drawSkyWithSunbeams(ctx, groundY, t);
  drawSoilStrata(ctx, groundY, 720, t);

  // Rotating sun cleanly tucked TOP-LEFT (far away from ŞEKER pill at center!)
  ctx.save();
  ctx.translate(125, 200);
  ctx.rotate(t * 0.65);
  ctx.strokeStyle = C.amber;
  ctx.lineWidth = 6;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52); ctx.lineTo(Math.cos(a) * 74, Math.sin(a) * 74); ctx.stroke();
  }
  ctx.fillStyle = C.gold;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4.5;
  ctx.beginPath(); ctx.arc(0, 0, 39, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();

  drawOrganicRoots(ctx, 275, groundY, 215, 295, 1, 0.8);
  drawRichTree(ctx, 275, groundY, 410, 128, Math.sin(t * 1.7) * 0.022, C.leafBright);
  drawHeroMushroom(ctx, 815, groundY - 2, 1.48, 1.48, t, C.mushroom, 0.55);

  // Dual biological exchange lanes underground
  drawBioFilament(ctx, [[275, 815], [545, 795], [815, 790]], 1, (t * 1.05) % 1, C.gold, C.amber, 6.0);
  drawBioFilament(ctx, [[815, 885], [545, 925], [275, 875]], 1, (t * 1.05 + 0.5) % 1, C.cyan, C.cyanSoft, 6.0);

  if (hayirAge > 0 && t < T_SEKERI + 0.35) {
    const badgeAlpha = t < T_SEKERI ? springPop(hayirAge / 0.22) : Math.max(0, 1 - (t - T_SEKERI) / 0.35);
    drawLabelPill(ctx, 540, 415, 'BEDAVA? HAYIR!', C.red, '#FFFFFF', badgeAlpha);
  }

  // Sugar stream left -> right (clean center pill at y=300!)
  if (sugarU > 0.02) {
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.68 + i * 0.2) % 1;
      const sx = p < 0.38 ? 275 : lerp(275, 815, (p - 0.38) / 0.62);
      const sy = p < 0.38 ? lerp(460, 815, p / 0.38) : lerp(815, 790, (p - 0.38) / 0.62) - Math.sin(((p - 0.38) / 0.62) * Math.PI) * 28;
      ctx.save();
      ctx.globalAlpha = sugarU;
      ctx.fillStyle = C.gold;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3.2;
      // Clean hexagonal sugar crystal
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        const hx = sx + Math.cos(a) * 14, hy = sy + Math.sin(a) * 14;
        if (k === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    drawLabelPill(ctx, 540, 295, 'ŞEKER', C.gold, C.ink, sugarU, 'down');
  }

  // Mineral & water stream right -> left (clean center pill at y=1015!)
  if (mineralU > 0.02) {
    for (let i = 0; i < 5; i++) {
      const p = (t * 0.68 + i * 0.2 + 0.1) % 1;
      const mx = p < 0.25 ? 815 : lerp(815, 275, (p - 0.25) / 0.75);
      const my = p < 0.25 ? lerp(1000, 885, p / 0.25) : lerp(885, 875, (p - 0.25) / 0.75) + Math.sin(((p - 0.25) / 0.75) * Math.PI) * 42;
      ctx.save();
      ctx.globalAlpha = mineralU;
      ctx.fillStyle = C.cyan;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(mx, my - 15); ctx.lineTo(mx + 13, my); ctx.lineTo(mx, my + 15); ctx.lineTo(mx - 13, my);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    drawLabelPill(ctx, 540, 1020, 'SU & MİNERAL', C.cyan, C.ink, mineralU, 'up');
  }
  ctx.restore();
}

// SHOT 4: Chiaroscuro Anne Ağaç & Shaded Sapling Rescue (NO cartoon cloud HUD overlap!)
function renderShot4(ctx, t) {
  const shadeReveal = easeOutCubic((t - T_GOLGEDE) / 0.6);
  const feedU = easeInOutCubic((t - (T_BESIN - 0.85)) / 1.45);
  const bloomPop = springPop((t - (T_YOLLUYOR - 0.55)) / 0.55);

  ctx.save();
  applyCamera(ctx, lerp(1.0, 1.06, feedU), lerp(-18, 34, feedU), 18);
  const groundY = 710;
  drawSkyWithSunbeams(ctx, groundY, t);
  drawSoilStrata(ctx, groundY, 700, t);

  // Soft diagonal forest shadow cone over the right side (fades warmly as sapling thrives)
  ctx.save();
  const shAlpha = (0.42 - feedU * 0.28) * Math.max(0.4, shadeReveal);
  const shG = ctx.createLinearGradient(580, 120, 980, groundY);
  shG.addColorStop(0, `rgba(18, 28, 48, ${shAlpha * 1.1})`);
  shG.addColorStop(1, `rgba(18, 28, 48, ${shAlpha * 0.45})`);
  ctx.fillStyle = shG;
  ctx.beginPath();
  ctx.moveTo(540, -100);
  ctx.lineTo(W + 200, -100);
  ctx.lineTo(W + 200, groundY);
  ctx.lineTo(620, groundY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  drawOrganicRoots(ctx, 255, groundY, 235, 305, 1, 0.92);
  drawOrganicRoots(ctx, 815, groundY, 130, 195, 1, feedU);

  // Multi-strand golden nutrient bridge underground
  drawBioFilament(ctx, [[255, 845], [440, 940], [630, 900], [815, 835]], 1, (t * 1.15) % 1, C.gold, C.cyan, 6.5);
  drawBioFilament(ctx, [[255, 895], [470, 995], [685, 955], [815, 865]], 0.7 + feedU * 0.3, (t * 1.15 + 0.4) % 1, C.amber, C.gold, 4.0);

  drawRichTree(ctx, 255, groundY, 475, 148, Math.sin(t * 1.2) * 0.015, C.teal);
  drawLabelPill(ctx, 255, 195, 'ANNE AĞAÇ', C.teal, '#FFFFFF', 1);

  const sapScale = lerp(0.76, 1.14, feedU);
  const droop = lerp(-0.24, 0.02, bloomPop);
  const sapColor = mixHex('#85866E', C.leafBright, feedU);
  const sx = 1 + Math.sin(clamp((t - T_YOLLUYOR) / 0.5) * Math.PI) * 0.14;
  const sy = 1 - Math.sin(clamp((t - T_YOLLUYOR) / 0.5) * Math.PI) * 0.12;
  drawRichTree(ctx, 815, groundY, 210 * sapScale, 68 * sapScale, droop, sapColor, sx, sy, feedU < 0.38);

  // Clean unobstructed FİDAN HUD (plenty of clear sky above sapling!)
  const pct = Math.round(lerp(15, 100, feedU));
  drawLabelPill(ctx, 815, 345, `FİDAN %${pct}`, feedU > 0.5 ? C.leafBright : C.cream, C.ink, 1);
  ctx.save();
  ctx.fillStyle = C.cream;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.roundRect(730, 386, 170, 32, 16); ctx.fill(); ctx.stroke();
  ctx.fillStyle = pct > 55 ? C.leafBright : C.red;
  ctx.beginPath(); ctx.roundRect(737, 392, Math.max(18, 156 * (pct / 100)), 20, 10); ctx.fill();
  ctx.restore();

  if (feedU > 0.02) {
    for (let i = 0; i < 6; i++) {
      const p = (t * 0.85 + i * 0.166) % 1;
      const nx = lerp(255, 815, p);
      const ny = lerp(845, 835, p) + Math.sin(p * Math.PI) * 62;
      ctx.save();
      ctx.fillStyle = C.gold;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(nx, ny, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

// SHOT 5: Urgent Beetle Swarm -> Crimson Alarm -> Hexagonal Cyan Bio-Shield
function renderShot5(ctx, t) {
  const atkU = clamp((t - T_SALDIRDIGINDA + 0.35) / 0.5);
  const sigU = clamp((t - T_SINYALI + 0.35) / 1.0);
  const shdPop = springPop((t - T_KALKANINI + 0.25) / 0.55);
  const shake = atkU > 0 && t < T_SINYALI ? Math.sin(t * 50) * 5.5 : 0;

  ctx.save();
  applyCamera(ctx, lerp(1.0, 1.05, shdPop), 0, 16, shake, 0);
  const groundY = 710;
  drawSkyWithSunbeams(ctx, groundY, t, mixHex(C.skyTop, '#C5A29E', 0.38), mixHex(C.skyBot, '#F6DCD3', 0.35), 0.18);
  drawSoilStrata(ctx, groundY, 700, t, 0.22);

  drawOrganicRoots(ctx, 270, groundY, 200, 295, 1, 0.55);
  drawOrganicRoots(ctx, 810, groundY, 200, 295, 1, shdPop * 0.95);

  drawRichTree(ctx, 270, groundY, 395, 122, Math.sin(t * 32) * 0.022 * (1 - shdPop * 0.4), '#658052');
  drawRichTree(ctx, 810, groundY, 395, 122, Math.sin(t * 1.5) * 0.014, C.teal);

  // 5 swarming beetles around left tree
  for (let i = 0; i < 5; i++) {
    const bx = 155 + (i % 4) * 52 + Math.sin(t * 6.5 + i * 1.8) * 16;
    const by = 325 + (i % 2) * 56 + Math.cos(t * 7 + i) * 14;
    drawRichBeetle(ctx, bx, by, Math.sin(t * 9 + i) * 0.22, 1.15, t * 34 + i);
  }

  if (atkU > 0.05) {
    const r = 115 + ((t * 130) % 90);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - (r - 115) / 90) * 0.8;
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.arc(270, 395, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Dual high-speed alarm conduits underground
  drawBioFilament(ctx, [[270, 840], [450, 925], [630, 885], [810, 835]], 1, (t * 2.2) % 1, sigU > 0 ? C.red : C.gold, C.red, 6.5);
  drawBioFilament(ctx, [[270, 890], [490, 980], [700, 945], [810, 865]], clamp(0.35 + sigU * 0.65), (t * 2.2 + 0.5) % 1, C.amber, C.red, 4.0);
  if (sigU > 0.02) {
    drawLabelPill(ctx, 540, 1020, 'TEHLİKE SİNYALİ!', C.red, '#FFFFFF', clamp(sigU * 2));
  }

  // Luminous hexagonal bio-shield dome on right tree!
  if (shdPop > 0.02) {
    const sx = 810, sy = 505, sr = 212 * shdPop;
    ctx.save();
    ctx.globalAlpha = 0.22 * shdPop;
    ctx.fillStyle = C.cyan;
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();

    // Inner hex lattice pattern inside shield dome
    ctx.save();
    ctx.beginPath(); ctx.arc(sx, sy, sr - 4, 0, Math.PI * 2); ctx.clip();
    ctx.globalAlpha = 0.28 * shdPop;
    ctx.strokeStyle = C.cyanSoft;
    ctx.lineWidth = 2.2;
    const hr = 44;
    for (let gx = sx - sr; gx <= sx + sr; gx += hr * 1.5) {
      for (let gy = sy - sr; gy <= sy + sr; gy += hr * 1.732) {
        const oy = ((Math.round((gx - sx) / (hr * 1.5)) % 2) !== 0) ? hr * 0.866 : 0;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const vx = gx + Math.cos(a) * hr * 0.86, vy = gy + oy + Math.sin(a) * hr * 0.86;
          if (k === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
        }
        ctx.closePath(); ctx.stroke();
      }
    }
    ctx.restore();

    ctx.globalAlpha = 0.95 * shdPop;
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 6.5;
    ctx.setLineDash([20, 12]);
    ctx.lineDashOffset = -t * 48;
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // Rebounding beetle with tiny impact spark on shield edge
    const bc = (t * 1.15) % 1;
    const hitX = 595;
    const bx = bc < 0.45 ? lerp(415, hitX, bc / 0.45) : lerp(hitX, 435, (bc - 0.45) / 0.55);
    const by = 460 - Math.sin(bc * Math.PI) * 45;
    drawRichBeetle(ctx, bx, by, bc < 0.45 ? Math.PI : -0.45 - (bc - 0.45) * 4, 1.15, t * 36);
    if (Math.abs(bc - 0.45) < 0.08) {
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(hitX, 445, 22, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    drawLabelPill(ctx, 810, 225, 'SAVUNMA KALKANI', C.cyan, C.ink, shdPop);
  }
  ctx.restore();
}

// SHOT 6: Epic Pull-Back 9-Tree Panoramic Living Organism + Firefly Spores Finale
const SHOT6_STRANDS = [
  { pts: [[80, 775], [290, 855], [540, 815], [790, 865], [1000, 775]], w: 6.0, speed: 0.90, delay: 0.00 },
  { pts: [[80, 865], [300, 965], [540, 935], [780, 975], [1000, 865]], w: 5.0, speed: 0.85, delay: 0.04, alt: true },
  { pts: [[210, 735], [540, 720], [870, 740]], w: 4.5, speed: 1.05, delay: 0.08 },
  { pts: [[140, 815], [375, 765], [610, 795], [935, 815]], w: 3.4, speed: 0.95, delay: 0.12, alt: true },
  { pts: [[155, 910], [405, 875], [675, 915], [925, 895]], w: 3.2, speed: 0.78, delay: 0.14 },
  { pts: [[290, 855], [420, 780], [540, 815], [665, 780], [790, 865]], w: 2.8, speed: 1.10, delay: 0.16, alt: true },
  { pts: [[50, 815], [220, 915], [540, 875], [860, 920], [1030, 810]], w: 2.6, speed: 0.88, delay: 0.18 },
];

function renderShot6(ctx, t, sStart) {
  const outU = easeInOutCubic((t - sStart) / 4.8);
  const canliU = easeOutCubic((t - T_CANLIDAN + 0.5) / 0.8);
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);

  ctx.save();
  applyCamera(ctx, lerp(1.24, 0.88, outU), 0, lerp(15, 25, outU));
  const groundY = 675;
  drawSkyWithSunbeams(ctx, groundY, t, C.twilightTop, C.twilightBot, 0.30);
  drawSoilStrata(ctx, groundY, 760, t);

  const treeXs = [70, 195, 315, 430, 540, 650, 765, 885, 1010];
  const treeHs = [225, 285, 345, 385, 435, 380, 340, 280, 220];
  const treeCols = [C.teal, C.moss, C.leafBright, C.teal, C.moss, C.leafBright, C.teal, C.moss, C.teal];

  for (let i = 0; i < treeXs.length; i++) {
    drawOrganicRoots(ctx, treeXs[i], groundY, 125, 225, 1, 0.75 + pulse * 0.25);
  }
  drawDenseMyceliumWeb(ctx, SHOT6_STRANDS, 1, t);

  // Subtle ambient pulse aura rising from forest floor
  ctx.save();
  ctx.globalAlpha = 0.14 + pulse * 0.12;
  const aura = ctx.createRadialGradient(540, groundY - 80, 20, 540, groundY - 80, 480);
  aura.addColorStop(0, C.gold);
  aura.addColorStop(1, 'rgba(255, 209, 102, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath(); ctx.arc(540, groundY - 80, 480, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  for (let i = 0; i < treeXs.length; i++) {
    const breath = 1 + Math.sin(t * 2.8 - Math.abs(i - 4) * 0.45) * 0.016;
    drawRichTree(ctx, treeXs[i], groundY, treeHs[i], treeHs[i] * 0.31, Math.sin(t * 1.4 + i) * 0.016, treeCols[i], breath, breath);
  }
  drawHeroMushroom(ctx, 465, groundY - 2, 0.80, 0.80, t, C.mushroom, 0.6);
  drawHeroMushroom(ctx, 615, groundY - 2, 0.88, 0.88, t, C.mushroom, 0.6);

  // Golden fireflies floating up in closing seconds
  for (let i = 0; i < 14; i++) {
    const fx = 100 + det(i * 31) * 880 + Math.sin(t * 1.7 + i) * 24;
    const fy = groundY - 40 - ((det(i * 17) * 320 + t * 28) % 360);
    ctx.save();
    ctx.globalAlpha = 0.45 + Math.sin(t * 4 + i) * 0.3;
    ctx.fillStyle = C.gold;
    ctx.beginPath(); ctx.arc(fx, fy, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawLabelPill(ctx, 540, 1035, 'TEK BİR DEV ORGANİZMA', C.gold, C.ink, 0.45 + canliU * 0.55);
  ctx.restore();
}

// ---------------- SLEEK TOP STORY PROGRESS BAR ----------------

function drawTopProgressBar(ctx, t, activeShotIdx) {
  const segCount = timings.shots.length;
  const totalW = 920;
  const gap = 10;
  const segW = (totalW - gap * (segCount - 1)) / segCount;
  const startX = (W - totalW) / 2;
  const y = 42;
  const h = 8;

  ctx.save();
  // Dark frosted backing pill so bars stay legible over both sky and dark lenses
  ctx.fillStyle = 'rgba(8, 12, 24, 0.34)';
  ctx.beginPath(); ctx.roundRect(startX - 16, y - 9, totalW + 32, h + 18, 13); ctx.fill();

  for (let i = 0; i < segCount; i++) {
    const sx = startX + i * (segW + gap);
    const sh = timings.shots[i];
    const fillU = i < activeShotIdx ? 1 : i > activeShotIdx ? 0 : clamp((t - sh.start) / Math.max(0.1, sh.end - sh.start));

    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.beginPath(); ctx.roundRect(sx, y, segW, h, 4); ctx.fill();

    if (fillU > 0.005) {
      ctx.fillStyle = i < activeShotIdx ? C.gold : C.cyan;
      ctx.beginPath(); ctx.roundRect(sx, y, Math.max(8, segW * fillU), h, 4); ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------- LOWER STUDIO DECK & SAFE-ZONE BACKDROP ----------------

function drawStudioDeck(ctx, t) {
  // Seamless tall vertical feather into nocturnal deck (zero seam at STAGE_BOTTOM)
  const feather = ctx.createLinearGradient(0, STAGE_BOTTOM - 170, 0, STAGE_BOTTOM + 20);
  feather.addColorStop(0, 'rgba(8, 12, 24, 0)');
  feather.addColorStop(1, C.deckTop);
  ctx.fillStyle = feather;
  ctx.fillRect(0, STAGE_BOTTOM - 170, W, 195);

  const bg = ctx.createLinearGradient(0, STAGE_BOTTOM, 0, H);
  bg.addColorStop(0, C.deckTop);
  bg.addColorStop(1, C.deckBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, STAGE_BOTTOM, W, H - STAGE_BOTTOM);

  // Subtle soft feathered ground shadow (no hard oval pill edge)
  ctx.save();
  ctx.translate(540, 1666);
  ctx.scale(1, 0.18);
  const sh = ctx.createRadialGradient(0, 0, 10, 0, 0, 175);
  sh.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
  sh.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath(); ctx.arc(0, 0, 175, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.save();
  for (let i = 0; i < 16; i++) {
    const sx = 80 + det(i * 41) * (W - 160);
    const sy = 1280 + det(i * 29) * 390 + Math.sin(t * 1.1 + i) * 8;
    ctx.globalAlpha = 0.16 + Math.sin(t * 2.8 + i) * 0.12;
    ctx.fillStyle = i % 2 === 0 ? C.cyan : C.gold;
    ctx.beginPath(); ctx.arc(sx, sy, 2.2 + det(i * 7) * 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------------- CRISP SHORT-CHUNK KINETIC CAPTIONS (y ~ 1192) ----------------

function drawLowerCaptions(ctx, t) {
  const gi = CAPTION_GROUPS.findIndex((g, i) => {
    const gStart = words[g.lines[0][0]]?.start ?? 0;
    const nextIdx = CAPTION_GROUPS[i + 1]?.lines?.[0]?.[0];
    const gEnd = i === CAPTION_GROUPS.length - 1 ? DURATION : (words[nextIdx]?.start ?? DURATION) - 0.01;
    return t >= gStart && t < gEnd;
  });
  if (gi < 0) return;
  const grp = CAPTION_GROUPS[gi];
  const cardStart = words[grp.lines[0][0]]?.start ?? 0;

  let baseFont = grp.big ? 62 : 52;
  ctx.save();
  const isKeyW = wi => wi === grp.key;
  for (; baseFont >= 38; baseFont -= 2) {
    ctx.font = `800 ${baseFont}px "PoppinsExtraBold", sans-serif`;
    const sp = baseFont * 0.30;
    const maxLineW = Math.max(...grp.lines.map(li =>
      li.reduce((sum, wi) => sum + ctx.measureText(displayWord(wi)).width + (isKeyW(wi) ? 34 : 0), 0) + Math.max(0, li.length - 1) * sp
    ));
    if (maxLineW <= 900) break;
  }

  const lineH = Math.round(baseFont * 1.30);
  const centerY = 1192;
  const firstLineY = grp.lines.length === 1 ? centerY : centerY - lineH * 0.5;
  const spaceW = baseFont * 0.30;
  ctx.font = `800 ${baseFont}px "PoppinsExtraBold", sans-serif`;
  ctx.textBaseline = 'middle';

  grp.lines.forEach((lineIndices, li) => {
    const cy = firstLineY + li * lineH;
    const widths = lineIndices.map(wi => ctx.measureText(displayWord(wi)).width);
    const totalW = widths.reduce((sum, w, idx) => sum + w + (isKeyW(lineIndices[idx]) ? 34 : 0), 0) + Math.max(0, widths.length - 1) * spaceW;
    let cx = W / 2 - totalW / 2;

    lineIndices.forEach((wi, pos) => {
      const wObj = words[wi];
      if (!wObj) return;
      const txt = displayWord(wi);
      const wW = widths[pos];
      const key = isKeyW(wi);
      const padSide = key ? 17 : 0;
      cx += padSide;

      const u = clamp((t - wObj.start) / 0.14);
      const active = t >= wObj.start;
      const pop = active ? springPop(u) : 0;
      const scale = active ? lerp(0.88, key ? (grp.bigKey ? 1.11 : 1.07) : 1.03, pop) : 0.97;
      const yLift = active ? (1 - easeOutCubic(u)) * 8 : (1 - easeOutCubic(clamp((t - cardStart) / 0.12))) * 5;

      ctx.save();
      ctx.translate(cx + wW / 2, cy + yLift);
      ctx.scale(scale, scale);

      if (key && active) {
        ctx.save();
        ctx.fillStyle = C.red;
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.roundRect(-wW / 2 - 12, -baseFont * 0.56, wW + 24, baseFont * 1.12, 13);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = Math.max(7.5, baseFont * 0.16);
      ctx.textAlign = 'center';
      ctx.strokeText(txt, 0, 0);

      ctx.fillStyle = !active ? 'rgba(255,255,255,0.48)' : key ? '#FFFFFF' : C.gold;
      if (active && !key && t > wObj.end + 0.14) ctx.fillStyle = '#FFFFFF';
      ctx.fillText(txt, 0, 0);
      ctx.restore();

      cx += wW + padSide + spaceW;
    });
  });
  ctx.restore();
}

// ---------------- EXPRESSIVE ARTICULATED QUDO OWL PRESENTER ----------------

function solve2BoneArm(origin, target, len1, len2, dirHint) {
  let dx = target[0] - origin[0];
  let dy = target[1] - origin[1];
  let d = Math.hypot(dx, dy);
  if (d < 1e-4) {
    dx = dirHint[0]; dy = dirHint[1]; d = Math.hypot(dx, dy) || 1;
  }
  const minD = Math.abs(len1 - len2) + 4;
  const maxD = (len1 + len2) * 0.985;
  const clamped = Math.max(minD, Math.min(maxD, d));
  const ux = dx / d, uy = dy / d;
  const q = (len1 * len1 - len2 * len2 + clamped * clamped) / (2 * clamped);
  const h = Math.sqrt(Math.max(0, len1 * len1 - q * q));
  const c1 = [origin[0] + q * ux - h * uy, origin[1] + q * uy + h * ux];
  const c2 = [origin[0] + q * ux + h * uy, origin[1] + q * uy - h * ux];
  const s1 = (c1[0] - origin[0]) * dirHint[0] + (c1[1] - origin[1]) * dirHint[1];
  const s2 = (c2[0] - origin[0]) * dirHint[0] + (c2[1] - origin[1]) * dirHint[1];
  const elbow = s1 >= s2 ? c1 : c2;
  return [origin, elbow, [origin[0] + ux * clamped, origin[1] + uy * clamped]];
}

function drawOwlHand(ctx, wx, wy, angle, side, pose = 'open', magScale = 0) {
  ctx.save();
  ctx.translate(wx, wy);
  ctx.rotate(angle);
  if (side < 0) ctx.scale(-1, 1);

  ctx.fillStyle = C.featherBrown;
  ctx.strokeStyle = C.owlInk;
  ctx.lineWidth = 4.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Draw magnifying glass smoothly scaled ONLY during active inspection gestures (never at rest!)
  if (magScale > 0.06) {
    ctx.save();
    ctx.translate(9, -3);
    ctx.rotate(lerp(1.4, 0.42, clamp(magScale)));
    ctx.scale(magScale, magScale);
    ctx.fillStyle = C.owlInk;
    ctx.beginPath(); ctx.roundRect(-3.5, -14, 7, 22, 3); ctx.fill();
    ctx.fillStyle = C.lens;
    ctx.strokeStyle = C.brass;
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(0, -38, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = C.owlInk;
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.arc(0, -38, 25, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(0, -38, 14, -2.3, -1.4); ctx.stroke();
    ctx.restore();
  }

  if (pose === 'rest') {
    ctx.beginPath(); ctx.ellipse(2, 0, 12.5, 9.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(4, -4); ctx.lineTo(10, -3.5); ctx.moveTo(4, 3); ctx.lineTo(10, 3.5); ctx.stroke();
  } else if (pose === 'point') {
    ctx.beginPath(); ctx.ellipse(0, 0, 12.5, 10.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(7, -4.5); ctx.lineTo(25, -7); ctx.arc(25, -3, 4, -Math.PI / 2, Math.PI / 2); ctx.lineTo(7, 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (pose === 'stop') {
    ctx.beginPath(); ctx.roundRect(-11.5, -18, 23, 28, 10); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.moveTo(-3.5, -14); ctx.lineTo(-3.5, -3.5); ctx.moveTo(3.5, -14); ctx.lineTo(3.5, -3.5); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.ellipse(2, 0, 13, 10.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    for (const [fx, fy] of [[12, -7], [16, 0], [12, 7]]) {
      ctx.beginPath(); ctx.ellipse(fx, fy, 5.8, 3.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawOwlArm(ctx, shoulder, target, len1, len2, dirHint, side, handPose, magScale = 0) {
  const [sh, el, wr] = solve2BoneArm(shoulder, target, len1, len2, dirHint);
  // Subtle organic curve midpoint blend so arms bend like supple fabric/feathers
  const midC = [el[0] * 0.98 + (sh[0] + wr[0]) * 0.01, el[1] * 0.98 + (sh[1] + wr[1]) * 0.01];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = C.owlInk; ctx.lineWidth = 27;
  ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.quadraticCurveTo(lerp(sh[0], midC[0], 0.55), lerp(sh[1], midC[1], 0.55), el[0], el[1]); ctx.stroke();
  ctx.strokeStyle = C.sleeveCream; ctx.lineWidth = 18.5;
  ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.quadraticCurveTo(lerp(sh[0], midC[0], 0.55), lerp(sh[1], midC[1], 0.55), el[0], el[1]); ctx.stroke();

  ctx.strokeStyle = C.owlInk; ctx.lineWidth = 21;
  ctx.beginPath(); ctx.moveTo(el[0], el[1]); ctx.lineTo(wr[0], wr[1]); ctx.stroke();
  ctx.strokeStyle = C.featherBrown; ctx.lineWidth = 13.5;
  ctx.beginPath(); ctx.moveTo(el[0], el[1]); ctx.lineTo(wr[0], wr[1]); ctx.stroke();

  const cuffAngle = Math.atan2(el[1] - sh[1], el[0] - sh[0]);
  ctx.save();
  ctx.translate(el[0], el[1]);
  ctx.rotate(cuffAngle);
  ctx.fillStyle = C.sleeveCream;
  ctx.strokeStyle = C.owlInk;
  ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.roundRect(-8.5, -11, 12, 22, 4.5); ctx.fill(); ctx.stroke();
  ctx.restore();

  const handAngle = Math.atan2(wr[1] - el[1], wr[0] - el[0]);
  drawOwlHand(ctx, wr[0], wr[1], handAngle, side, handPose, magScale);
  ctx.restore();
}

const inWin = (t, start, dur) => t >= start && t <= start + dur;

function getOwlBehavior(t, si, level) {
  const breathL = Math.sin(t * 2.2) * 2.5;
  const breathR = Math.cos(t * 2.0) * 2.5;
  const beat = Math.sin(t * 6.8) * (2.5 + level * 8);

  let lOff = [-22, 82 + breathL];
  let rOff = [28, 76 + breathR];
  let lPose = 'rest';
  let rPose = 'rest';
  let showMag = false;
  let look = [0, -0.22];
  let expr = 'curious';

  // Story-beat choreography (gaze + facial expression + rest-first gestures)
  if (t < 1.35) {
    look = [0, 0];
    expr = 'surprised';
    if (inWin(t, T_DUR, 1.05)) { lOff = [-66, 20 - beat * 0.35]; lPose = 'stop'; }
  } else if (t < T_AYAKLARININ) {
    look = [-0.25, -0.28];
    expr = 'curious';
  } else if (t < timings.shots[0].end) {
    look = [0, -0.28];
    expr = t > T_INTERNET ? 'excited' : 'surprised';
    if (inWin(t, T_INTERNET - 0.15, 1.50)) {
      rOff = [86, -4 - level * 7]; rPose = 'magnifier'; showMag = true;
    }
  } else if (si === 1) {
    look = [0, -0.32];
    expr = t > T_IPLIGI ? 'curious' : 'excited';
    if (inWin(t, T_MANTARLAR - 0.15, 1.45)) { lOff = [-68, 24 - beat * 0.35]; lPose = 'open'; }
    else if (inWin(t, T_IPLIGI - 0.35, 1.65)) { rOff = [82, 12 - beat * 0.3]; rPose = 'magnifier'; showMag = true; }
  } else if (si === 2) {
    expr = (t >= T_HAYIR - 0.1 && t < T_SEKERI) ? 'serious' : 'excited';
    look = t < T_HAYIR ? [0, 0] : t < T_MINERAL ? [-0.38, -0.26] : [0.38, -0.26];
    if (inWin(t, T_HAYIR - 0.1, 1.1)) { lOff = [-70, 18 + Math.sin(t * 12) * 5]; lPose = 'stop'; }
    else if (inWin(t, T_SEKERI - 0.15, 1.35)) { lOff = [-70, 22 - beat * 0.3]; lPose = 'open'; }
    else if (inWin(t, T_MINERAL - 0.25, 1.45)) { rOff = [78, 16 - beat * 0.3]; rPose = 'magnifier'; showMag = true; }
  } else if (si === 3) {
    expr = t > T_BESIN ? 'warm' : 'surprised';
    look = t < T_BESIN ? [0.35, -0.28] : [-0.20, -0.28];
    if (inWin(t, T_BESIN - 0.2, 1.55)) { rOff = [80, 22 - beat * 0.35]; rPose = 'point'; }
  } else if (si === 4) {
    expr = t < T_KALKANINI ? 'serious' : 'excited';
    look = t < T_SINYALI ? [-0.40, -0.26] : [0.40, -0.26];
    if (inWin(t, T_KALKANINI - 0.2, 1.45)) { lOff = [-68, 18]; lPose = 'stop'; }
  } else {
    // Finale: warm smile -> direct viewer gaze + signature wink on "başka gözle bak!"
    if (t >= T_BAK - 0.25) {
      expr = 'wink';
      look = [0, 0];
      rOff = [80, 10 - beat * 0.25];
      rPose = 'magnifier';
      showMag = true;
    } else if (t >= T_CANLIDAN - 0.3) {
      expr = 'warm';
      look = [0, -0.18];
      lOff = [-72, 22 - beat * 0.25];
      lPose = 'open';
    } else {
      expr = 'warm';
      look = [0, -0.25];
    }
  }

  return { lOff, rOff, lPose, rPose, showMag, look, expr };
}

function drawOwlDynamicEyes(ctx, imgX0, imgY0, targetW, targetH, lookX, lookY, expr, blinkAmt, t) {
  const eyeDefs = [
    { x: imgX0 + rigMeta.leftEye[0] * targetW, y: imgY0 + rigMeta.leftEye[1] * targetH, isRight: false },
    { x: imgX0 + rigMeta.rightEye[0] * targetW, y: imgY0 + rigMeta.rightEye[1] * targetH, isRight: true },
  ];
  const rLens = rigMeta.eyeRadius * targetH;

  for (const eye of eyeDefs) {
    const isWinkEye = expr === 'wink' && eye.isRight;
    if (isWinkEye || blinkAmt > 0.72) {
      // Clean warm sclera backing + crisp expressive curved happy/blink arc
      ctx.save();
      ctx.fillStyle = '#FAF8F2';
      ctx.beginPath(); ctx.arc(eye.x, eye.y, rLens * 0.74, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = C.owlInk;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (isWinkEye) {
        ctx.arc(eye.x, eye.y + 4, rLens * 0.44, Math.PI * 1.12, Math.PI * 1.88);
      } else {
        ctx.arc(eye.x, eye.y - 2, rLens * 0.44, Math.PI * 0.12, Math.PI * 0.88);
      }
      ctx.stroke();
      ctx.restore();
      continue;
    }

    // Tracked crisp dark pupil + warm double catchlight
    const px = eye.x + lookX * 5.2;
    const py = eye.y + lookY * 4.5;
    const pScale = expr === 'surprised' ? 0.90 : expr === 'serious' ? 0.94 : 1.0;
    const pr = 11.2 * pScale;

    ctx.save();
    // Clip eyelids inside lens interior
    ctx.beginPath(); ctx.arc(eye.x, eye.y, rLens * 0.76, 0, Math.PI * 2); ctx.clip();

    ctx.fillStyle = '#251F1B';
    ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();

    // Primary and secondary bright white eye catchlights
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(px - 3.6, py - 3.6, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(px + 3.4, py + 3.2, 1.6, 0, Math.PI * 2); ctx.fill();

    // Partial blink eyelid drop or warm happy lower cheek crescent
    if (blinkAmt > 0.05) {
      ctx.fillStyle = '#F5EFE0';
      ctx.fillRect(eye.x - rLens, eye.y - rLens, rLens * 2, rLens * 1.6 * blinkAmt);
      ctx.strokeStyle = C.owlInk; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(eye.x - rLens, eye.y - rLens + rLens * 1.6 * blinkAmt);
      ctx.lineTo(eye.x + rLens, eye.y - rLens + rLens * 1.6 * blinkAmt); ctx.stroke();
    } else if (expr === 'warm' || expr === 'wink') {
      ctx.fillStyle = '#FAF8F2';
      ctx.beginPath(); ctx.arc(eye.x, eye.y + 18, rLens * 0.65, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = C.owlInk; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(eye.x, eye.y + 18, rLens * 0.65, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    }
    ctx.restore();
  }

  // Expressive dark brown/ink eyebrows floating cleanly just above glasses rim
  const browY = imgY0 + 0.165 * targetH;
  const browOffsets = [
    { x: eyeDefs[0].x, side: -1 },
    { x: eyeDefs[1].x, side: 1 },
  ];
  ctx.save();
  ctx.strokeStyle = C.owlInk;
  ctx.lineWidth = 5.2;
  ctx.lineCap = 'round';
  for (const b of browOffsets) {
    let dy = 0, tilt = 0;
    if (expr === 'surprised') { dy = -6; tilt = -0.18 * b.side; }
    else if (expr === 'curious') { dy = b.side > 0 ? -4 : 1; tilt = b.side > 0 ? -0.12 : 0.05; }
    else if (expr === 'serious') { dy = 3; tilt = 0.24 * b.side; }
    else if (expr === 'excited' || expr === 'warm' || expr === 'wink') { dy = -3; tilt = -0.10 * b.side; }
    ctx.save();
    ctx.translate(b.x, browY + dy);
    ctx.rotate(tilt);
    ctx.beginPath(); ctx.moveTo(-13, 0); ctx.quadraticCurveTo(0, -4, 13, 0); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

let smoothL = [-22, 82];
let smoothR = [28, 76];
let smoothLook = [0, 0];
let smoothMag = 0;

function drawArticulatedOwl(ctx, t, frameIdx, si) {
  const level = speechLevels[Math.min(frameIdx, speechLevels.length - 1)] || 0;
  let torso = eyeBlankSprites.closed;
  if (level >= 0.30) torso = eyeBlankSprites.open;
  else if (level >= 0.12) torso = eyeBlankSprites.mid;

  // Natural smooth multi-frame blink every ~3.2s
  const blinkPhase = (t + 0.7) % 3.2;
  let blinkAmt = 0;
  if (blinkPhase > 3.04) {
    const u = (blinkPhase - 3.04) / 0.16;
    blinkAmt = Math.sin(u * Math.PI);
  }

  const beh = getOwlBehavior(t, si, level);
  smoothL[0] = lerp(smoothL[0], beh.lOff[0], 0.20);
  smoothL[1] = lerp(smoothL[1], beh.lOff[1], 0.20);
  smoothR[0] = lerp(smoothR[0], beh.rOff[0], 0.20);
  smoothR[1] = lerp(smoothR[1], beh.rOff[1], 0.20);
  smoothLook[0] = lerp(smoothLook[0], beh.look[0], 0.16);
  smoothLook[1] = lerp(smoothLook[1], beh.look[1], 0.16);
  smoothMag = lerp(smoothMag, beh.showMag ? 1 : 0, 0.22);

  const bob = Math.sin(t * 2.6) * 2.8 - level * 5.0;
  const nod = (beh.expr === 'serious' ? 0.015 : 0) + Math.sin(t * 3.1) * (0.012 + level * 0.020);
  const sx = 1 - level * 0.022;
  const sy = 1 + level * 0.032;

  const targetH = 365;
  const targetW = (torso.width / torso.height) * targetH;
  const cx = 540;
  const bottomY = 1660 + bob;

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.rotate(nod);
  ctx.scale(sx, sy);

  const imgX0 = -targetW / 2;
  const imgY0 = -targetH;
  const shL = [imgX0 + rigMeta.leftShoulder[0] * targetW, imgY0 + rigMeta.leftShoulder[1] * targetH];
  const shR = [imgX0 + rigMeta.rightShoulder[0] * targetW, imgY0 + rigMeta.rightShoulder[1] * targetH];

  const targetL = [shL[0] + smoothL[0], shL[1] + smoothL[1]];
  const targetR = [shR[0] + smoothR[0], shR[1] + smoothR[1]];

  drawOwlArm(ctx, shL, targetL, 48, 45, [-0.8, 0.8], -1, beh.lPose, 0);
  drawOwlArm(ctx, shR, targetR, 48, 45, [0.8, 0.8], 1, beh.rPose, smoothMag);
  ctx.drawImage(torso, imgX0, imgY0, targetW, targetH);
  drawOwlDynamicEyes(ctx, imgX0, imgY0, targetW, targetH, smoothLook[0], smoothLook[1], beh.expr, blinkAmt, t);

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
  const transU = si > 0 ? clamp((t - shotStart) / 0.30) : 1;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = C.deckTop;
  ctx.fillRect(0, 0, W, H);

  // Clip stage smoothly above lower studio deck so camera motion never intrudes behind captions/owl
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, STAGE_BOTTOM);
  ctx.clip();

  if (transU < 1 && si > 0) {
    const outE = easeInOutCubic(transU);
    ctx.save();
    ctx.globalAlpha = 1 - outE;
    ctx.translate(W / 2, 580);
    ctx.scale(lerp(1.0, 1.05, outE), lerp(1.0, 1.05, outE));
    ctx.translate(-W / 2, -580);
    SCENE_FNS[si - 1](ctx, t, timings.shots[si - 1].start);
    ctx.restore();
  }
  ctx.save();
  const inE = easeOutCubic(transU);
  ctx.globalAlpha = inE;
  ctx.translate(W / 2, 580);
  ctx.scale(lerp(0.96, 1.0, inE), lerp(0.96, 1.0, inE));
  ctx.translate(-W / 2, -580);
  SCENE_FNS[si](ctx, t, shotStart);
  ctx.restore();

  ctx.restore(); // end stage clip

  drawStudioDeck(ctx, t);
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
