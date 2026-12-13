// main.js — Qudo 3D Hybrid Engine entrypoint: loads a project's story.js, drives Three.js + Post,
// composites crisp 180-deg shutter motion blur, Turkish-safe captions, and top story progress bar.
import * as THREE from 'three';
import { Post } from 'yumurta/post.js';
import { groupWords, drawCaption } from 'yumurta/captions.js';

const q = new URLSearchParams(location.search);
const PROJECT = (q.get('project') || 'projects/mantar-iletisimi-3d').replace(/^\/+|\/+$/g, '');
const SCALE = parseFloat(q.get('scale') || '1');
const ASPECT = q.get('aspect') || '9:16';
const [BASE_W, BASE_H] = ASPECT === '16:9' ? [1920, 1080] : [1080, 1920];
const W = Math.round(BASE_W * SCALE);
const H = Math.round(BASE_H * SCALE);

const glc = document.getElementById('gl');
const out = document.getElementById('out');
glc.width = W;
glc.height = H;
out.width = W;
out.height = H;

const renderer = new THREE.WebGLRenderer({
  canvas: glc,
  antialias: false,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;

const g = out.getContext('2d');
await document.fonts.ready;

const base = `/${PROJECT}/`;
const story = await import(`${base}story.js`);
const rawWords = await (await fetch(`${base}${story.WORDS || 'audio/words.json'}`)).json();
const wordList = Array.isArray(rawWords) ? rawWords : (rawWords.words || []);
const env = await (await fetch(`${base}${story.ENV || 'audio/env.json'}`)).json().catch(() => []);
const groups = groupWords(wordList);

const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 400);
const ctx = { THREE, scene, cam, renderer, W, H, aspect: ASPECT, words: wordList, env, fps: story.FPS || 30 };

await story.setup(ctx);
const post = new Post(renderer, W, H);

function drawTopProgressBar(ctx2d, t, shots) {
  if (!Array.isArray(shots) || !shots.length) return;
  const sx = W / BASE_W;
  const segCount = shots.length;
  const totalW = (ASPECT === '16:9' ? 1400 : 920) * sx;
  const gap = 10 * sx;
  const segW = (totalW - gap * (segCount - 1)) / segCount;
  const startX = (W - totalW) / 2;
  const y = 38 * sx;
  const h = 8 * sx;

  let activeIdx = shots.findIndex(s => t < s.end);
  if (activeIdx < 0) activeIdx = segCount - 1;

  ctx2d.save();
  ctx2d.fillStyle = 'rgba(11, 10, 20, 0.36)';
  ctx2d.beginPath();
  ctx2d.roundRect(startX - 14 * sx, y - 8 * sx, totalW + 28 * sx, h + 16 * sx, 12 * sx);
  ctx2d.fill();

  for (let i = 0; i < segCount; i++) {
    const x = startX + i * (segW + gap);
    const sh = shots[i];
    const u = i < activeIdx ? 1 : i > activeIdx ? 0 : Math.max(0, Math.min(1, (t - sh.start) / Math.max(0.1, sh.end - sh.start)));

    ctx2d.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx2d.beginPath();
    ctx2d.roundRect(x, y, segW, h, 4 * sx);
    ctx2d.fill();

    if (u > 0.005) {
      ctx2d.fillStyle = i < activeIdx ? '#FFD166' : '#3DF5E0';
      ctx2d.beginPath();
      ctx2d.roundRect(x, y, Math.max(6 * sx, segW * u), h, 4 * sx);
      ctx2d.fill();
    }
  }
  ctx2d.restore();
}

function renderPass(t) {
  const look = story.frame(t, ctx) || {};
  post.render(scene, cam, look);
  return look;
}

window.render = t => {
  const look = story.frame(t, ctx) || {};
  const n = look.blur > 1 ? Math.round(look.blur) : 1;
  if (n === 1) {
    post.render(scene, cam, look);
    g.globalAlpha = 1;
    g.drawImage(glc, 0, 0);
  } else {
    for (let k = 0; k < n; k++) {
      const tk = Math.max(0, t + ((k + 0.5) / n - 0.5) * (0.5 / ctx.fps));
      renderPass(tk);
      g.globalAlpha = 1 / (k + 1);
      g.drawImage(glc, 0, 0);
    }
    g.globalAlpha = 1;
  }

  if (!q.has('nocap') && look.captions !== false) {
    drawCaption(g, groups, t, W, H, {
      font: '"PoppinsExtraBold", sans-serif',
      size: ASPECT === '16:9' ? 62 : 68,
      y: ASPECT === '16:9' ? 0.85 : 0.78,
    });
  }
  if (Array.isArray(story.SHOTS)) {
    drawTopProgressBar(g, t, story.SHOTS);
  }
  if (story.overlay) story.overlay(g, t, ctx);
};

window.__meta = { DUR: story.DUR, FPS: story.FPS || 30, NAME: story.NAME || pathBase(PROJECT), W, H };
window.__ready = true;

function pathBase(p) {
  const parts = p.split('/');
  return parts[parts.length - 1] || 'video';
}

if (!q.has('capture')) {
  const t0 = performance.now();
  const loop = () => {
    window.render(((performance.now() - t0) / 1000) % story.DUR);
    requestAnimationFrame(loop);
  };
  loop();
}
