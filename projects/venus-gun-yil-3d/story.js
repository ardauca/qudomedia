// story.js — "Venüs'te Bir Gün, Bir Yıldan Uzun!" | 4-Set 3D Cosmic & Volcanic World + Full-Body Qudo Owl
import { CamPath, smoother } from 'yumurta/camera.js';
import { Smoke, beam, glow } from 'yumurta/fx.js';
import { blinkAt, flap } from 'yumurta/toon.js';
import { QudoOwlCard } from '/engine3d/src/qudo-owl-card.js';

export const FPS = 30;
export let DUR = 23.18;
export let SHOTS = [];

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const springPop = u => {
  const x = clamp(u);
  if (x <= 0) return 0.001;
  if (x >= 1) return 1;
  return 1 - Math.exp(-8 * x) * Math.cos(11 * x);
};

let ctxTHREE;
let state = {};

function makeVenusTex() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0.0, '#ffd480');
  gr.addColorStop(0.28, '#eda347');
  gr.addColorStop(0.50, '#ffd98e');
  gr.addColorStop(0.75, '#d9843b');
  gr.addColorStop(1.0, '#f7be63');
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 24; i++) {
    const y = (i / 24) * 256;
    g.strokeStyle = i % 2 ? 'rgba(255, 240, 200, 0.34)' : 'rgba(176, 86, 36, 0.25)';
    g.lineWidth = 6 + (i % 4) * 3;
    g.beginPath();
    for (let x = 0; x <= 512; x += 16) {
      const wy = y + Math.sin(x * 0.025 + i * 0.9) * 8;
      if (x === 0) g.moveTo(x, wy);
      else g.lineTo(x, wy);
    }
    g.stroke();
  }
  const tex = new ctxTHREE.CanvasTexture(c);
  tex.colorSpace = ctxTHREE.SRGBColorSpace;
  tex.wrapS = ctxTHREE.RepeatWrapping;
  return tex;
}

function makeBasaltTex(topHex, botHex, crackHex) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, topHex);
  gr.addColorStop(1, botHex);
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 280; i++) {
    const x = ((Math.sin(i * 17.3) * 43758.5) % 1 + 1) % 1 * 512;
    const y = ((Math.sin(i * 61.7) * 43758.5) % 1 + 1) % 1 * 512;
    g.fillStyle = crackHex;
    g.globalAlpha = 0.14 + (i % 4) * 0.04;
    g.beginPath();
    g.ellipse(x, y, 8 + (i % 7) * 3, 3 + (i % 3), (i % 5) * 0.4, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new ctxTHREE.CanvasTexture(c);
  tex.colorSpace = ctxTHREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = ctxTHREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function makeSpaceBackdropTex(topHex, midHex, botHex, starCount = 110) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, topHex);
  gr.addColorStop(0.58, midHex);
  gr.addColorStop(1, botHex);
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 512);

  for (let i = 0; i < starCount; i++) {
    const sx = ((Math.sin(i * 19.1) * 43758.5) % 1 + 1) % 1 * 256;
    const sy = ((Math.sin(i * 83.7) * 43758.5) % 1 + 1) % 1 * 430;
    const sr = 0.8 + (i % 3) * 0.7;
    g.fillStyle = i % 5 === 0 ? '#ffd88a' : '#eaf7ff';
    g.globalAlpha = 0.38 + (i % 4) * 0.15;
    g.beginPath();
    g.arc(sx, sy, sr, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new ctxTHREE.CanvasTexture(c);
  tex.colorSpace = ctxTHREE.SRGBColorSpace;
  return tex;
}

function buildVenus(THREE, venusTex, { radius = 0.48, withPole = true, withMarker = false } = {}) {
  const grp = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 28, 22),
    new THREE.MeshStandardMaterial({ map: venusTex, roughness: 0.62, metalness: 0.04 })
  );
  sphere.castShadow = sphere.receiveShadow = true;
  grp.add(sphere);

  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.07, 24, 18),
    new THREE.MeshBasicMaterial({ color: '#ffd98e', transparent: true, opacity: 0.18, side: THREE.BackSide })
  );
  grp.add(atmo);

  if (withPole) {
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, radius * 2.55, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.45, 1.85, 1.75) })
    );
    grp.add(rod);
  }
  if (withMarker) {
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.22, 10, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.2, 0.55, 0.85) })
    );
    marker.position.set(radius * 1.02, 0, 0);
    sphere.add(marker);
  }

  grp.userData.sphere = sphere;
  return grp;
}

function buildRockSpire(THREE, { h = 1.4, r = 0.34, color = '#422c4f' } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.05 });
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mat);
  m.position.y = h * 0.48;
  m.castShadow = m.receiveShadow = true;
  return m;
}

function buildHoloRing(THREE, radius, rgb = [0.35, 1.85, 1.75], tube = 0.024) {
  return new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube, 10, 48),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...rgb) })
  );
}

function buildReverseArrow(THREE, radius = 0.56, rgb = [2.25, 0.65, 0.45]) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...rgb) });
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = lerp(0.35, Math.PI * 1.45, i / 24);
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  grp.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.030, 8, false), mat));

  const endPt = pts[pts.length - 1];
  const prevPt = pts[pts.length - 2];
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.20, 10), mat);
  cone.position.copy(endPt);
  const dir = endPt.clone().sub(prevPt).normalize();
  cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  grp.add(cone);
  return grp;
}

export async function setup(ctx) {
  const { THREE, scene, words } = ctx;
  ctxTHREE = THREE;

  const lastW = words[words.length - 1];
  DUR = Number(((lastW?.end ?? 22.84) + 0.35).toFixed(3));

  const W = (cleanTarget, occ = 0, fallback = 0) => {
    const cleanQ = cleanTarget.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().replace(/[^\wçğıöşüâîû]/g, '');
    let seen = 0;
    for (const w of words) {
      const c = (w.clean || w.word || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().replace(/[^\wçğıöşüâîû]/g, '');
      if (c === cleanQ) {
        if (seen === occ) return Number(w.start);
        seen++;
      }
    }
    return fallback;
  };

  const tDogum = W('doğum', 0, 1.06);
  const tGezegen = W('gezegen', 0, 3.66);
  const tVenus1 = W('venüs', 0, 4.42);
  const t243 = W('243', 0, 7.66);
  const tOysa = W('oysa', 0, 9.44);
  const t225 = W('225', 0, 11.58);
  const tUstelik = W('üstelik', 0, 12.84);
  const tGarip = W('garip', 0, 13.34);
  const tTers = W('ters', 0, 15.24);
  const tBatidan = W('batıdan', 0, 17.34);
  const tKisacasi = W('kısacası', 0, 18.92);
  const tAksam = W('akşam', 0, 20.98);
  const tBuyurdun = W('büyürdün', 0, 22.42);

  const s2Start = Number(((W('var', 0, 4.08) + 0.18 + tVenus1) / 2).toFixed(3));
  const s3Start = Number(((W('gün', 1, 12.46) + 0.18 + tUstelik) / 2).toFixed(3));
  const s4Start = Number(((W('batar', 0, 18.40) + 0.34 + tKisacasi) / 2).toFixed(3));

  SHOTS = [
    { shot: 1, start: 0, end: s2Start },
    { shot: 2, start: s2Start, end: s3Start },
    { shot: 3, start: s3Start, end: s4Start },
    { shot: 4, start: s4Start, end: DUR },
  ];

  scene.background = new THREE.Color('#21183d');
  scene.fog = new THREE.Fog('#191330', 18, 72);

  const hemi = new THREE.HemisphereLight('#9ed0ff', '#5e4469', 1.28);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffdf9c', 3.15);
  sun.position.set(-8, 15, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 65;
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  scene.add(sun.target);

  const venusTex = makeVenusTex();
  const basaltTex = makeBasaltTex('#6b4d70', '#483254', '#b07a5f');
  const volcanicFloorTex = makeBasaltTex('#805056', '#4c2b36', '#e08d58');
  const sky1 = makeSpaceBackdropTex('#1c173d', '#2d2354', '#522f4b');
  const sky2 = makeSpaceBackdropTex('#151336', '#211d4a', '#2d2859');
  const sky3 = makeSpaceBackdropTex('#2b1a42', '#6b3347', '#c46c49', 70);
  const sky4 = makeSpaceBackdropTex('#1b1842', '#37285e', '#754154');

  const addSetBase = (cx, floorTex, skyTex) => {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 22),
      new THREE.MeshBasicMaterial({ map: skyTex, fog: false })
    );
    plane.position.set(cx, 5.4, -13);
    scene.add(plane);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 20),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.90 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, 0);
    floor.receiveShadow = true;
    scene.add(floor);
  };

  // ---------------- SET 1 (x = 0): HOOK — VENUS & TIME RINGS ----------------
  addSetBase(0, basaltTex, sky1);
  const s1SpireL = buildRockSpire(THREE, { h: 1.35, r: 0.34, color: '#452e59' });
  s1SpireL.position.set(-1.35, 0, -1.6);
  const s1SpireR = buildRockSpire(THREE, { h: 1.65, r: 0.42, color: '#52345e' });
  s1SpireR.position.set(1.38, 0, -1.9);
  scene.add(s1SpireL, s1SpireR);
  beam(scene, [-2.0, 6.4, -0.8], [0.25, 0.0, 0.8], { r0: 0.45, r1: 1.75, color: '#ffd98e', strength: 0.22 });

  const s1Venus = buildVenus(THREE, venusTex, { radius: 0.48, withPole: true, withMarker: true });
  s1Venus.position.set(0.42, 1.56, 0.15);
  s1Venus.rotation.z = 0.06;
  scene.add(s1Venus);

  const s1RingA = buildHoloRing(THREE, 0.72, [0.35, 1.90, 1.75], 0.022);
  s1RingA.position.copy(s1Venus.position);
  s1RingA.rotation.set(1.15, 0.25, 0);
  s1RingA.scale.setScalar(0.001);

  const s1RingB = buildHoloRing(THREE, 0.86, [2.15, 1.35, 0.40], 0.020);
  s1RingB.position.copy(s1Venus.position);
  s1RingB.rotation.set(0.85, -0.45, 0.3);
  s1RingB.scale.setScalar(0.001);
  scene.add(s1RingA, s1RingB);

  // ---------------- SET 2 (x = 26): 3D ORRERY (243d SPIN VS 225d ORBIT) ----------------
  const set2X = 26;
  addSetBase(set2X, basaltTex, sky2);
  const s2SpireL = buildRockSpire(THREE, { h: 1.15, r: 0.30, color: '#392854' });
  s2SpireL.position.set(set2X - 1.45, 0, -2.0);
  const s2SpireR = buildRockSpire(THREE, { h: 1.25, r: 0.32, color: '#392854' });
  s2SpireR.position.set(set2X + 1.45, 0, -2.0);
  scene.add(s2SpireL, s2SpireR);

  const orreryCenter = [set2X + 0.12, 1.66, -0.05];
  const s2Sun = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 22, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.45, 1.55, 0.42) })
  );
  s2Sun.position.set(...orreryCenter);
  scene.add(s2Sun);
  glow(scene, orreryCenter, '#ffcf70', 1.75, 0.65);

  const orbitTilt = new THREE.Group();
  orbitTilt.position.set(...orreryCenter);
  orbitTilt.rotation.set(0.44, 0, -0.10);
  const orbitRing = buildHoloRing(THREE, 0.78, [0.35, 1.75, 1.95], 0.024);
  orbitRing.rotation.x = Math.PI / 2;
  const flashRing = buildHoloRing(THREE, 0.84, [2.35, 1.65, 0.45], 0.032);
  flashRing.rotation.x = Math.PI / 2;
  flashRing.scale.setScalar(0.001);
  orbitTilt.add(orbitRing, flashRing);

  const s2Venus = buildVenus(THREE, venusTex, { radius: 0.20, withPole: true, withMarker: true });
  orbitTilt.add(s2Venus);
  scene.add(orbitTilt);

  // ---------------- SET 3 (x = 52): RETROGRADE SPIN & SUN RISING IN WEST ----------------
  const set3X = 52;
  addSetBase(set3X, volcanicFloorTex, sky3);
  const s3RidgeL = buildRockSpire(THREE, { h: 1.15, r: 0.68, color: '#452438' });
  s3RidgeL.position.set(set3X - 1.05, 0, -2.2);
  const s3RidgeR = buildRockSpire(THREE, { h: 1.55, r: 0.65, color: '#3b1f33' });
  s3RidgeR.position.set(set3X + 1.28, 0, -2.1);
  scene.add(s3RidgeL, s3RidgeR);

  const westSun = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 22, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.5, 1.48, 0.45) })
  );
  westSun.position.set(set3X - 0.88, 0.85, -1.6);
  scene.add(westSun);
  const westGlow = glow(scene, [set3X - 0.88, 0.85, -1.55], '#ffbe63', 2.0, 0.62);

  const s3Venus = buildVenus(THREE, venusTex, { radius: 0.36, withPole: true, withMarker: true });
  s3Venus.position.set(set3X + 0.42, 1.76, 0.12);
  scene.add(s3Venus);

  const revArrow = buildReverseArrow(THREE, 0.50, [2.35, 0.65, 0.45]);
  revArrow.position.copy(s3Venus.position);
  revArrow.rotation.x = 0.25;
  revArrow.scale.setScalar(0.001);
  scene.add(revArrow);

  // ---------------- SET 4 (x = 78): BIRTHDAY PUNCHLINE FINALE ----------------
  const set4X = 78;
  addSetBase(set4X, basaltTex, sky4);
  const s4SpireL = buildRockSpire(THREE, { h: 1.35, r: 0.35, color: '#472c59' });
  s4SpireL.position.set(set4X - 1.4, 0, -1.8);
  const s4SpireR = buildRockSpire(THREE, { h: 1.35, r: 0.35, color: '#472c59' });
  s4SpireR.position.set(set4X + 1.4, 0, -1.8);
  scene.add(s4SpireL, s4SpireR);
  beam(scene, [set4X - 1.6, 6.4, -0.6], [set4X + 0.3, 0.0, 0.8], { r0: 0.48, r1: 1.85, color: '#ffe09e', strength: 0.24 });

  const s4Venus = buildVenus(THREE, venusTex, { radius: 0.44, withPole: false, withMarker: false });
  s4Venus.position.set(set4X + 0.38, 1.56, 0.12);
  scene.add(s4Venus);

  const crownStars = [];
  for (let i = 0; i < 6; i++) {
    const st = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.068, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.4, 1.85, 0.45) })
    );
    scene.add(st);
    crownStars.push(st);
  }

  // Rising golden stardust across all 4 sets
  const stardust = new Smoke(scene, { color: '#ffd985', maxPoints: 360, H: ctx.H, additive: true, near: 1.2 });
  for (let i = 0; i < 16; i++) {
    const baseX = i < 4 ? (i - 1.5) * 0.7 : i < 8 ? set2X + (i - 5.5) * 0.7 : i < 12 ? set3X + (i - 9.5) * 0.7 : set4X + (i - 13.5) * 0.7;
    stardust.wisps.push({
      n: 5,
      size: 0.10,
      alpha: 0.55,
      speed: 0.13 + (i % 3) * 0.04,
      seed: i * 1.7,
      path: (u, t) => [
        baseX + Math.sin(t * 1.3 + i) * 0.24,
        0.25 + u * 3.5,
        -0.4 + Math.cos(t * 1.1 + i) * 0.65,
      ],
    });
  }

  // ---------------- FULL-BODY QUDO OWL PRESENTER ----------------
  const owlAssets = await QudoOwlCard.loadAssets();
  const owl = new QudoOwlCard(owlAssets, scene, { height: 1.32 });
  owl.draw({ expr: 'surprised', mouth: 0, badge: 'exclaim' });

  // ---------------- CONTINUOUS GLIDING 9:16 CAMERA PATH ----------------
  const camPath = new CamPath([
    { t: 0, pos: [-0.04, 1.00, 5.55], look: [0.0, 0.65, 0.4], fov: 47, creep: 0.22, drift: 0.06 },
    { t: tGezegen, pos: [0.02, 1.04, 5.20], look: [0.04, 0.72, 0.4], fov: 46, move: 'glide', dur: 1.0, creep: 0.18, drift: 0.06 },
    { t: s2Start + 0.18, pos: [set2X, 1.18, 6.05], look: [set2X + 0.02, 0.92, 0.1], fov: 48, move: 'whip', dur: 0.34, creep: 0.18, drift: 0.04 },
    { t: tOysa, pos: [set2X + 0.02, 1.24, 5.75], look: [set2X + 0.02, 0.98, 0.1], fov: 47, move: 'glide', dur: 1.2, creep: 0.16, drift: 0.03 },
    { t: s3Start + 0.18, pos: [set3X, 1.08, 5.65], look: [set3X + 0.02, 0.80, 0.2], fov: 47, move: 'whip', dur: 0.34, creep: 0.18, drift: 0.05 },
    { t: tBatidan + 0.5, pos: [set3X - 0.04, 1.12, 5.35], look: [set3X - 0.06, 0.88, 0.1], fov: 46, move: 'glide', dur: 1.1, creep: 0.14, drift: 0.04 },
    { t: s4Start + 0.18, pos: [set4X, 1.02, 5.50], look: [set4X + 0.02, 0.72, 0.3], fov: 47, move: 'whip', dur: 0.34, creep: 0.10, drift: 0.05 },
    { t: DUR - 0.35, pos: [set4X + 0.04, 1.12, 6.05], look: [set4X + 0.04, 0.70, 0.2], fov: 49, move: 'glide', dur: Math.max(0.8, DUR - s4Start - 0.55), creep: 0.04, drift: 0.04 },
  ], { fps: FPS });

  camPath.kick(0.03, 0.65);
  camPath.kick(t225, 1.15);
  camPath.kick(tTers, 1.05);

  const exprBeats = [
    { t: 0, expr: 'surprised' },
    { t: tDogum, expr: 'curious' },
    { t: tGezegen, expr: 'excited' },
    { t: s2Start, expr: 'curious' },
    { t: t243, expr: 'thinking' },
    { t: t225, expr: 'excited' },
    { t: s3Start, expr: 'curious' },
    { t: tTers, expr: 'surprised' },
    { t: tBatidan, expr: 'excited' },
    { t: s4Start, expr: 'warm' },
    { t: tAksam, expr: 'wink' },
  ];
  const swapTimes = exprBeats.slice(1).map(b => b.t);

  state = {
    sun, owl, camPath, exprBeats, swapTimes, stardust,
    s1Venus, s1RingA, s1RingB,
    set2X, s2Venus, flashRing,
    set3X, s3Venus, revArrow, westSun, westGlow,
    set4X, s4Venus, crownStars,
    s2Start, s3Start, s4Start,
    tDogum, tGezegen, t243, tOysa, t225, tGarip, tTers, tBatidan, tAksam, tBuyurdun,
  };
}

function getExpr(t, beats) {
  const shifted = t + 2 / FPS;
  let out = beats[0].expr;
  for (const b of beats) {
    if (shifted >= b.t) out = b.expr;
    else break;
  }
  return out;
}

export function frame(t, ctx) {
  const {
    sun, owl, camPath, exprBeats, swapTimes, stardust,
    s1Venus, s1RingA, s1RingB,
    set2X, s2Venus, flashRing,
    set3X, s3Venus, revArrow, westSun, westGlow,
    set4X, s4Venus, crownStars,
    s2Start, s3Start, s4Start,
    tDogum, tGezegen, t243, t225, tGarip, tTers, tBatidan, tBuyurdun,
  } = state;

  const camState = camPath.apply(ctx.cam, t);
  const mouth = flap(ctx.env, t, FPS);
  const blink = blinkAt(t, 9, swapTimes, FPS);
  const expr = getExpr(t, exprBeats);

  const centerX = camState.pos.x;
  sun.position.set(centerX - 8, 15, 10);
  sun.target.position.set(centerX, 0, 0);
  sun.target.updateMatrixWorld();

  stardust.update(t);

  // ---- Set 1: Giant Venus + Holographic Time Rings ----
  s1Venus.userData.sphere.rotation.y = -t * 0.14;
  s1Venus.position.y = 1.56 + Math.sin(t * 2.0) * 0.04;
  const ringAPop = springPop((t - tDogum) / 0.35);
  const ringBPop = springPop((t - tGezegen) / 0.35);
  s1RingA.scale.setScalar(ringAPop);
  s1RingA.rotation.z = t * 0.55;
  s1RingB.scale.setScalar(ringBPop);
  s1RingB.rotation.z = -t * 0.42;

  // ---- Set 2: 3D Orrery — Slow spin vs rapid orbit ----
  const orbitU = clamp((t - s2Start) / Math.max(1.0, t225 + 0.55 - s2Start));
  const ang = -Math.PI * 0.35 + orbitU * Math.PI * 2.05;
  s2Venus.position.set(Math.cos(ang) * 0.78, 0, Math.sin(ang) * 0.78);
  s2Venus.userData.sphere.rotation.y = -t * 0.20;
  const lapFlash = t >= t225 ? Math.max(0.001, 1.0 + 0.16 * Math.sin((t - t225) * 14) * Math.exp(-(t - t225) * 2.5)) : 0.001;
  flashRing.scale.setScalar(lapFlash);

  // ---- Set 3: Retrograde Spin + Sun Rising in West ----
  s3Venus.userData.sphere.rotation.y = -t * 1.15;
  const arrPop = springPop((t - tTers) / 0.32);
  revArrow.scale.setScalar(arrPop);
  revArrow.rotation.y = -t * 1.2;

  const sunRiseU = smoother((t - (tBatidan - 0.3)) / 1.45);
  const sunY = lerp(0.85, 2.25, sunRiseU);
  const sunX = set3X - lerp(0.88, 0.72, sunRiseU);
  westSun.position.set(sunX, sunY, -1.6);
  westGlow.position.set(sunX, sunY, -1.55);
  westGlow.scale.setScalar(lerp(1.4, 2.6, sunRiseU));

  // ---- Set 4: Birthday Star Crown Finale ----
  s4Venus.userData.sphere.rotation.y = -t * 0.35;
  s4Venus.position.y = 1.56 + Math.sin(t * 2.2) * 0.04;
  crownStars.forEach((st, i) => {
    const a = t * 1.6 + (i / crownStars.length) * Math.PI * 2;
    st.position.set(
      set4X + 0.38 + Math.cos(a) * 0.60,
      s4Venus.position.y + 0.25 + Math.sin(t * 3 + i) * 0.08,
      0.12 + Math.sin(a) * 0.35
    );
    st.rotation.y = t * 2.2 + i;
  });

  // ---- Full-Body Qudo Owl Framing & Poses ----
  let lOff = [-22, 82], rOff = [28, 76], lPose = 'rest', rPose = 'rest', magScale = 0;
  let lookX = 0.2, lookY = 0.05, badge = null, pose = null;

  if (t < s2Start) {
    owl.setPos(-0.44, 0, 1.55, 0.85);
    owl.setTint(1.0, 0.99, 0.97);
    if (t < 0.95) {
      rOff = [78, 6]; rPose = 'open'; magScale = 1.0; badge = 'exclaim'; lookX = 0.25; lookY = 0.15;
    } else if (t >= tGezegen - 0.15) {
      rOff = [76, 16]; rPose = 'point'; badge = 'sparkle'; lookX = 0.38; lookY = 0.25;
    } else {
      rOff = [72, 22]; rPose = 'point'; lookX = 0.35; lookY = 0.22;
    }
  } else if (t < s3Start) {
    owl.setPos(set2X - 0.36, 0, 1.55, 0.84);
    owl.setTint(0.97, 0.99, 1.02);
    if (t >= t225 - 0.1) {
      rOff = [76, 14]; rPose = 'point'; badge = 'bulb'; lookX = 0.35; lookY = 0.30;
    } else if (t >= t243 - 0.1) {
      lOff = [-68, 22]; lPose = 'open'; rOff = [72, 18]; rPose = 'open'; lookX = 0.25; lookY = 0.28;
    } else {
      rOff = [72, 20]; rPose = 'open'; lookX = 0.30; lookY = 0.28;
    }
  } else if (t < s4Start) {
    owl.setPos(set3X - 0.44, 0, 1.58, 0.84);
    owl.setTint(1.0, 0.98, 0.96);
    if (t >= tBatidan - 0.15) {
      lOff = [-74, 10]; lPose = 'point'; lookX = -0.45; lookY = 0.35;
    } else if (t >= tTers - 0.10) {
      lOff = [-68, 16]; lPose = 'stop'; badge = 'exclaim'; lookX = 0.35; lookY = 0.32;
    } else if (t >= tGarip - 0.1) {
      badge = 'question'; rOff = [68, 22]; rPose = 'open'; lookX = 0.25; lookY = 0.20;
    } else {
      rOff = [68, 24]; rPose = 'open'; lookX = 0.20; lookY = 0.18;
    }
  } else {
    owl.setPos(set4X - 0.42, 0, 1.52, 0.86);
    owl.setTint(1.0, 0.99, 0.96);
    if (t >= tBuyurdun + 0.32) {
      // Final tail beat holds the official illustrated "Fikir Buluyor" cutout pose!
      pose = 'idea';
    } else {
      rOff = [76, 14]; rPose = 'open'; badge = 'sparkle'; lookX = 0.28; lookY = 0.15;
    }
  }

  owl.face(ctx.cam);
  owl.castFrom(sun.position, true);
  owl.draw({ mouth, blink, expr, look: lookX, lookY, lOff, rOff, lPose, rPose, magScale, badge, pose });

  const distToOwl = ctx.cam.position.distanceTo(owl.mesh.position);
  return {
    focus: Math.max(2.0, distToOwl),
    coc: camState.moving > 0.15 ? 0 : 1.9,
    range: 8.5,
    sat: 1.14,
    lift: [0.058, 0.052, 0.102],
    vignette: 0.18,
    contrast: 1.06,
    bloom: 0.65,
    bloomAt: 1.05,
    blur: camState.moving > 0.12 ? 12 : 1,
  };
}
