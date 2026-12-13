#!/usr/bin/env node
/**
 * 9:16 (1080x1920 @ 30fps) local B5-style Code Engine renderer for Qudo Owl Shorts:
 * "Ormanın Gizli İnterneti: Mantarlar & Bitkiler"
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

const W = 1080;
const H = 1920;
const FPS = 30;

// Register verified 100% Turkish-safe fonts
GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/b5/example/assets/fonts/Instrument-Sans-1.ttf'), 'InstrumentSans');
GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/fonts/Poppins-Bold.ttf'), 'PoppinsBold');
GlobalFonts.registerFromPath(path.join(SKILL_ROOT, 'assets/fonts/Nunito.ttf'), 'Nunito');

const timings = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/timings.json'), 'utf8'));
const words = JSON.parse(fs.readFileSync(path.join(DIR, 'audio/words.json'), 'utf8'));
const DURATION = timings.duration;
const TOTAL_FRAMES = Math.ceil(DURATION * FPS);

// Load paper texture + owl sprites
const paperImg = await loadImage(path.join(SKILL_ROOT, 'assets/b5/example/assets/paper.png'));
const owlSprites = {
  closed: await loadImage(path.join(DIR, 'sprites/owl_closed.png')),
  mid: await loadImage(path.join(DIR, 'sprites/owl_mid.png')),
  open: await loadImage(path.join(DIR, 'sprites/owl_open.png')),
  blink: await loadImage(path.join(DIR, 'sprites/owl_blink.png')),
};

// Palette matching Qudo Owl & B5 editorial paper
const C = {
  paper: '#EBE7E1',
  ink: '#1E1915',
  muted: '#B5AFA7',
  red: '#D7372C',
  teal: '#1F5A58',
  cyan: '#54D6C8',
  amber: '#E3A93A',
  gold: '#F4C95D',
  moss: '#4F8A5B',
  leafLight: '#76B065',
  soilTop: '#4A362B',
  soilDeep: '#2C1F19',
  cream: '#F7F1E3',
  mushroomCap: '#C84B31',
  skySoft: '#DDE8E4',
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
  return 1 - Math.exp(-6.5 * t) * Math.cos(10.5 * t);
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

// Speech RMS levels with large maxBuffer (safe for >60s audio)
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
    levels[f] = count ? Math.min(1, Math.sqrt(sum / count) * 4.5) : 0;
  }
  return levels;
}

const speechLevels = computeSpeechLevels(path.join(DIR, 'audio/narration.wav'), DURATION, FPS);

// Exact 91-word semantic caption groups (covering indices 0..90)
const CAPTION_GROUPS = [
  { lines: [[0, 1], [2, 3, 4]], key: 3 },
  { lines: [[5, 6, 7], [8, 9, 10, 11, 12]], key: 10 },
  { lines: [[13, 14, 15], [16, 17, 18]], key: 18 },
  { lines: [[19, 20, 21], [22, 23, 24]], key: 21 },
  { lines: [[25, 26, 27], [28, 29, 30, 31]], key: 31 },
  { lines: [[32, 33, 34], [35, 36, 37, 38, 39, 40]], key: 33 },
  { lines: [[41, 42], [43, 44]], key: 44 },
  { lines: [[45, 46, 47, 48, 49], [50, 51, 52, 53, 54]], key: 53 },
  { lines: [[55, 56, 57, 58], [59, 60, 61, 62, 63]], key: 59 },
  { lines: [[64, 65, 66], [67, 68, 69]], key: 67 },
  { lines: [[70, 71, 72, 73, 74, 75], [76, 77, 78, 79, 80, 81, 82]], key: 81 },
  { lines: [[83, 84, 85], [86, 87, 88, 89, 90]], key: 87 },
];

const DISPLAY_SUFFIX = { 30: '?', 31: '!', 90: '!' };
const displayWord = idx => (words[idx]?.word || '') + (DISPLAY_SUFFIX[idx] || '');

const SHOT_BADGES = [
  { shot: 1, title: 'GİZLİ İNTERNET' },
  { shot: 2, title: 'MİSELYUM AĞI' },
  { shot: 3, title: 'ADİL TAKAS' },
  { shot: 4, title: 'ANNE AĞAÇ' },
  { shot: 5, title: 'TEHLİKE ALARMI' },
  { shot: 6, title: 'TEK ORGANİZMA' },
];

// Key word timestamps driving animated scene events
const T_SOIL_OPEN = wordAt('ayaklarının', 0, 4.29);
const T_NET_GLOW = wordAt('internet', 0, 5.74);
const T_MUSHROOM_POP = wordAt('mantarlar', 0, 10.01);
const T_HYPHAE_WRAP = wordAt('iplikleri', 0, 13.03);
const T_HAYIR = wordAt('hayır', 0, 18.98);
const T_SUGAR_FLOW = wordAt('şeker', 0, 21.06);
const T_MINERAL_FLOW = wordAt('mineral', 0, 23.41);
const T_FEED_SAPLING = wordAt('besin', 0, 31.45);
const T_BUG_ATTACK = wordAt('saldırdığında', 0, 34.44);
const T_ALARM_PULSE = wordAt('sinyali', 0, 35.55);
const T_SHIELD_UP = wordAt('savunma', 0, 40.31);
const T_ORGANISM = wordAt('organizmadan', 0, 47.06);

// Helper drawing primitives
function drawInkTree(ctx, x, groundY, h, canopyR, sway = 0, tint = C.moss, shade = 0) {
  ctx.save();
  ctx.translate(x, groundY);
  ctx.rotate(sway);

  // Trunk
  ctx.fillStyle = '#6D4C3D';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-h * 0.08, 0);
  ctx.quadraticCurveTo(-h * 0.05, -h * 0.45, -h * 0.04, -h * 0.72);
  ctx.lineTo(h * 0.04, -h * 0.72);
  ctx.quadraticCurveTo(h * 0.05, -h * 0.45, h * 0.08, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Branches
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-h * 0.02, -h * 0.48);
  ctx.lineTo(-canopyR * 0.42, -h * 0.68);
  ctx.moveTo(h * 0.02, -h * 0.54);
  ctx.lineTo(canopyR * 0.42, -h * 0.72);
  ctx.stroke();

  // Layered canopy blobs
  const blobs = [
    [-canopyR * 0.42, -h * 0.75, canopyR * 0.62],
    [canopyR * 0.42, -h * 0.74, canopyR * 0.60],
    [0, -h * 0.92, canopyR * 0.78],
  ];
  ctx.fillStyle = tint;
  for (const [bx, by, br] of blobs) {
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Re-fill inner center without internal stroke clutter
  ctx.fillStyle = tint;
  for (const [bx, by, br] of blobs) {
    ctx.beginPath();
    ctx.arc(bx, by, br - 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Highlight arc
  ctx.fillStyle = shade > 0.5 ? 'rgba(30,25,21,0.22)' : 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.arc(-canopyR * 0.16, -h * 0.96, canopyR * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawRoots(ctx, x, groundY, spanW, depthH, progress = 1, glow = 0) {
  ctx.save();
  ctx.translate(x, groundY);
  const branches = [
    [-0.10, 0.25, -0.45, 0.72, -0.78, 0.92],
    [-0.04, 0.35, -0.18, 0.80, -0.30, 1.00],
    [0.05, 0.32, 0.22, 0.78, 0.35, 0.98],
    [0.12, 0.24, 0.48, 0.70, 0.80, 0.90],
  ];
  ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2, x3, y3] of branches) {
    ctx.strokeStyle = glow > 0 ? mixHex('#7D5C48', '#E3A93A', glow * 0.55) : '#7D5C48';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    const px1 = x1 * spanW * progress;
    const py1 = y1 * depthH * progress;
    const px2 = x2 * spanW * progress;
    const py2 = y2 * depthH * progress;
    const px3 = x3 * spanW * progress;
    const py3 = y3 * depthH * progress;
    ctx.bezierCurveTo(px1, py1, px2, py2, px3, py3);
    ctx.stroke();

    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.restore();
}

function drawSoilCrossSection(ctx, groundY, bottomY, openU = 1) {
  const h = Math.max(0, (bottomY - groundY) * openU);
  if (h < 4) return;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(70, groundY, W - 140, h, [8, 8, 28, 28]);
  ctx.clip();

  const grad = ctx.createLinearGradient(0, groundY, 0, bottomY);
  grad.addColorStop(0, C.soilTop);
  grad.addColorStop(1, C.soilDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(70, groundY, W - 140, h);

  // Subtle soil strata & pebbles
  ctx.fillStyle = 'rgba(255,245,230,0.06)';
  for (let i = 0; i < 14; i++) {
    const px = 110 + ((i * 197) % 860);
    const py = groundY + 45 + ((i * 131) % 390);
    ctx.beginPath();
    ctx.ellipse(px, py, 14 + (i % 3) * 8, 7 + (i % 2) * 4, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Grass line + ink border
  ctx.save();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(70, groundY, W - 140, h, [8, 8, 28, 28]);
  ctx.stroke();

  ctx.fillStyle = C.moss;
  ctx.beginPath();
  ctx.roundRect(66, groundY - 12, W - 132, 24, 12);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawGlowingFilament(ctx, pts, progress, pulsePhase, color = C.gold, glowColor = C.cyan, width = 5) {
  if (progress <= 0.01) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawCurve = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const mx = (prev[0] + cur[0]) / 2;
      const my = (prev[1] + cur[1]) / 2;
      ctx.quadraticCurveTo(prev[0], prev[1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  };

  // Glow aura
  ctx.globalAlpha = 0.28 * progress;
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = width * 3.2;
  drawCurve();
  ctx.stroke();

  // Core filament
  ctx.globalAlpha = 0.92 * progress;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  drawCurve();
  ctx.stroke();

  // Traveling signal dot
  if (progress > 0.6) {
    const segIdx = Math.floor(pulsePhase * (pts.length - 1)) % (pts.length - 1);
    const localT = (pulsePhase * (pts.length - 1)) % 1;
    const pA = pts[segIdx];
    const pB = pts[segIdx + 1];
    const sx = lerp(pA[0], pB[0], localT);
    const sy = lerp(pA[1], pB[1], localT);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(sx, sy, width * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMushroom(ctx, x, groundY, scale = 1, capColor = C.mushroomCap) {
  if (scale <= 0.01) return;
  ctx.save();
  ctx.translate(x, groundY);
  ctx.scale(scale, scale);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';

  // Stem
  ctx.fillStyle = C.cream;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.quadraticCurveTo(-18, -60, -14, -90);
  ctx.lineTo(14, -90);
  ctx.quadraticCurveTo(18, -60, 22, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cap
  ctx.fillStyle = capColor;
  ctx.beginPath();
  ctx.moveTo(-64, -84);
  ctx.bezierCurveTo(-66, -158, 66, -158, 64, -84);
  ctx.quadraticCurveTo(0, -70, -64, -84);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cream spots
  ctx.fillStyle = C.cream;
  for (const [sx, sy, sr] of [[-24, -112, 10], [18, -122, 12], [2, -98, 7], [-38, -96, 6]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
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
  const pw = tw + 36 + arrowSpace;
  const ph = 48;
  ctx.fillStyle = bg;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x - pw / 2, y - ph / 2, pw, ph, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  const textX = arrowDir ? x - arrowSpace * 0.45 : x;
  ctx.fillText(text, textX, y + 1);

  if (arrowDir) {
    const ax = x + tw / 2 + 4;
    const dir = arrowDir === 'up' ? -1 : 1;
    ctx.strokeStyle = fg;
    ctx.lineWidth = 3.8;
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

  // Buzzing wings
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 3;
  const wy = Math.sin(wingPhase) * 6;
  ctx.beginPath();
  ctx.ellipse(-6, -14 + wy, 14, 7, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Body
  ctx.fillStyle = C.red;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Head + antennae
  ctx.fillStyle = C.ink;
  ctx.beginPath();
  ctx.arc(-16, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-22, -4);
  ctx.lineTo(-30, -10);
  ctx.moveTo(-22, 4);
  ctx.lineTo(-30, 10);
  ctx.stroke();
  ctx.restore();
}

// ---------------- 6 STORYTELLING SCENES ----------------

function renderShot1(ctx, t, sStart) {
  const groundY = 850;
  const bottomY = 1320;
  const sway = Math.sin(t * 1.4) * 0.025;

  // Soft horizon backdrop hill
  ctx.save();
  ctx.fillStyle = '#DFE5DD';
  ctx.beginPath();
  ctx.ellipse(540, groundY, 440, 220, 0, Math.PI, 0);
  ctx.fill();
  ctx.restore();

  const soilOpen = easeOutCubic((t - T_SOIL_OPEN) / 0.55);
  const netGlow = easeOutCubic((t - T_NET_GLOW) / 0.70);

  drawSoilCrossSection(ctx, groundY, bottomY, soilOpen);

  if (soilOpen > 0.1) {
    drawRoots(ctx, 290, groundY + 8, 220, 290, soilOpen, netGlow);
    drawRoots(ctx, 790, groundY + 8, 220, 290, soilOpen, netGlow);
  }

  if (netGlow > 0.05) {
    const pulse = (t * 0.9) % 1;
    drawGlowingFilament(ctx, [[290, 960], [410, 1050], [540, 1020], [670, 1080], [790, 975]], netGlow, pulse, C.gold, C.cyan, 6);
    drawGlowingFilament(ctx, [[245, 1040], [380, 1160], [550, 1140], [710, 1185], [825, 1055]], netGlow, (pulse + 0.4) % 1, C.cyan, C.gold, 4.5);
    drawGlowingFilament(ctx, [[320, 910], [490, 955], [640, 935], [765, 920]], netGlow, (pulse + 0.7) % 1, C.gold, C.cyan, 4);
    drawLabelPill(ctx, 540, 1230, 'YER ALTI AĞI', C.gold, C.ink, netGlow);
  }

  drawInkTree(ctx, 290, groundY, 370, 115, sway, C.moss);
  drawInkTree(ctx, 790, groundY, 340, 105, -sway * 0.9, C.teal);
  drawMushroom(ctx, 540, groundY - 4, springPop((t - T_NET_GLOW + 0.2) / 0.45) * 0.68);
}

function renderShot2(ctx, t) {
  const groundY = 815;
  const bottomY = 1320;
  drawSoilCrossSection(ctx, groundY, bottomY, 1);

  const mushPop = springPop((t - T_MUSHROOM_POP) / 0.50);
  const wrapU = easeOutCubic((t - T_HYPHAE_WRAP) / 1.1);

  drawRoots(ctx, 240, groundY + 8, 190, 320, 1, wrapU);
  drawRoots(ctx, 840, groundY + 8, 190, 320, 1, wrapU);

  // Branching hyphae radiating from center mushroom
  if (wrapU > 0.02) {
    const p = (t * 0.85) % 1;
    drawGlowingFilament(ctx, [[540, 840], [450, 910], [340, 945], [240, 980]], wrapU, p, C.cream, C.gold, 6);
    drawGlowingFilament(ctx, [[540, 860], [445, 1015], [325, 1090], [220, 1065]], wrapU, (p + 0.35) % 1, C.gold, C.cyan, 5);
    drawGlowingFilament(ctx, [[540, 840], [630, 915], [740, 955], [840, 985]], wrapU, (p + 0.2) % 1, C.cream, C.gold, 6);
    drawGlowingFilament(ctx, [[540, 865], [645, 1030], [755, 1105], [855, 1070]], wrapU, (p + 0.55) % 1, C.gold, C.cyan, 5);

    // Synaptic wrap nodes on roots
    for (const [nx, ny] of [[240, 980], [220, 1065], [840, 985], [855, 1070]]) {
      const r = (9 + Math.sin(t * 7 + nx) * 2) * wrapU;
      ctx.save();
      ctx.fillStyle = C.cyan;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(nx, ny, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    drawLabelPill(ctx, 540, 1215, 'MİSELYUM İPLİKLERİ', C.cream, C.ink, wrapU);
  }

  drawInkTree(ctx, 240, groundY, 310, 92, Math.sin(t * 1.2) * 0.02, C.moss);
  drawInkTree(ctx, 840, groundY, 310, 92, -Math.sin(t * 1.2) * 0.02, C.moss);
  drawMushroom(ctx, 540, groundY - 4, 0.35 + mushPop * 1.15);
}

function renderShot3(ctx, t) {
  const groundY = 885;
  const bottomY = 1320;
  drawSoilCrossSection(ctx, groundY, bottomY, 1);

  const sugarU = easeOutCubic((t - T_SUGAR_FLOW) / 0.6);
  const mineralU = easeOutCubic((t - T_MINERAL_FLOW) / 0.6);

  // Sun in upper-left
  ctx.save();
  ctx.translate(190, 495);
  ctx.rotate(t * 0.45);
  ctx.strokeStyle = C.amber;
  ctx.lineWidth = 6;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 56, Math.sin(a) * 56);
    ctx.lineTo(Math.cos(a) * 78, Math.sin(a) * 78);
    ctx.stroke();
  }
  ctx.fillStyle = C.gold;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawRoots(ctx, 320, groundY + 8, 220, 290, 1, 0.6);
  drawInkTree(ctx, 320, groundY, 390, 122, Math.sin(t * 1.5) * 0.02, C.leafLight);
  drawMushroom(ctx, 730, groundY - 4, 1.35);

  // Mycelium bridge
  drawGlowingFilament(ctx, [[320, 1020], [520, 1070], [730, 995]], 1, (t * 0.9) % 1, C.gold, C.cyan, 6);

  // Sugar orbs flowing tree -> mushroom
  if (sugarU > 0.02) {
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.55 + i * 0.25) % 1;
      const sx = p < 0.45 ? lerp(320, 320, p / 0.45) : lerp(320, 730, (p - 0.45) / 0.55);
      const sy = p < 0.45 ? lerp(620, 1020, p / 0.45) : lerp(1020, 995, (p - 0.45) / 0.55) + Math.sin((p - 0.45) * 6) * 28;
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
    drawLabelPill(ctx, 320, 455, 'ŞEKER', C.gold, C.ink, sugarU, 'down');
  }

  // Water & Minerals flowing deep soil -> mushroom -> tree
  if (mineralU > 0.02) {
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.55 + i * 0.25 + 0.12) % 1;
      const mx = p < 0.35 ? lerp(730, 730, p) : lerp(730, 320, (p - 0.35) / 0.65);
      const my = p < 0.35 ? lerp(1185, 1005, p / 0.35) : lerp(1005, 920, (p - 0.35) / 0.65) - Math.sin((p - 0.35) * 6) * 30;
      ctx.save();
      ctx.globalAlpha = mineralU;
      ctx.fillStyle = C.cyan;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(mx, my - 15);
      ctx.lineTo(mx + 13, my);
      ctx.lineTo(mx, my + 15);
      ctx.lineTo(mx - 13, my);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    drawLabelPill(ctx, 730, 1252, 'SU & MİNERAL', C.cyan, C.ink, mineralU, 'up');
  }
}

function renderShot4(ctx, t) {
  const groundY = 895;
  const bottomY = 1320;
  const feedU = easeInOutCubic((t - T_FEED_SAPLING) / 2.4);

  drawSoilCrossSection(ctx, groundY, bottomY, 1);

  // Dark shade cloud above sapling fading out as it gets nourished
  ctx.save();
  ctx.globalAlpha = 0.72 - feedU * 0.35;
  ctx.fillStyle = '#8F969A';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(760, 560, 48, 0, Math.PI * 2);
  ctx.arc(815, 550, 56, 0, Math.PI * 2);
  ctx.arc(870, 565, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  drawRoots(ctx, 270, groundY + 8, 220, 290, 1, 0.8);
  drawRoots(ctx, 795, groundY + 8, 120, 170, 1, feedU);

  drawGlowingFilament(ctx, [[270, 1025], [440, 1110], [620, 1075], [795, 1015]], 1, (t * 0.85) % 1, C.gold, C.cyan, 6.5);

  // Mother Tree on left
  drawInkTree(ctx, 270, groundY, 445, 138, Math.sin(t * 1.1) * 0.015, C.teal);
  drawLabelPill(ctx, 270, 420, 'ANNE AĞAÇ', C.teal, '#FFFFFF', 1);

  // Droopy -> Upright Sapling on right
  const sapScale = lerp(0.75, 1.05, feedU);
  const droop = lerp(-0.24, 0.02, feedU);
  const sapColor = mixHex('#9B9B7A', '#76B065', feedU);
  drawInkTree(ctx, 795, groundY, 195 * sapScale, 60 * sapScale, droop, sapColor, 1 - feedU);
  drawLabelPill(ctx, 795, 650, 'FİDAN', feedU > 0.5 ? C.leafLight : C.cream, C.ink, 1);

  // Golden nutrient packets moving from Mother Tree to Sapling
  if (feedU > 0.02) {
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.65 + i * 0.25) % 1;
      const nx = lerp(270, 795, p);
      const ny = lerp(1025, 1015, p) + Math.sin(p * Math.PI) * 58;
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
}

function renderShot5(ctx, t) {
  const groundY = 895;
  const bottomY = 1320;
  const attackU = clamp((t - T_BUG_ATTACK) / 0.6);
  const pulseU = clamp((t - T_ALARM_PULSE) / 1.4);
  const shieldU = springPop((t - T_SHIELD_UP) / 0.55);

  drawSoilCrossSection(ctx, groundY, bottomY, 1);
  drawRoots(ctx, 275, groundY + 8, 190, 270, 1, 0.4);
  drawRoots(ctx, 805, groundY + 8, 190, 270, 1, shieldU * 0.8);

  const leftShake = attackU > 0 ? Math.sin(t * 36) * 0.025 * Math.max(0.2, 1 - shieldU * 0.5) : 0;
  drawInkTree(ctx, 275, groundY, 365, 112, leftShake, '#698356');
  drawInkTree(ctx, 805, groundY, 365, 112, Math.sin(t * 1.4) * 0.015, C.teal);

  // Attacking beetles on left tree
  for (let i = 0; i < 3; i++) {
    const bx = 180 + i * 68 + Math.sin(t * 5 + i * 2) * 14;
    const by = 520 + (i % 2) * 58 + Math.cos(t * 6 + i) * 12;
    drawBeetle(ctx, bx, by, Math.sin(t * 8 + i) * 0.18, 1.15, t * 28 + i);
  }

  // Danger rings on left tree
  if (attackU > 0.05) {
    const ringR = 115 + ((t * 95) % 80);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - (ringR - 115) / 80) * 0.7;
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(275, 560, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Red alarm wire & fast pulse traveling left -> right
  drawGlowingFilament(ctx, [[275, 1020], [450, 1100], [630, 1060], [805, 1015]], 1, (t * 1.8) % 1, pulseU > 0 ? C.red : C.gold, C.red, 6.5);
  if (pulseU > 0.02) {
    drawLabelPill(ctx, 540, 1215, 'TEHLİKE SİNYALİ!', C.red, '#FFFFFF', clamp(pulseU * 2));
  }

  // Defense dome shield around neighbor tree + bouncing beetle
  if (shieldU > 0.02) {
    ctx.save();
    ctx.globalAlpha = 0.25 * shieldU;
    ctx.fillStyle = C.cyan;
    ctx.beginPath();
    ctx.arc(805, 695, 200 * shieldU, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.9 * shieldU;
    ctx.strokeStyle = C.teal;
    ctx.lineWidth = 6;
    ctx.setLineDash([18, 10]);
    ctx.stroke();
    ctx.restore();

    // Beetle rushing from left and bouncing off shield
    const bCycle = (t * 0.9) % 1;
    const hitX = 595;
    const bx = bCycle < 0.5 ? lerp(420, hitX, bCycle * 2) : lerp(hitX, 450, (bCycle - 0.5) * 2);
    const by = 640 - Math.sin(bCycle * Math.PI) * 35;
    drawBeetle(ctx, bx, by, bCycle < 0.5 ? Math.PI : -0.3, 1.1, t * 30);
    drawLabelPill(ctx, 805, 445, 'SAVUNMA KALKANI', C.cyan, C.ink, shieldU);
  }
}

function renderShot6(ctx, t) {
  const groundY = 890;
  const bottomY = 1320;
  const orgU = easeOutCubic((t - T_ORGANISM) / 0.8);
  const camZoom = lerp(1.0, 0.92, orgU);

  ctx.save();
  ctx.translate(W / 2, 860);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-W / 2, -860);

  drawSoilCrossSection(ctx, groundY, bottomY, 1);

  const treeXs = [175, 355, 540, 725, 905];
  const treeHs = [270, 340, 395, 325, 285];
  const treeColors = [C.moss, C.teal, C.leafLight, C.moss, C.teal];

  for (let i = 0; i < treeXs.length; i++) {
    drawRoots(ctx, treeXs[i], groundY + 8, 140, 230, 1, 0.85);
  }

  // Luminous unified forest neural web
  const p = (t * 0.75) % 1;
  drawGlowingFilament(ctx, [[175, 990], [355, 1060], [540, 1010], [725, 1075], [905, 995]], 1, p, C.gold, C.cyan, 6.5);
  drawGlowingFilament(ctx, [[175, 1065], [310, 1160], [540, 1140], [760, 1170], [905, 1060]], 1, (p + 0.33) % 1, C.cyan, C.gold, 5);
  drawGlowingFilament(ctx, [[355, 960], [540, 935], [725, 965]], 1, (p + 0.66) % 1, C.gold, C.cyan, 4.5);

  for (let i = 0; i < treeXs.length; i++) {
    drawInkTree(ctx, treeXs[i], groundY, treeHs[i], treeHs[i] * 0.31, Math.sin(t * 1.2 + i) * 0.015, treeColors[i]);
  }
  drawMushroom(ctx, 445, groundY - 4, 0.82);
  drawMushroom(ctx, 640, groundY - 4, 0.92);

  drawLabelPill(ctx, 540, 1225, 'TEK BİR DEV ORGANİZMA', C.gold, C.ink, 0.6 + orgU * 0.4);
  ctx.restore();
}

// ---------------- CAPTIONS & PRESENTER ----------------

function drawCaptions(ctx, t) {
  const gi = CAPTION_GROUPS.findIndex((g, i) => {
    const gStart = words[g.lines[0][0]]?.start ?? 0;
    const nextIdx = CAPTION_GROUPS[i + 1]?.lines?.[0]?.[0];
    const gEnd = i === CAPTION_GROUPS.length - 1 ? DURATION : (words[nextIdx]?.start ?? DURATION) - 0.015;
    return t >= gStart && t < gEnd;
  });
  if (gi < 0) return;
  const grp = CAPTION_GROUPS[gi];
  const cardStart = words[grp.lines[0][0]]?.start ?? 0;

  // Dynamic font size so even long Turkish lines fit safely inside 920px
  let fontSize = 54;
  ctx.save();
  const extraPad = wi => (wi === grp.key ? 12 : 0);
  for (; fontSize >= 36; fontSize -= 2) {
    ctx.font = `700 ${fontSize}px "InstrumentSans", "NotoSans", sans-serif`;
    const maxLineW = Math.max(...grp.lines.map(li => {
      const sp = fontSize * 0.28;
      return li.reduce((sum, wi) => sum + ctx.measureText(displayWord(wi)).width + extraPad(wi) * 2, 0) + Math.max(0, li.length - 1) * sp;
    }));
    if (maxLineW <= 920) break;
  }

  const lineH = Math.round(fontSize * 1.38);
  const baseY = grp.lines.length === 2 ? 178 : 210;
  const spaceW = fontSize * 0.28;
  ctx.textBaseline = 'middle';

  grp.lines.forEach((lineIndices, li) => {
    const cy = baseY + li * lineH;
    const widths = lineIndices.map(wi => ctx.measureText(displayWord(wi)).width);
    const totalW = widths.reduce((sum, w, idx) => sum + w + extraPad(lineIndices[idx]) * 2, 0) + Math.max(0, widths.length - 1) * spaceW;
    let cx = W / 2 - totalW / 2;

    lineIndices.forEach((wi, pos) => {
      const wObj = words[wi];
      if (!wObj) return;
      const txt = displayWord(wi);
      const wW = widths[pos];
      const pad = extraPad(wi);
      cx += pad;
      const u = clamp((t - wObj.start) / 0.14);
      const isKey = wi === grp.key;
      const yOff = (1 - easeOutCubic(clamp((t - cardStart) / 0.12))) * 6 + (1 - easeOutCubic(u)) * 5;

      if (isKey && u > 0.02) {
        ctx.save();
        ctx.globalAlpha = clamp(u * 1.4);
        ctx.fillStyle = C.red;
        ctx.beginPath();
        ctx.roundRect(cx - 12, cy + yOff - fontSize * 0.62, wW + 24, fontSize * 1.24, 8);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = isKey && u > 0.35 ? '#FFFFFF' : mixHex(C.muted, C.ink, easeOutCubic(u));
      ctx.fillText(txt, cx, cy + yOff);
      cx += wW + pad + spaceW;
    });
  });

  ctx.restore();
}

function drawOwlPresenter(ctx, t, frameIdx) {
  const level = speechLevels[Math.min(frameIdx, speechLevels.length - 1)] || 0;
  const blinkMod = t % 3.4;
  const isBlinking = level < 0.14 && blinkMod > 3.24;

  let sprite = owlSprites.closed;
  if (isBlinking) sprite = owlSprites.blink;
  else if (level >= 0.34) sprite = owlSprites.open;
  else if (level >= 0.14) sprite = owlSprites.mid;

  // Subtle alive bob & speech-reactive micro-tilt
  const bob = Math.sin(t * 2.4) * 3.5 - level * 5;
  const tilt = Math.sin(t * 3.1) * (0.012 + level * 0.025);
  const scalePulse = 1 + level * 0.022;

  const targetH = 420;
  const targetW = (sprite.width / sprite.height) * targetH;
  const cx = 785;
  const bottomY = 1875 + bob;

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.rotate(tilt);
  ctx.scale(scalePulse, scalePulse);
  ctx.drawImage(sprite, -targetW / 2, -targetH, targetW, targetH);
  ctx.restore();
}

function drawBottomBadge(ctx, t, activeShotIdx) {
  const badge = SHOT_BADGES[activeShotIdx] || SHOT_BADGES[0];
  const progress = clamp(t / DURATION);

  ctx.save();
  // Clean chapter indicator on bottom-left balancing the owl presenter on bottom-right
  ctx.fillStyle = C.cream;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(74, 1715, 450, 108, 22);
  ctx.fill();
  ctx.stroke();

  // Chapter number tag
  ctx.fillStyle = C.teal;
  ctx.beginPath();
  ctx.roundRect(92, 1733, 94, 42, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px "PoppinsBold", "NotoSans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(`0${badge.shot} / 06`, 139, 1755);

  // Chapter title
  ctx.fillStyle = C.ink;
  ctx.font = '700 28px "PoppinsBold", "NotoSans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(badge.title, 202, 1755);

  // Thin progress bar inside badge
  ctx.fillStyle = '#DDD5C9';
  ctx.beginPath();
  ctx.roundRect(92, 1794, 412, 10, 5);
  ctx.fill();
  ctx.fillStyle = C.red;
  ctx.beginPath();
  ctx.roundRect(92, 1794, Math.max(10, 412 * progress), 10, 5);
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

const ffArgs = [
  '-y', '-v', 'error',
  '-f', 'rawvideo',
  '-pix_fmt', 'rgba',
  '-s', `${W}x${H}`,
  '-r', String(FPS),
  '-i', 'pipe:0',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '18',
  '-pix_fmt', 'yuv420p',
  silentMp4,
];

const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
const ffExit = new Promise((resolve, reject) => {
  ff.on('error', reject);
  ff.on('close', code => code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`)));
});

const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');

for (let f = 0; f < TOTAL_FRAMES; f++) {
  const t = f / FPS;

  // 1. Paper backdrop
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = 0.48;
  ctx.drawImage(paperImg, 0, 0, W, H);
  ctx.restore();

  // 2. Active visual scene (+ smooth 0.25s crossfade on shot boundary)
  const si = getShotIndex(t);
  const shotStart = timings.shots[si].start;
  const fadeU = si > 0 ? clamp((t - shotStart) / 0.25) : 1;

  if (fadeU < 1 && si > 0) {
    ctx.save();
    ctx.globalAlpha = 1 - fadeU;
    SCENE_FNS[si - 1](ctx, t, timings.shots[si - 1].start);
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha = fadeU;
  SCENE_FNS[si](ctx, t, shotStart);
  ctx.restore();

  // 3. Semantic word-flash captions at top
  drawCaptions(ctx, t);

  // 4. Bottom chapter progress & Qudo Owl Presenter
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
