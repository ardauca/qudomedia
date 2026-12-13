// story.js — "Ahtapotun 3 Kalbi" | 3D Bioluminescent Reef + Circulatory Diagram + Qudo Owl Presenter
import { CamPath, smoother } from 'yumurta/camera.js';
import { Smoke, beam, glow } from 'yumurta/fx.js';
import { blinkAt, flap } from 'yumurta/toon.js';
import { QudoOwlCard } from '/engine3d/src/qudo-owl-card.js';

export const FPS = 30;
export let DUR = 13.568;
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

function makeSandTex(topHex, botHex, fleckHex) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, topHex);
  gr.addColorStop(1, botHex);
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 360; i++) {
    const x = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * 512;
    const y = ((Math.sin(i * 78.233) * 43758.5453) % 1 + 1) % 1 * 512;
    g.fillStyle = fleckHex;
    g.globalAlpha = 0.14 + (i % 4) * 0.04;
    g.beginPath();
    g.ellipse(x, y, 6 + (i % 6) * 2, 2.5 + (i % 3), (i % 5) * 0.4, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new ctxTHREE.CanvasTexture(c);
  tex.colorSpace = ctxTHREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = ctxTHREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function makeWaterBackdropTex(topHex, midHex, botHex) {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, topHex);
  gr.addColorStop(0.55, midHex);
  gr.addColorStop(1, botHex);
  g.fillStyle = gr;
  g.fillRect(0, 0, 16, 256);
  const tex = new ctxTHREE.CanvasTexture(c);
  tex.colorSpace = ctxTHREE.SRGBColorSpace;
  return tex;
}

function buildHeart(THREE, { rgb = [2.2, 0.38, 0.68], scale = 1 } = {}) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...rgb) });
  const lobeGeo = new THREE.SphereGeometry(0.11, 14, 12);
  const lL = new THREE.Mesh(lobeGeo, mat);
  lL.position.set(-0.075, 0.05, 0);
  const lR = new THREE.Mesh(lobeGeo, mat);
  lR.position.set(0.075, 0.05, 0);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.22, 16), mat);
  tip.position.set(0, -0.065, 0);
  tip.rotation.z = Math.PI;
  grp.add(lL, lR, tip);
  grp.scale.setScalar(scale);
  grp.userData.mat = mat;
  return grp;
}

function buildCoral(THREE, { color = '#f27d59', height = 0.85, branches = 4 } = {}) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.04 });
  for (let i = 0; i < branches; i++) {
    const ang = (i / branches) * Math.PI * 2 + 0.3;
    const tilt = 0.25 + (i % 2) * 0.16;
    const h = height * (0.72 + (i % 3) * 0.16);
    const pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(ang) * 0.14 * tilt, h * 0.5, Math.sin(ang) * 0.14 * tilt),
      new THREE.Vector3(Math.cos(ang) * 0.28 * tilt, h, Math.sin(ang) * 0.28 * tilt),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.068, 8, false), mat);
    tube.castShadow = tube.receiveShadow = true;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat);
    tip.position.copy(pts[2]);
    tip.castShadow = tip.receiveShadow = true;
    grp.add(tube, tip);
  }
  return grp;
}

function buildPebbles(THREE, cx, count = 14, spreadX = 3.2, spreadZ = 2.6, glowColor = null) {
  const grp = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const px = cx + Math.sin(i * 4.7) * spreadX * 0.5;
    const pz = -0.8 + Math.cos(i * 3.1) * spreadZ * 0.5;
    const r = 0.08 + (i % 4) * 0.045;
    const isGlow = glowColor && i % 4 === 0;
    const mat = isGlow
      ? new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...glowColor) })
      : new THREE.MeshStandardMaterial({ color: i % 2 ? '#5a788f' : '#738fa1', roughness: 0.88 });
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
    m.position.set(px, r * 0.45, pz);
    m.scale.set(1.25, 0.62, 1.0);
    m.castShadow = !isGlow;
    m.receiveShadow = true;
    grp.add(m);
  }
  return grp;
}

function buildOctopus(THREE, { bodyColor = '#d95c7a', spotColor = '#f7a1b0', scale = 1 } = {}) {
  const grp = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.58, metalness: 0.04 });
  const spotMat = new THREE.MeshStandardMaterial({ color: spotColor, roughness: 0.55 });

  // Plump bulbous head/mantle
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 22, 18), bodyMat);
  head.position.set(0, 0.72, 0);
  head.scale.set(0.95, 1.15, 0.92);
  head.castShadow = head.receiveShadow = true;
  grp.add(head);

  // Cute mantle spots
  for (const [sx, sy, sz, sr] of [[-0.22, 0.94, 0.24, 0.06], [0.24, 0.90, 0.22, 0.055], [0.06, 1.06, 0.20, 0.05]]) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(sr, 10, 8), spotMat);
    sp.position.set(sx, sy, sz);
    grp.add(sp);
  }

  // Friendly big cartoon eyes
  const eyeWMat = new THREE.MeshBasicMaterial({ color: '#fdfaf2' });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#1b1629' });
  for (const side of [-1, 1]) {
    const ew = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), eyeWMat);
    ew.position.set(side * 0.16, 0.68, 0.34);
    ew.scale.set(1, 1.08, 0.65);
    const ep = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), pupilMat);
    ep.position.set(side * 0.15, 0.68, 0.40);
    grp.add(ew, ep);
  }

  // 6 articulated tentacles (pairs of curved tubes we can update cleanly or pivot per-group)
  const tentacles = [];
  const angles = [-2.25, -1.55, -0.85, 0.85, 1.55, 2.25];
  for (let i = 0; i < angles.length; i++) {
    const ang = angles[i];
    const tPivot = new THREE.Group();
    tPivot.position.set(Math.sin(ang) * 0.22, 0.40, Math.cos(ang) * 0.18);

    const dx = Math.sin(ang);
    const dz = Math.cos(ang);
    const pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(dx * 0.18, -0.18, dz * 0.14),
      new THREE.Vector3(dx * 0.36, -0.34, dz * 0.22),
      new THREE.Vector3(dx * 0.46, -0.30, dz * 0.26),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.072, 8, false), bodyMat);
    tube.castShadow = tube.receiveShadow = true;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), bodyMat);
    tip.position.copy(pts[3]);
    tip.castShadow = true;
    tPivot.add(tube, tip);
    grp.add(tPivot);
    tentacles.push({ pivot: tPivot, side: dx >= 0 ? 1 : -1, idx: i });
  }

  grp.scale.setScalar(scale);
  grp.userData.tentacles = tentacles;
  grp.userData.head = head;
  return grp;
}

function buildBloodStrand(THREE, scene, pts, { radius = 0.032, tubeRgb = [0.18, 0.62, 0.98], packetRgb = [0.35, 1.95, 2.35], speed = 0.65, packetCount = 3 } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 32, radius, 8, false),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...tubeRgb) })
  );
  scene.add(tube);

  const packets = [];
  const pGeo = new THREE.SphereGeometry(radius * 2.1, 10, 8);
  const pMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...packetRgb) });
  for (let i = 0; i < packetCount; i++) {
    const sp = new THREE.Mesh(pGeo, pMat);
    scene.add(sp);
    packets.push({ mesh: sp, offset: i / packetCount, speed });
  }
  return { curve, tube, packets, phase: 0 };
}

export async function setup(ctx) {
  const { THREE, scene, words } = ctx;
  ctxTHREE = THREE;

  const lastW = words[words.length - 1];
  DUR = Number(((lastW?.end ?? 12.92) + 0.35).toFixed(3));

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

  const tAhtapot = W('ahtapotların', 0, 1.26);
  const tTam = W('tam', 0, 1.88);
  const tUc = W('üç', 0, 2.12);
  const tKalbi = W('kalbi', 0, 2.36);
  const tIkisi = W('ikisi', 0, 3.86);
  const tBiri = W('biri', 0, 5.10);
  const tMavi = W('mavi', 0, 6.14);
  const tGarip = W('garip', 0, 7.44);
  const tYuzdugunde = W('yüzdüğünde', 0, 8.96);
  const tDurur = W('durur', 0, 9.90);
  const tBuYuzden = W('bu', 0, 10.24);
  const tYurumeyi = W('yürümeyi', 0, 12.12);
  const tSecer = W('seçer', 0, 12.54);

  const s2Start = (W('muydun', 0, 3.30) + tIkisi) / 2;
  const s3Start = (tDurur + 0.24 + tBuYuzden) / 2;

  SHOTS = [
    { shot: 1, start: 0, end: Number(s2Start.toFixed(3)) },
    { shot: 2, start: Number(s2Start.toFixed(3)), end: Number(s3Start.toFixed(3)) },
    { shot: 3, start: Number(s3Start.toFixed(3)), end: DUR },
  ];

  scene.background = new THREE.Color('#215773');
  scene.fog = new THREE.Fog('#174159', 18, 70);

  const hemi = new THREE.HemisphereLight('#8ce0f0', '#182b47', 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffdf9e', 3.1);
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

  const sandTex = makeSandTex('#e0c38b', '#b8945e', '#f5dfa9');
  const deepSandTex = makeSandTex('#2a5570', '#18364d', '#4882a3');
  const waterTex1 = makeWaterBackdropTex('#4db5c9', '#1e5b78', '#14334d');
  const waterTex2 = makeWaterBackdropTex('#1f4c73', '#142f4f', '#101d36');
  const waterTex3 = makeWaterBackdropTex('#5bc4cf', '#256c85', '#173b54');

  const addSetFloorAndSky = (cx, floorTex, skyTex) => {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 22),
      new THREE.MeshBasicMaterial({ map: skyTex, fog: false })
    );
    plane.position.set(cx, 5.2, -13);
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

  // ---------------- SET 1 (x = 0): SUNLIT CORAL HOOK ----------------
  addSetFloorAndSky(0, sandTex, waterTex1);
  const c1L = buildCoral(THREE, { color: '#f27857', height: 1.05, branches: 5 });
  c1L.position.set(-1.35, 0, -1.2);
  const c1R = buildCoral(THREE, { color: '#e6a145', height: 0.92, branches: 4 });
  c1R.position.set(1.28, 0, -1.3);
  const c1Back = buildCoral(THREE, { color: '#53b8a8', height: 1.35, branches: 5 });
  c1Back.position.set(0.15, 0, -3.2);
  scene.add(c1L, c1R, c1Back, buildPebbles(THREE, 0, 14, 3.0, 2.5, [0.4, 1.4, 1.3]));

  beam(scene, [-2.2, 6.4, -0.6], [0.25, 0.0, 0.8], { r0: 0.42, r1: 1.75, color: '#ffe8b5', strength: 0.25 });
  beam(scene, [1.4, 6.2, -1.8], [-0.4, 0.0, 0.6], { r0: 0.36, r1: 1.45, color: '#a8f0ff', strength: 0.16 });

  const hookOcto = buildOctopus(THREE, { bodyColor: '#de5b7d', spotColor: '#fab0be', scale: 0.96 });
  hookOcto.position.set(0.42, 0.02, 0.35);
  hookOcto.rotation.y = -0.22;
  scene.add(hookOcto);

  const hookHearts = [
    buildHeart(THREE, { rgb: [0.35, 1.95, 1.75], scale: 0.85 }),
    buildHeart(THREE, { rgb: [2.35, 0.42, 0.72], scale: 1.05 }),
    buildHeart(THREE, { rgb: [0.35, 1.95, 1.75], scale: 0.85 }),
  ];
  const hookHeartPos = [
    [0.06, 1.42, 0.70],
    [0.42, 1.58, 0.80],
    [0.78, 1.42, 0.70],
  ];
  hookHearts.forEach((h, idx) => {
    h.position.set(...hookHeartPos[idx]);
    h.scale.setScalar(0.001);
    scene.add(h);
  });

  // ---------------- SET 2 (x = 24): CIRCULATORY ANATOMY & HEART-STOP TWIST ----------------
  const set2X = 24;
  addSetFloorAndSky(set2X, deepSandTex, waterTex2);
  scene.add(buildPebbles(THREE, set2X, 12, 3.2, 2.4, [0.25, 1.25, 1.85]));
  const c2L = buildCoral(THREE, { color: '#539ec4', height: 0.9, branches: 4 });
  c2L.position.set(set2X - 1.35, 0, -1.8);
  const c2R = buildCoral(THREE, { color: '#539ec4', height: 0.9, branches: 4 });
  c2R.position.set(set2X + 1.35, 0, -1.8);
  scene.add(c2L, c2R);
  glow(scene, [set2X, 1.75, -0.8], '#4de3ff', 2.2, 0.35);

  // Translucent diagram ring backing
  const diaRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.88, 0.030, 12, 42),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.28, 1.15, 1.45) })
  );
  diaRing.position.set(set2X + 0.08, 1.62, -0.35);
  scene.add(diaRing);

  const gillHeartL = buildHeart(THREE, { rgb: [0.32, 1.90, 1.75], scale: 0.96 });
  gillHeartL.position.set(set2X - 0.54, 1.78, 0.0);
  const gillHeartR = buildHeart(THREE, { rgb: [0.32, 1.90, 1.75], scale: 0.96 });
  gillHeartR.position.set(set2X + 0.70, 1.78, 0.0);
  const mainHeart = buildHeart(THREE, { rgb: [2.45, 0.45, 0.72], scale: 1.32 });
  mainHeart.position.set(set2X + 0.08, 1.54, 0.12);
  scene.add(gillHeartL, gillHeartR, mainHeart);

  const s2Strands = [
    buildBloodStrand(THREE, scene, [
      [set2X - 0.54, 1.78, 0.0],
      [set2X - 0.24, 1.92, 0.06],
      [set2X + 0.08, 1.54, 0.12],
    ], { speed: 0.72, packetCount: 2 }),
    buildBloodStrand(THREE, scene, [
      [set2X + 0.70, 1.78, 0.0],
      [set2X + 0.40, 1.92, 0.06],
      [set2X + 0.08, 1.54, 0.12],
    ], { speed: 0.72, packetCount: 2 }),
    buildBloodStrand(THREE, scene, [
      [set2X + 0.08, 1.54, 0.12],
      [set2X + 0.08, 1.12, 0.18],
      [set2X - 0.36, 0.88, 0.08],
    ], { speed: 0.85, packetCount: 3 }),
    buildBloodStrand(THREE, scene, [
      [set2X + 0.08, 1.54, 0.12],
      [set2X + 0.08, 1.12, 0.18],
      [set2X + 0.52, 0.88, 0.08],
    ], { speed: 0.85, packetCount: 3 }),
  ];

  // Small swimming octopus silhouette in Set 2 top corner when "yüzdüğünde" triggers
  const swimOcto = buildOctopus(THREE, { bodyColor: '#e06c8e', spotColor: '#ffc2cf', scale: 0.46 });
  swimOcto.position.set(set2X + 0.08, 2.28, -0.15);
  scene.add(swimOcto);

  // ---------------- SET 3 (x = 48): SUNLIT SEABED WALK FINALE ----------------
  const set3X = 48;
  addSetFloorAndSky(set3X, sandTex, waterTex3);
  scene.add(buildPebbles(THREE, set3X, 18, 4.2, 2.8, [1.3, 1.1, 0.4]));
  const c3L = buildCoral(THREE, { color: '#f28c59', height: 1.15, branches: 5 });
  c3L.position.set(set3X - 1.45, 0, -1.4);
  const c3R = buildCoral(THREE, { color: '#4dc4b0', height: 1.05, branches: 4 });
  c3R.position.set(set3X + 1.50, 0, -1.5);
  scene.add(c3L, c3R);
  beam(scene, [set3X - 1.8, 6.4, -0.5], [set3X + 0.2, 0.0, 0.8], { r0: 0.48, r1: 1.95, color: '#ffe7ae', strength: 0.26 });

  const walkOcto = buildOctopus(THREE, { bodyColor: '#e36385', spotColor: '#ffb5c3', scale: 0.96 });
  walkOcto.position.set(set3X + 0.35, 0.02, 0.35);
  scene.add(walkOcto);

  const walkHearts = [
    buildHeart(THREE, { rgb: [0.35, 1.95, 1.75], scale: 0.45 }),
    buildHeart(THREE, { rgb: [2.35, 0.45, 0.72], scale: 0.56 }),
    buildHeart(THREE, { rgb: [0.35, 1.95, 1.75], scale: 0.45 }),
  ];
  walkHearts.forEach(h => scene.add(h));

  // Underwater rising golden/aqua bubbles
  const bubbles = new Smoke(scene, { color: '#bdf5ff', maxPoints: 360, H: ctx.H, additive: true, near: 1.2 });
  for (let i = 0; i < 14; i++) {
    const baseX = i < 5 ? (i - 2) * 0.65 : i < 9 ? set2X + (i - 7) * 0.65 : set3X + (i - 11.5) * 0.65;
    bubbles.wisps.push({
      n: 6,
      size: 0.11,
      alpha: 0.55,
      speed: 0.14 + (i % 3) * 0.04,
      seed: i * 1.9,
      path: (u, t) => [
        baseX + Math.sin(t * 1.6 + i) * 0.22,
        0.25 + u * 3.4,
        -0.4 + Math.cos(t * 1.3 + i) * 0.65,
      ],
    });
  }

  // ---------------- QUDO OWL PRESENTER CARD ----------------
  const owlAssets = await QudoOwlCard.loadAssets();
  const owl = new QudoOwlCard(owlAssets, scene, { height: 1.28 });
  owl.draw({ expr: 'surprised', mouth: 0 });

  // ---------------- CONTINUOUS GLIDING 9:16 CAMERA PATH ----------------
  const camPath = new CamPath([
    { t: 0, pos: [-0.04, 0.98, 5.55], look: [0.0, 0.58, 0.6], fov: 47, creep: 0.22, drift: 0.06 },
    { t: tUc, pos: [0.02, 1.02, 5.15], look: [0.02, 0.70, 0.5], fov: 46, move: 'glide', dur: 0.95, creep: 0.18, drift: 0.06 },
    { t: s2Start + 0.18, pos: [set2X, 1.28, 6.05], look: [set2X, 1.04, 0.15], fov: 48, move: 'whip', dur: 0.34, creep: 0.18, drift: 0.05 },
    { t: tGarip, pos: [set2X + 0.02, 1.32, 5.80], look: [set2X + 0.02, 1.10, 0.12], fov: 47, move: 'glide', dur: 1.0, creep: 0.18, drift: 0.04 },
    { t: s3Start + 0.18, pos: [set3X, 0.98, 5.45], look: [set3X + 0.04, 0.58, 0.4], fov: 47, move: 'whip', dur: 0.34, creep: 0.10, drift: 0.05 },
    { t: DUR - 0.35, pos: [set3X + 0.06, 1.12, 6.10], look: [set3X + 0.06, 0.55, 0.3], fov: 49, move: 'glide', dur: Math.max(0.8, DUR - s3Start - 0.55), creep: 0.04, drift: 0.04 },
  ], { fps: FPS });

  camPath.kick(0.03, 0.65);
  camPath.kick(tDurur, 1.25);

  const exprBeats = [
    { t: 0, expr: 'surprised' },
    { t: tAhtapot, expr: 'curious' },
    { t: tUc, expr: 'excited' },
    { t: s2Start, expr: 'curious' },
    { t: tMavi, expr: 'excited' },
    { t: tGarip, expr: 'curious' },
    { t: tDurur, expr: 'serious' },
    { t: s3Start, expr: 'warm' },
    { t: tYurumeyi, expr: 'wink' },
  ];
  const swapTimes = exprBeats.slice(1).map(b => b.t);

  state = {
    sun, owl, camPath, exprBeats, swapTimes, bubbles,
    hookOcto, hookHearts, hookHeartPos,
    set2X, gillHeartL, gillHeartR, mainHeart, s2Strands, swimOcto,
    set3X, walkOcto, walkHearts,
    s2Start, s3Start, tAhtapot, tTam, tUc, tKalbi, tIkisi, tBiri, tMavi, tGarip, tYuzdugunde, tDurur, tYurumeyi, tSecer,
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
    sun, owl, camPath, exprBeats, swapTimes, bubbles,
    hookOcto, hookHearts, hookHeartPos,
    set2X, gillHeartL, gillHeartR, mainHeart, s2Strands, swimOcto,
    set3X, walkOcto, walkHearts,
    s2Start, s3Start, tTam, tUc, tKalbi, tIkisi, tBiri, tMavi, tYuzdugunde, tDurur, tYurumeyi,
  } = state;

  const camState = camPath.apply(ctx.cam, t);
  const mouth = flap(ctx.env, t, FPS);
  const blink = blinkAt(t, 5, swapTimes, FPS);
  const expr = getExpr(t, exprBeats);

  const centerX = camState.pos.x;
  sun.position.set(centerX - 8, 15, 10);
  sun.target.position.set(centerX, 0, 0);
  sun.target.updateMatrixWorld();

  bubbles.update(t);

  // ---- Set 1: Hook octopus + 1-2-3 popping hearts ----
  hookOcto.userData.head.rotation.z = Math.sin(t * 2.4) * 0.04;
  for (const ten of hookOcto.userData.tentacles) {
    ten.pivot.rotation.x = Math.sin(t * 3.1 + ten.idx) * 0.10;
  }
  const heartTriggers = [tTam, tUc, tKalbi];
  hookHearts.forEach((h, i) => {
    const pop = springPop((t - heartTriggers[i]) / 0.32);
    const pulse = 1 + 0.09 * Math.sin(t * 7.5 + i * 1.1);
    const baseS = i === 1 ? 1.05 : 0.85;
    h.scale.setScalar(baseS * pop * pulse);
    h.position.y = hookHeartPos[i][1] + Math.sin(t * 2.5 + i) * 0.03;
  });

  // ---- Set 2: Circulatory diagram + heart freeze on "durur!" ----
  const heartStopped = t >= tDurur;
  const swimPhase = clamp((t - tYuzdugunde) / 0.8);
  const gillBeat = 1 + 0.12 * Math.max(0, Math.sin(t * 8.5));
  gillHeartL.scale.setScalar(0.96 * gillBeat);
  gillHeartR.scale.setScalar(0.96 * gillBeat);

  if (heartStopped) {
    mainHeart.scale.setScalar(1.22);
    mainHeart.userData.mat.color.setRGB(0.28, 0.22, 0.36);
  } else {
    const mainBeat = 1 + 0.16 * Math.max(0, Math.sin(t * (t >= tYuzdugunde ? 12.0 : 8.5)));
    mainHeart.scale.setScalar(1.32 * mainBeat);
    mainHeart.userData.mat.color.setRGB(2.45, 0.45, 0.72);
  }

  // Freeze blood flow when main heart stops
  const activeTime = heartStopped ? tDurur : t;
  const speedBoost = !heartStopped && t >= tYuzdugunde ? 1.35 : 1.0;
  for (let si = 0; si < s2Strands.length; si++) {
    const st = s2Strands[si];
    const isMainOut = si >= 2;
    const flowT = isMainOut ? activeTime : t;
    for (const pk of st.packets) {
      const rawU = (flowT * pk.speed * speedBoost + pk.offset) % 1;
      const u = rawU < 0 ? rawU + 1 : rawU;
      pk.mesh.position.copy(st.curve.getPointAt(u));
    }
  }

  swimOcto.position.y = 2.26 + Math.sin(t * 4.2) * 0.06 + swimPhase * 0.14;
  swimOcto.position.x = set2X + 0.08 + Math.sin(t * 1.8) * 0.15;
  for (const ten of swimOcto.userData.tentacles) {
    ten.pivot.rotation.x = -0.35 + Math.sin(t * 7.5 + ten.idx) * 0.22;
  }

  // ---- Set 3: Walking octopus on sunlit seabed ----
  const walkProgress = clamp((t - s3Start) / Math.max(0.5, state.tSecer - s3Start + 0.4));
  const octoX = set3X + 0.18 + walkProgress * 0.55;
  walkOcto.position.set(octoX, 0.02 + Math.abs(Math.sin(t * 5.2)) * 0.05, 0.35);
  walkOcto.rotation.y = 0.28;
  for (const ten of walkOcto.userData.tentacles) {
    ten.pivot.rotation.x = Math.sin(t * 7.0 + ten.idx * 1.4) * 0.28;
    ten.pivot.rotation.z = Math.cos(t * 7.0 + ten.idx) * 0.12;
  }
  const whOffsets = [[-0.24, 0.84], [0.0, 0.96], [0.24, 0.84]];
  walkHearts.forEach((h, i) => {
    const p = 1 + 0.10 * Math.sin(t * 7.5 + i);
    h.position.set(octoX + whOffsets[i][0], walkOcto.position.y + whOffsets[i][1] + 0.28, 0.62);
    h.scale.setScalar((i === 1 ? 0.56 : 0.45) * p);
  });

  // ---- Qudo Owl Presenter Placement & Gestures ----
  let lOff = [-22, 82], rOff = [28, 76], lPose = 'rest', rPose = 'rest', magScale = 0;
  let lookX = 0.2, lookY = -0.05;

  if (t < s2Start) {
    owl.setPos(-0.44, 0, 1.45, 0.86);
    owl.setTint(1.0, 0.99, 0.96);
    if (t < 1.15) {
      rOff = [78, 6]; rPose = 'open'; magScale = 1.0; lookX = 0.25; lookY = 0.0;
    } else if (t >= tTam) {
      rOff = [74, 18]; rPose = 'point'; lookX = 0.42; lookY = 0.12;
    } else {
      lOff = [-60, 26]; lPose = 'open'; lookX = 0.35; lookY = 0.0;
    }
  } else if (t < s3Start) {
    owl.setPos(set2X - 0.46, 0, 1.55, 0.86);
    owl.setTint(0.95, 0.99, 1.02);
    if (t >= tDurur - 0.08) {
      lOff = [-68, 16]; lPose = 'stop'; rOff = [68, 22]; rPose = 'open'; lookX = 0.35; lookY = 0.20;
    } else if (t >= tMavi - 0.15 && t < tYuzdugunde) {
      rOff = [76, 12]; rPose = 'point'; lookX = 0.40; lookY = 0.15;
    } else if (t >= tIkisi && t < tBiri) {
      lOff = [-68, 20]; lPose = 'open'; rOff = [72, 20]; rPose = 'open'; lookX = 0.25; lookY = 0.18;
    } else {
      rOff = [72, 22]; rPose = 'open'; lookX = 0.35; lookY = 0.20;
    }
  } else {
    owl.setPos(set3X - 0.48, 0, 1.50, 0.90);
    owl.setTint(1.0, 0.99, 0.96);
    if (t >= tYurumeyi - 0.15) {
      rOff = [76, 10]; rPose = 'open'; magScale = 1.0; lookX = 0.25; lookY = 0.0;
    } else {
      rOff = [74, 22]; rPose = 'point'; lookX = 0.40; lookY = -0.05;
    }
  }

  owl.face(ctx.cam);
  owl.castFrom(sun.position, true);
  owl.draw({ mouth, blink, expr, look: lookX, lookY, lOff, rOff, lPose, rPose, magScale });

  const inDiagram = t >= s2Start && t < s3Start;
  const distToOwl = ctx.cam.position.distanceTo(owl.mesh.position);
  return {
    focus: Math.max(2.0, distToOwl),
    coc: camState.moving > 0.15 ? 0 : (inDiagram ? 2.4 : 1.8),
    range: 8.5,
    sat: 1.14,
    lift: inDiagram ? [0.055, 0.055, 0.105] : [0.062, 0.065, 0.100],
    vignette: inDiagram ? 0.22 : 0.14,
    contrast: 1.06,
    bloom: inDiagram ? 0.72 : 0.56,
    bloomAt: 1.05,
    blur: camState.moving > 0.12 ? 12 : 1,
  };
}
