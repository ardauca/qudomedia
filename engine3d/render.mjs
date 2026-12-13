#!/usr/bin/env node
/**
 * Qudo 3D Hybrid Renderer (Puppeteer + WebGL2 + Chrome GPU + FFmpeg).
 *   node engine3d/render.mjs projects/mantar-iletisimi-3d --stills=0.4,4.5,12,24,39
 *   node engine3d/render.mjs projects/mantar-iletisimi-3d [--scale=1] [--aspect=9:16] [--crf=16]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { findChrome } from '../.agents/skills/yumurta-stili/engine/chrome.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);
const puppeteer = require(path.join(ROOT, '.agents/skills/yumurta-stili/engine/node_modules/puppeteer-core'));

const projectArg = process.argv[2];
if (!projectArg) {
  console.error('Usage: node engine3d/render.mjs <project_rel_path> [--stills=...] [--scale=1] [--aspect=9:16] [--crf=16]');
  process.exit(1);
}

const args = Object.fromEntries(
  process.argv.slice(3).map(a => a.replace(/^--/, '').split(/=(.*)/s)).map(([k, v]) => [k, v ?? '1'])
);
const projectRel = projectArg.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
const projectDir = path.resolve(ROOT, projectRel);
const scale = +(args.scale || 1);
const aspect = args.aspect || '9:16';

const CHROME = findChrome();
const ANGLE = process.platform === 'win32' ? ['--use-angle=d3d11'] : process.platform === 'darwin' ? ['--use-angle=metal'] : [];

const { server, port } = await startServer();
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  protocolTimeout: 0,
  args: [
    '--ignore-gpu-blocklist',
    ...ANGLE,
    '--enable-gpu-rasterization',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
  ],
});

const page = await browser.newPage();
page.on('pageerror', err => console.error('PAGEERROR:', err.message));
page.on('console', msg => {
  if (msg.type() === 'error') console.error('CONSOLE_ERROR:', msg.text());
});

const vp = aspect === '16:9' ? { width: 960, height: 540 } : { width: 540, height: 960 };
await page.setViewport(vp);
const url = `http://127.0.0.1:${port}/engine3d/index.html?project=${encodeURIComponent(projectRel)}&aspect=${encodeURIComponent(aspect)}&capture=1&scale=${scale}`;
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready, { timeout: 120000 });
const meta = await page.evaluate(() => window.__meta);

const grab = async t => {
  const dataUrl = await page.evaluate(sec => {
    window.render(sec);
    return document.getElementById('out').toDataURL('image/png');
  }, t);
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
};

if (args.stills) {
  const times = args.stills.split(',').map(Number).filter(n => Number.isFinite(n));
  const stillsDir = path.join(projectDir, '_stills');
  fs.mkdirSync(stillsDir, { recursive: true });
  const files = [];
  for (const t of times) {
    const f = path.join(stillsDir, `s_${t.toFixed(2)}.png`);
    fs.writeFileSync(f, await grab(t));
    files.push(f);
  }
  const cols = Math.min(files.length, +(args.cols || 4));
  const thumbW = aspect === '16:9' ? 480 : 360;
  const thumbH = aspect === '16:9' ? 270 : 640;
  const inputs = files.flatMap(f => ['-i', f]);
  const scaleF = files.map((_, i) => `[${i}:v]scale=${thumbW}:${thumbH}[v${i}]`).join(';');
  const layout = files.map((_, i) => `${(i % cols) * thumbW}_${Math.floor(i / cols) * thumbH}`).join('|');
  const sheet = path.join(projectDir, args.out || 'stills.jpg');
  const filter = files.length === 1
    ? `[0:v]scale=${thumbW}:${thumbH}`
    : `${scaleF};${files.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${files.length}:layout=${layout}:fill=0x0B0A14`;
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', filter, '-frames:v', '1', '-q:v', '3', sheet]);
  fs.rmSync(stillsDir, { recursive: true, force: true });
  console.log(JSON.stringify({ stillsSheet: sheet, count: files.length }));
} else {
  const FPS = meta.FPS;
  const from = +(args.from || 0);
  const to = +(args.to || meta.DUR);
  const N = Math.ceil((to - from) * FPS);
  const silentMp4 = path.join(projectDir, '_silent3d.mp4');
  const finalMp4 = path.join(projectDir, args.out || 'final.mp4');

  const ff = spawn('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
    '-c:v', 'libx264', '-preset', args.preset || 'medium', '-crf', String(args.crf || 16),
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    silentMp4,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });

  const ffExit = new Promise((resolve, reject) => {
    ff.on('error', reject);
    ff.on('close', code => code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`)));
  });

  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const buf = await grab(from + i / FPS);
    if (!ff.stdin.write(buf)) {
      await new Promise(resolve => ff.stdin.once('drain', resolve));
    }
    if (i % 60 === 0) {
      process.stdout.write(`frame ${i}/${N} (${((Date.now() - t0) / 1000).toFixed(0)}s)\r`);
    }
  }
  ff.stdin.end();
  await ffExit;
  console.log(`\nRendered ${N} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const mixPath = path.join(projectDir, 'audio/final_mix.wav');
  if (fs.existsSync(mixPath)) {
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-i', silentMp4,
      '-ss', String(from), '-t', String(to - from), '-i', mixPath,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest',
      finalMp4,
    ], { stdio: 'inherit' });
    fs.unlinkSync(silentMp4);
  } else {
    fs.renameSync(silentMp4, finalMp4);
  }
  console.log(JSON.stringify({ finalMp4, width: meta.W, height: meta.H, fps: FPS, frames: N, duration: +(to - from).toFixed(3) }));
}

await browser.close();
server.close();
