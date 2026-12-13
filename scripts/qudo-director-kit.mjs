#!/usr/bin/env node
/**
 * Measured Qudo Directorial Kit & Fast QA Tools
 * Adapted from kodlaciz/yumurta-stili's empirically measured rules (10-35M Shorts study):
 *  - Short-word paired viral captions (groupWords + drawPunchCaption, Turkish-safe PoppinsExtraBold)
 *  - Never-static gliding camera (Camera2D with zoom creep, alternating truck drift, whip blur samples & 7-frame impact kicks)
 *  - Still-until-beat character acting (2-frame anticipation + natural 4-frame blinks every 0.9-2.4s & on swaps)
 *  - Pre-render QA: buildStillsSheet & renderOwlFaceSheet (--faces / --test CLI)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_ROOT = path.join(ROOT, '.agents/skills/directing-stickman-videos');
const require = createRequire(import.meta.url);
const { createCanvas, loadImage, GlobalFonts } = require(
  path.join(SKILL_ROOT, 'node_modules/@napi-rs/canvas/index.js')
);

const FONT_EXTRA_BOLD = path.join(SKILL_ROOT, 'assets/fonts/Poppins-ExtraBold.ttf');
if (fs.existsSync(FONT_EXTRA_BOLD)) {
  GlobalFonts.registerFromPath(FONT_EXTRA_BOLD, 'PoppinsExtraBold');
}

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoother = x => {
  const t = clamp(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const whipEase = x => {
  const t = clamp(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

// ---------------- 1. MEASURED CAPTIONS ----------------

export function groupWords(words, { maxShortLen = 3, maxPairLen = 14 } = {}) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const n = words[i + 1];
    const wTxt = String(w.word || '');
    const bare = wTxt.replace(/[^\p{L}\p{N}]/gu, '');
    const nTxt = n ? String(n.word || '') : '';
    const hasEndPunct = /[.,:;!?"]$/.test(wTxt);
    if (n && bare.length > 0 && bare.length <= maxShortLen && !hasEndPunct && (wTxt + ' ' + nTxt).length <= maxPairLen) {
      out.push({
        text: `${wTxt} ${nTxt}`,
        start: Number(w.start),
        end: Number(n.end),
        indices: [i, i + 1],
      });
      i++;
    } else {
      out.push({
        text: wTxt,
        start: Number(w.start),
        end: Number(w.end),
        indices: [i],
      });
    }
  }
  for (let i = 0; i < out.length; i++) {
    out[i].until = i + 1 < out.length ? out[i + 1].start : out[i].end + 0.4;
  }
  return out;
}

export function drawPunchCaption(ctx, groups, t, W, H, {
  font = '"PoppinsExtraBold", sans-serif',
  size = 72,
  y = 0.68,
  color = '#FFFFFF',
  strokeColor = '#140C1C',
} = {}) {
  const grp = groups.find(c => t >= c.start - 0.02 && t < c.until);
  if (!grp) return;
  const text = grp.text.replace(/^"|"$/g, '').replace(/"/g, '');
  const age = Math.max(0, t - grp.start);
  const pop = age < 0.07 ? 1.07 - (age / 0.07) * 0.07 : 1.0;
  const pxSize = Math.round(size * (W / 1080) * pop);

  ctx.save();
  ctx.font = `800 ${pxSize}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  ctx.shadowColor = 'rgba(10, 6, 20, 0.55)';
  ctx.shadowBlur = pxSize * 0.18;
  ctx.shadowOffsetY = pxSize * 0.06;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(8, pxSize * 0.20);
  ctx.strokeText(text, W / 2, H * y);

  ctx.shadowColor = 'transparent';
  ctx.fillStyle = color;
  ctx.fillText(text, W / 2, H * y);
  ctx.restore();
}

// ---------------- 2. MEASURED GLIDING 2D CAMERA ----------------

export class Camera2D {
  constructor(keys, { fps = 30, creep = 0.25, drift = 12 } = {}) {
    if (!Array.isArray(keys) || !keys.length) throw new Error('Camera2D requires non-empty keys array');
    this.k = keys;
    this.fps = fps;
    this.creep = creep;
    this.drift = drift;
    this.kicks = [];
  }

  kick(t, amp = 1.0) {
    this.kicks.push({ t, amp });
    return this;
  }

  _creptZoom(key, t) {
    const c = key.creep ?? this.creep;
    const framesHeld = Math.max(0, (t - key.t) * this.fps);
    return (key.zoom ?? 1.0) * Math.pow(1 + c / 100, framesHeld);
  }

  _driftedX(key, idx, t) {
    const d = key.drift ?? this.drift;
    const dir = idx % 2 === 0 ? 1 : -1;
    return (key.x ?? 0) + dir * d * Math.max(0, t - key.t);
  }

  at(t) {
    const K = this.k;
    let i = 0;
    while (i + 1 < K.length && K[i + 1].t <= t) i++;
    const a = K[i];
    const b = K[i + 1];

    let x = this._driftedX(a, i, t);
    let y = a.y ?? 0;
    let zoom = this._creptZoom(a, t);
    let moving = 0;

    if (b && b.move !== 'cut') {
      const dur = b.dur ?? (b.move === 'whip' ? 0.24 : 0.9);
      const t0 = b.t - dur;
      if (t >= t0) {
        const u = clamp((t - t0) / Math.max(0.01, dur));
        const e = b.move === 'whip' ? whipEase(u) : smoother(u);
        x = lerp(this._driftedX(a, i, t0), b.x ?? 0, e);
        y = lerp(a.y ?? 0, b.y ?? 0, e);
        zoom = lerp(this._creptZoom(a, t0), b.zoom ?? 1.0, e);
        moving = b.move === 'whip' ? Math.sin(Math.PI * u) : 0;
      }
    }

    let shakeX = 0;
    let shakeY = 0;
    for (const k of this.kicks) {
      const f = Math.round((t - k.t) * this.fps);
      if (f >= 0 && f < 7) {
        const sign = f % 2 ? -1 : 1;
        const mag = (1 - f / 7) * k.amp * 8.0 * sign;
        shakeX += mag;
        shakeY += mag * 0.6;
      }
    }

    return { x: x + shakeX, y: y + shakeY, zoom, moving, shakeX, shakeY };
  }

  whipSamples(t, samples = 8, spanSec = 0.032) {
    const cur = this.at(t);
    if (cur.moving < 0.08 || samples <= 1) {
      return [{ t, weight: 1, state: cur }];
    }
    const list = [];
    const half = spanSec * 0.5 * cur.moving;
    let totalW = 0;
    for (let s = 0; s < samples; s++) {
      const u = samples === 1 ? 0 : s / (samples - 1) - 0.5;
      const ts = Math.max(0, t + u * 2 * half);
      const w = 1.0 - Math.abs(u) * 0.7;
      totalW += w;
      list.push({ t: ts, weight: w, state: this.at(ts) });
    }
    for (const item of list) item.weight /= totalW;
    return list;
  }
}

// ---------------- 3. MEASURED CHARACTER ACTING ----------------

const hash01 = n => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

// Deterministic 4-frame natural blink [0.5, 1.0, 1.0, 0.5] every 0.9-2.4s + on every expression swap
export function blinkAmount(t, seed = 1, swapTimes = [], fps = 30) {
  const BLINK_FRAMES = [0.5, 1.0, 1.0, 0.5];
  const frameLen = 1 / fps;

  // Automatic 4-frame blink straddling every expression swap
  for (const st of swapTimes) {
    const dt = t - (st - frameLen * 1.5);
    if (dt >= 0 && dt < frameLen * 4) {
      const fi = Math.min(3, Math.floor(dt * fps));
      return BLINK_FRAMES[fi];
    }
  }

  // Deterministic irregular 0.9s - 2.4s natural blinks
  let cycleStart = 0.35 + hash01(seed * 17.3) * 0.8;
  for (let c = 0; c < 120; c++) {
    const interval = 0.9 + hash01(seed * 31.7 + c * 19.1) * 1.5;
    if (t < cycleStart) break;
    const dt = t - cycleStart;
    if (dt >= 0 && dt < frameLen * 4) {
      const fi = Math.min(3, Math.floor(dt * fps));
      return BLINK_FRAMES[fi];
    }
    cycleStart += interval;
  }
  return 0;
}

// Expressions land 2 frames BEFORE trigger beat (no continuous idle bob)
export function beatExpression(t, beats, fps = 30, defaultExpr = 'curious') {
  const lead = 2 / fps;
  const shifted = t + lead;
  let expr = defaultExpr;
  for (const b of beats) {
    if (shifted >= b.t) expr = b.expr;
    else break;
  }
  return expr;
}

// ---------------- 4. FAST PRE-RENDER QA TOOLS ----------------

export function buildStillsSheet(framePaths, outPath, cols = 4) {
  if (!framePaths.length) throw new Error('buildStillsSheet requires at least one frame path');
  const resolvedOut = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  const inputs = framePaths.flatMap(f => ['-i', path.resolve(f)]);
  const c = Math.min(cols, framePaths.length);
  const scaleFilters = framePaths.map((_, i) => `[${i}:v]scale=360:-1[v${i}]`).join(';');
  const layout = framePaths.map((_, i) => `${(i % c) * 360}_${Math.floor(i / c) * 640}`).join('|');
  const filter = framePaths.length === 1
    ? '[0:v]scale=360:-1'
    : `${scaleFilters};${framePaths.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${framePaths.length}:layout=${layout}:fill=0x0B0A14`;
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', filter, '-frames:v', '1', resolvedOut]);
  return resolvedOut;
}

export async function renderOwlFaceSheet(outPath) {
  const rigMeta = JSON.parse(fs.readFileSync(path.join(ROOT, 'mascots/main/rig/rig.json'), 'utf8'));
  const torso = await loadImage(path.join(ROOT, 'mascots/main/rig/torso_eyes_blank_closed.png'));
  const expressions = ['curious', 'surprised', 'excited', 'serious', 'warm', 'wink'];

  const cellW = 360;
  const cellH = 440;
  const cols = 3;
  const rows = 2;
  const canvas = createCanvas(cellW * cols, cellH * rows);
  const ctx = canvas.getContext('2d');

  // Deep plum-navy background (no pure black #000000)
  ctx.fillStyle = '#0B0A14';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const ink = rigMeta.colors.ink;
  const targetH = 340;
  const targetW = (torso.width / torso.height) * targetH;

  expressions.forEach((expr, idx) => {
    const gx = (idx % cols) * cellW;
    const gy = Math.floor(idx / cols) * cellH;
    const imgX0 = gx + (cellW - targetW) / 2;
    const imgY0 = gy + 66;

    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 2;
    ctx.strokeRect(gx + 8, gy + 8, cellW - 16, cellH - 16);
    ctx.drawImage(torso, imgX0, imgY0, targetW, targetH);

    const eyeDefs = [
      { x: imgX0 + rigMeta.leftEye[0] * targetW, y: imgY0 + rigMeta.leftEye[1] * targetH, isRight: false },
      { x: imgX0 + rigMeta.rightEye[0] * targetW, y: imgY0 + rigMeta.rightEye[1] * targetH, isRight: true },
    ];
    const rLens = rigMeta.eyeRadius * targetH;

    for (const eye of eyeDefs) {
      if (expr === 'wink' && eye.isRight) {
        ctx.save();
        ctx.fillStyle = '#FAF8F2';
        ctx.beginPath(); ctx.arc(eye.x, eye.y, rLens * 0.74, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(eye.x, eye.y + 4, rLens * 0.44, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const lookX = expr === 'curious' ? 0.35 : expr === 'serious' ? -0.2 : 0;
      const lookY = expr === 'curious' ? -0.25 : 0;
      const px = eye.x + lookX * 5.0;
      const py = eye.y + lookY * 4.2;
      const pr = expr === 'surprised' ? 9.4 : expr === 'serious' ? 9.8 : 10.6;

      ctx.save();
      ctx.beginPath(); ctx.arc(eye.x, eye.y, rLens * 0.76, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#251F1B';
      ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(px - 3.3, py - 3.3, 3.0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px + 3.2, py + 3.0, 1.5, 0, Math.PI * 2); ctx.fill();

      if (expr === 'warm' || expr === 'wink') {
        ctx.fillStyle = '#FAF8F2';
        ctx.beginPath(); ctx.arc(eye.x, eye.y + 17, rLens * 0.65, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(eye.x, eye.y + 17, rLens * 0.65, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      }
      ctx.restore();
    }

    const browY = imgY0 + 0.165 * targetH;
    for (const [bIdx, side] of [[-1], [1]].entries()) {
      const bx = eyeDefs[bIdx].x;
      let dy = 0, tilt = 0;
      if (expr === 'surprised') { dy = -6; tilt = -0.18 * side[0]; }
      else if (expr === 'curious') { dy = side[0] > 0 ? -4 : 1; tilt = side[0] > 0 ? -0.12 : 0.05; }
      else if (expr === 'serious') { dy = 3; tilt = 0.24 * side[0]; }
      else if (expr === 'excited' || expr === 'warm' || expr === 'wink') { dy = -3; tilt = -0.10 * side[0]; }
      ctx.save();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.8;
      ctx.lineCap = 'round';
      ctx.translate(bx, browY + dy);
      ctx.rotate(tilt);
      ctx.beginPath(); ctx.moveTo(-12, 0); ctx.quadraticCurveTo(0, -4, 12, 0); ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#FFD166';
    ctx.font = '800 24px "PoppinsExtraBold", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(expr.toUpperCase(), gx + cellW / 2, gy + 38);
    ctx.restore();
  });

  const resolved = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, canvas.toBuffer('image/png'));
  return resolved;
}

// ---------------- 5. SELF-TEST & CLI ENTRYPOINT ----------------

function runTests() {
  const sampleWords = [
    { word: 've', start: 0.1, end: 0.25 },
    { word: 'ağaçlar', start: 0.26, end: 0.6 },
    { word: 'dur!', start: 0.7, end: 1.0 },
    { word: 'bir', start: 1.1, end: 1.25 },
    { word: 'dakika', start: 1.26, end: 1.6 },
  ];
  const groups = groupWords(sampleWords);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].text, 've ağaçlar');
  assert.equal(groups[1].text, 'dur!');
  assert.equal(groups[2].text, 'bir dakika');

  const cam = new Camera2D([
    { t: 0, x: 0, y: 0, zoom: 1.0 },
    { t: 1.0, x: 120, y: -40, zoom: 1.25, move: 'whip', dur: 0.25 },
  ]).kick(1.0, 1.0);
  const sHold = cam.at(0.4);
  assert.ok(sHold.zoom > 1.02, 'hold creep should steadily zoom in');
  const sWhip = cam.whipSamples(0.90, 8);
  assert.equal(sWhip.length, 8);
  const wSum = sWhip.reduce((a, b) => a + b.weight, 0);
  assert.ok(Math.abs(wSum - 1.0) < 1e-6, 'whip sample weights must sum to 1');

  const swapBlink = blinkAmount(2.0, 1, [2.0], 30);
  assert.ok(swapBlink >= 0.5, 'swap blink should trigger on expression swap');

  const beats = [{ t: 0, expr: 'curious' }, { t: 1.0, expr: 'surprised' }];
  assert.equal(beatExpression(1.0 - 2 / 30, beats, 30), 'surprised', 'expression must land 2 frames early');

  console.log(JSON.stringify({ ok: true, tests: ['groupWords', 'Camera2D', 'blinkAmount', 'beatExpression'] }));
}

const argv = process.argv.slice(2);
if (argv.includes('--test')) {
  runTests();
} else if (argv.includes('--faces')) {
  const idx = argv.indexOf('--faces');
  const out = argv[idx + 1] || 'mascots/main/rig/faces_sheet.png';
  const saved = await renderOwlFaceSheet(out);
  console.log(JSON.stringify({ ok: true, facesSheet: saved }));
}
