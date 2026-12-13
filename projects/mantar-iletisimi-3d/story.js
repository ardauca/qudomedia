// story.js — 3D Bioluminescent Mycelium World + Articulated 2D Qudo Owl Presenter
// Follows kodlaciz/yumurta-stili measured rules:
//  - Every beat pinned to words.json via W(word, occ)
//  - Zero pure #000000; luminous sunlit contrast + cool twilight fill + cast shadows
//  - Continuous gliding CamPath (creep + drift + blurred whip transitions + 7-frame kick)
//  - Narrow 9:16 framing calibrated (trees/mushrooms inside +/-1.1m, owl centered cleanly)
import { CamPath, smoother } from 'yumurta/camera.js';
import { Smoke, beam, glow } from 'yumurta/fx.js';
import { blinkAt, flap } from 'yumurta/toon.js';
import { QudoOwlCard } from '/engine3d/src/qudo-owl-card.js';

export const FPS = 30;
export let DUR = 40.672;
export let SHOTS = [];

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function makeGroundTex(topCol, botCol, fleckCol) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, topCol);
  gr.addColorStop(1, botCol);
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    const x = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * 512;
    const y = ((Math.sin(i * 78.233) * 43758.5453) % 1 + 1) % 1 * 512;
    g.fillStyle = fleckCol;
    g.globalAlpha = 0.16 + (i % 5) * 0.03;
    g.beginPath();
    g.ellipse(x, y, 5 + (i % 7) * 2, 2.5 + (i % 4), (i % 6) * 0.5, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new ctxTHREE.CanvasTexture(c);
  tex.colorSpace = ctxTHREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = ctxTHREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function makeMushroomCapTex(baseHex = '#e65842') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#fff9ee';
  for (let i = 0; i < 16; i++) {
    const sx = ((i * 89) % 480) + 16;
    const sy = 45 + ((i * 53) % 155);
    const r = 14 + (i % 4) * 6;
    g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill();
  }
  const tex = new ctxTHREE.CanvasTexture(c);
  tex.colorSpace = ctxTHREE.SRGBColorSpace;
  return tex;
}

function makeSkyGradientTex(topHex, botHex) {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, topHex);
  gr.addColorStop(1, botHex);
  g.fillStyle = gr;
  g.fillRect(0, 0, 16, 256);
  const tex = new ctxTHREE.CanvasTexture(c);
  tex.colorSpace = ctxTHREE.SRGBColorSpace;
  return tex;
}

let ctxTHREE;
let state = {};

function buildTree(THREE, { height = 3.2, canopyCol = '#68ba6d', trunkCol = '#8a5d48', scale = 1 } = {}) {
  const grp = new THREE.Group();
  const trunkH = height * 0.58;
  const trunkMat = new THREE.MeshStandardMaterial({ color: trunkCol, roughness: 0.90, metalness: 0.02 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * height * 0.42, 0.21 * height * 0.42, trunkH, 10), trunkMat);
  trunk.position.y = trunkH / 2;
  trunk.castShadow = trunk.receiveShadow = true;
  grp.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: canopyCol, roughness: 0.84, metalness: 0.02 });
  const cr = height * 0.30;
  const blobs = [
    [0, trunkH + cr * 0.55, 0, cr],
    [-cr * 0.62, trunkH + cr * 0.16, 0.12, cr * 0.72],
    [cr * 0.62, trunkH + cr * 0.18, -0.10, cr * 0.70],
    [0, trunkH + cr * 0.22, cr * 0.42, cr * 0.64],
  ];
  for (const [bx, by, bz, r] of blobs) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), leafMat);
    m.position.set(bx, by, bz);
    m.castShadow = m.receiveShadow = true;
    grp.add(m);
  }
  grp.scale.setScalar(scale);
  grp.userData.leafMat = leafMat;
  return grp;
}

function buildMushroom(THREE, { scale = 1, capColor = '#e65540', hdrGlow = [0.22, 1.35, 1.25] } = {}) {
  const grp = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: '#fbf4e6', roughness: 0.86 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 0.68, 12), stemMat);
  stem.position.y = 0.34;
  stem.castShadow = stem.receiveShadow = true;
  grp.add(stem);

  const gillMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...hdrGlow) });
  const gill = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.14, 0.08, 16), gillMat);
  gill.position.y = 0.64;
  grp.add(gill);

  const capMat = new THREE.MeshStandardMaterial({ map: makeMushroomCapTex(capColor), roughness: 0.75 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), capMat);
  cap.position.y = 0.63;
  cap.scale.set(1, 0.72, 1);
  cap.castShadow = cap.receiveShadow = true;
  grp.add(cap);

  grp.scale.setScalar(scale);
  return grp;
}

function buildRootBranch(THREE, pts, r0 = 0.14, r1 = 0.03, color = '#856752') {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, 22, r0, 7, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const segU = Math.min(1, Math.floor(i / 8) / 22);
    const center = curve.getPointAt(segU);
    const s = lerp(1.0, r1 / r0, segU);
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * s,
      center.y + (pos.getY(i) - center.y) * s,
      center.z + (pos.getZ(i) - center.z) * s
    );
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.90 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function buildBioStrand(THREE, scene, pts, { radius = 0.03, rgb = [1.45, 1.2, 0.35], packetRgb = [0.35, 1.9, 1.75], speed = 0.45, packetCount = 2 } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const tubeGeo = new THREE.TubeGeometry(curve, 36, radius, 6, false);
  const tubeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...rgb) });
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  scene.add(tube);

  const packets = [];
  const pGeo = new THREE.SphereGeometry(radius * 2.1, 10, 8);
  const pMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...packetRgb) });
  for (let i = 0; i < packetCount; i++) {
    const sp = new THREE.Mesh(pGeo, pMat);
    scene.add(sp);
    packets.push({ mesh: sp, offset: i / packetCount, speed });
  }
  return { curve, tube, tubeMat, packets };
}

function buildBeetle(THREE) {
  const grp = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#e6333f', roughness: 0.38 })
  );
  shell.scale.set(1.25, 0.85, 0.95);
  grp.add(shell);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#221c2a', roughness: 0.6 })
  );
  head.position.set(0.12, -0.01, 0);
  grp.add(head);

  const wingMat = new THREE.MeshBasicMaterial({ color: '#eef7ff', transparent: true, opacity: 0.78, side: THREE.DoubleSide });
  const wL = new THREE.Mesh(new THREE.CircleGeometry(0.09, 8), wingMat);
  wL.position.set(-0.02, 0.08, 0.06);
  wL.rotation.x = Math.PI * 0.4;
  const wR = wL.clone();
  wR.position.z = -0.06;
  wR.rotation.x = -Math.PI * 0.4;
  grp.add(wL, wR);
  grp.userData = { wL, wR };
  return grp;
}

export async function setup(ctx) {
  const { THREE, scene, words } = ctx;
  ctxTHREE = THREE;

  const lastW = words[words.length - 1];
  DUR = Number(((lastW?.end ?? 40.38) + 0.30).toFixed(3));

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

  const tWalk = W('ormanda', 0, 1.16);
  const tDive = W('altında', 0, 4.10);
  const tInternet = W('internet', 0, 5.45);
  const tMantar = W('mantarlar', 0, 8.70);
  const tHyphae = W('milyarlarca', 0, 9.70);
  const tBedava = W('peki', 0, 13.04);
  const tHayir = W('hayır', 0, 15.10);
  const tSeker = W('şekeri', 0, 17.0);
  const tMineral = W('mineral', 0, 19.2);
  const tSurprise = W('asıl', 0, 20.5);
  const tBesin = W('besin', 0, 25.5);
  const tAttack = W('böcekler', 0, 27.1);
  const tSignal = W('sinyali', 0, 29.3);
  const tShield = W('kalkanını', 0, 31.8);
  const tOrganism = W('orman', 1, 33.4);
  const tFinalLook = W('toprağa', 0, 39.2);

  SHOTS = [
    { shot: 1, start: 0, end: tMantar - 0.55 },
    { shot: 2, start: tMantar - 0.55, end: tBedava },
    { shot: 3, start: tBedava, end: tSurprise - 0.2 },
    { shot: 4, start: tSurprise - 0.2, end: tAttack - 0.6 },
    { shot: 5, start: tAttack - 0.6, end: tOrganism - 0.3 },
    { shot: 6, start: tOrganism - 0.3, end: DUR },
  ];

  // Bright, crisp backdrop color (remember linear pipeline inside post.js!)
  scene.background = new THREE.Color('#7da9b5');
  scene.fog = new THREE.Fog('#5e8a96', 26, 95);

  // Cool blue sky fill + strong warm golden key sunlight casting crisp shadows
  const hemi = new THREE.HemisphereLight('#b7dcf0', '#3d305c', 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffdf9e', 3.4);
  sun.position.set(-10, 16, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  scene.add(sun.target);

  // Shared procedural painted textures (brighter sunlit values for non-sRGB-encoded Post pass)
  const mossTex = makeGroundTex('#6bb06f', '#427b4b', '#96d287');
  const stoneTex = makeGroundTex('#34426b', '#1c2440', '#546699');
  const skyTex1 = makeSkyGradientTex('#9ed1d4', '#f7ecd0');
  const skyTexFinale = makeSkyGradientTex('#7ba4b8', '#ffdca8');

  const addBackdrop = (cx, tex, yOff = 4.5, zOff = -16, w = 44, h = 24) => {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, fog: false })
    );
    plane.position.set(cx, yOff, zOff);
    scene.add(plane);
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(12, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
      new THREE.MeshStandardMaterial({ color: '#5c8c72', roughness: 0.94 })
    );
    hill.position.set(cx, -2.5, zOff + 3);
    hill.scale.set(2.2, 0.46, 0.5);
    scene.add(hill);
  };

  // ---------------- SET 1: SUNLIT FOREST HOOK (x=0, y=0) ----------------
  addBackdrop(0, skyTex1);
  const floor1 = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.MeshStandardMaterial({ map: mossTex, roughness: 0.92 })
  );
  floor1.rotation.x = -Math.PI / 2;
  floor1.receiveShadow = true;
  scene.add(floor1);

  const hookTreeL = buildTree(THREE, { height: 3.7, canopyCol: '#6ec473', scale: 1.0 });
  hookTreeL.position.set(-1.65, 0, -1.8);
  const hookTreeR = buildTree(THREE, { height: 3.3, canopyCol: '#3f8c7a', scale: 0.96 });
  hookTreeR.position.set(1.75, 0, -2.1);
  scene.add(hookTreeL, hookTreeR);
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const bt = buildTree(THREE, {
      height: 3.0 + (Math.abs(i) % 2) * 0.8,
      canopyCol: i % 2 === 0 ? '#438470' : '#58a66a',
    });
    bt.position.set(i * 1.9, 0, -5.2 - Math.abs(i) * 0.5);
    scene.add(bt);
  }
  const hookMushMain = buildMushroom(THREE, { scale: 0.82, capColor: '#e85842' });
  hookMushMain.position.set(0.45, 0, 1.35);
  const hookMushL = buildMushroom(THREE, { scale: 0.50, capColor: '#ef8b52' });
  hookMushL.position.set(0.05, 0, 1.65);
  const hookMushR = buildMushroom(THREE, { scale: 0.54, capColor: '#ef8b52' });
  hookMushR.position.set(0.86, 0, 1.55);
  scene.add(hookMushMain, hookMushL, hookMushR);

  beam(scene, [-3.4, 6.2, -1.0], [0.2, 0.0, 1.4], { r0: 0.45, r1: 2.0, color: '#ffe6ae', strength: 0.25 });
  beam(scene, [-1.2, 6.5, -2.8], [1.8, 0.0, -0.5], { r0: 0.40, r1: 1.7, color: '#ffe6ae', strength: 0.18 });

  // ---------------- SET 2: UNDERGROUND BIOLUMINESCENT CAVERN (x=0, y=-24.5) ----------------
  const cavY = -24.5;
  const cavFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 20),
    new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.94 })
  );
  cavFloor.position.set(0, cavY, 0);
  cavFloor.rotation.x = -Math.PI / 2;
  cavFloor.receiveShadow = true;
  scene.add(cavFloor);

  const cavWall = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 14),
    new THREE.MeshStandardMaterial({ color: '#273154', roughness: 0.94 })
  );
  cavWall.position.set(0, cavY + 6.0, -5.8);
  cavWall.receiveShadow = true;
  scene.add(cavWall);

  const cavCeil = new THREE.Mesh(
    new THREE.BoxGeometry(26, 1.2, 12),
    new THREE.MeshStandardMaterial({ color: '#2d375c', roughness: 0.94 })
  );
  cavCeil.position.set(0, cavY + 7.2, -1.5);
  scene.add(cavCeil);

  const cavWarm = new THREE.PointLight('#ffc870', 34, 20, 1.3);
  cavWarm.position.set(-2.2, cavY + 4.4, 2.8);
  cavWarm.castShadow = true;
  scene.add(cavWarm);
  const cavCool = new THREE.PointLight('#4ef5e2', 22, 22, 1.4);
  cavCool.position.set(2.5, cavY + 3.2, 1.8);
  scene.add(cavCool);
  glow(scene, [-2.2, cavY + 4.4, 2.8], '#ffd285', 1.4, 0.30);

  // Sculpted descending root pillars across the frame + horizontal weaving mycelium web
  const rootGroups = [[-1.55, -1.2], [0.0, -1.9], [1.60, -1.1], [-0.8, -3.0], [0.85, -2.9]];
  for (const [rx, rz] of rootGroups) {
    scene.add(buildRootBranch(THREE, [[rx, cavY + 7.0, rz], [rx * 0.92, cavY + 4.2, rz + 0.15], [rx + 0.20, cavY + 1.8, rz], [rx - 0.10, cavY + 0.05, rz + 0.25]], 0.20, 0.045));
    scene.add(buildRootBranch(THREE, [[rx, cavY + 5.6, rz], [rx - 0.45, cavY + 3.4, rz + 0.3], [rx - 0.70, cavY + 1.2, rz + 0.5]], 0.11, 0.028));
  }

  const allStrands = [];
  for (let i = 0; i < 18; i++) {
    const rowY = cavY + 1.15 + (i % 6) * 0.65;
    const x0 = -1.75 + (i % 2) * 0.2;
    const x1 = 1.75 - ((i + 1) % 2) * 0.2;
    const sag = -0.35 - (i % 3) * 0.16;
    const zPos = -0.7 - (i % 3) * 0.9;
    const goldStrand = i % 2 === 0;
    allStrands.push(
      buildBioStrand(THREE, scene, [
        [x0, rowY, zPos],
        [x0 * 0.35, rowY + sag * 0.85, zPos + 0.2],
        [x1 * 0.35, rowY + sag * 0.95, zPos + 0.1],
        [x1, rowY + (i % 3 - 1) * 0.25, zPos - 0.15],
      ], {
        radius: 0.022 + (i % 3) * 0.006,
        rgb: goldStrand ? [1.55, 1.2, 0.32] : [0.22, 1.55, 1.48],
        packetRgb: goldStrand ? [0.38, 2.1, 1.95] : [2.2, 1.8, 0.5],
        speed: 0.40 + (i % 4) * 0.12,
        packetCount: i % 3 === 0 ? 2 : 1,
      })
    );
  }

  const cavMush = buildMushroom(THREE, { scale: 0.98, capColor: '#e85642' });
  cavMush.position.set(0.42, cavY, 0.95);
  scene.add(cavMush);

  // ---------------- SET 3: SYMBIOSIS 2-LANE EXCHANGE (x=36, y=-24.5) ----------------
  const symX = 36;
  const symFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 18),
    new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.94 })
  );
  symFloor.position.set(symX, cavY, 0);
  symFloor.rotation.x = -Math.PI / 2;
  symFloor.receiveShadow = true;
  scene.add(symFloor);

  const symWall = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 14),
    new THREE.MeshStandardMaterial({ color: '#273154', roughness: 0.94 })
  );
  symWall.position.set(symX, cavY + 6.0, -5.5);
  scene.add(symWall);

  const symWarm = new THREE.PointLight('#ffd480', 36, 20, 1.3);
  symWarm.position.set(symX - 1.4, cavY + 4.8, 3.0);
  symWarm.castShadow = true;
  scene.add(symWarm);

  // Tightly framed (+/- 1.05m) so both Tree Root and Giant Mushroom fit cleanly inside 9:16!
  scene.add(buildRootBranch(THREE, [[symX - 1.08, cavY + 7.2, -0.15], [symX - 1.08, cavY + 3.8, -0.1], [symX - 1.02, cavY, 0.1]], 0.30, 0.12, '#8e6b52'));
  const symMush = buildMushroom(THREE, { scale: 1.55, capColor: '#e65540', hdrGlow: [0.32, 1.75, 1.65] });
  symMush.position.set(symX + 1.05, cavY, 0.05);
  scene.add(symMush);

  // Conduits arc cleanly above owl's torso (y + 2.55 and y + 2.05 while owl stands front-center at y, scale 0.95)
  const sugarConduit = buildBioStrand(THREE, scene, [
    [symX - 0.95, cavY + 2.75, 0.1],
    [symX, cavY + 2.55, 0.25],
    [symX + 0.95, cavY + 2.30, 0.1],
  ], { radius: 0.036, rgb: [1.75, 1.3, 0.35], packetRgb: [2.3, 1.9, 0.4], speed: 0.55, packetCount: 3 });

  const mineralConduit = buildBioStrand(THREE, scene, [
    [symX + 0.95, cavY + 1.85, 0.1],
    [symX, cavY + 1.68, 0.25],
    [symX - 0.95, cavY + 1.98, 0.1],
  ], { radius: 0.036, rgb: [0.22, 1.68, 1.60], packetRgb: [0.38, 2.3, 2.1], speed: 0.55, packetCount: 3 });
  allStrands.push(sugarConduit, mineralConduit);

  // ---------------- SET 4: ANNE AĞAÇ & SHADED SAPLING RESCUE (x=42, y=0) ----------------
  const resX = 42;
  addBackdrop(resX, skyTex1);
  // Grass cliff terminates cleanly at z=+1.75 so the subterranean cutaway is 100% visible!
  const floor4 = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 16),
    new THREE.MeshStandardMaterial({ map: mossTex, roughness: 0.92 })
  );
  floor4.position.set(resX, 0, -6.25);
  floor4.rotation.x = -Math.PI / 2;
  floor4.receiveShadow = true;
  scene.add(floor4);

  const strata4 = new THREE.Mesh(
    new THREE.BoxGeometry(22, 9.5, 8),
    new THREE.MeshStandardMaterial({ color: '#1b223b', roughness: 0.94 })
  );
  strata4.position.set(resX, -4.77, -2.35);
  scene.add(strata4);

  const anneTree = buildTree(THREE, { height: 4.1, canopyCol: '#388a7a' });
  anneTree.position.set(resX - 1.15, 0, -0.35);
  scene.add(anneTree);

  const sapling = buildTree(THREE, { height: 1.55, canopyCol: '#959a7a', trunkCol: '#806452' });
  sapling.position.set(resX + 1.15, 0, -0.2);
  scene.add(sapling);

  beam(scene, [resX - 2.6, 6.2, 0.6], [resX - 0.9, 0.0, -0.3], { r0: 0.45, r1: 1.6, color: '#ffe6ae', strength: 0.25 });

  scene.add(buildRootBranch(THREE, [[resX - 1.15, 0, 0.9], [resX - 0.95, -0.95, 1.5], [resX - 0.75, -1.65, 1.6]], 0.13, 0.04));
  scene.add(buildRootBranch(THREE, [[resX + 1.15, 0, 0.9], [resX + 1.0, -0.80, 1.5], [resX + 0.8, -1.45, 1.6]], 0.09, 0.03));
  const nutrientStrand = buildBioStrand(THREE, scene, [
    [resX - 1.0, -0.95, 1.72],
    [resX, -1.45, 1.82],
    [resX + 1.0, -0.85, 1.72],
  ], { radius: 0.044, rgb: [1.85, 1.4, 0.35], packetRgb: [2.4, 2.0, 0.45], speed: 0.62, packetCount: 4 });
  allStrands.push(nutrientStrand);

  // ---------------- SET 5: BEETLE ATTACK & 3D HEX BIO-SHIELD (x=82, y=0) ----------------
  const shdX = 82;
  addBackdrop(shdX, skyTex1);
  const floor5 = floor4.clone();
  floor5.position.set(shdX, 0, -6.25);
  scene.add(floor5);

  const strata5 = strata4.clone();
  strata5.position.set(shdX, -4.77, -2.35);
  scene.add(strata5);

  const atkTree = buildTree(THREE, { height: 3.4, canopyCol: '#859c6a' });
  atkTree.position.set(shdX - 1.15, 0, -0.3);
  const defTree = buildTree(THREE, { height: 3.4, canopyCol: '#388a7a' });
  defTree.position.set(shdX + 1.15, 0, -0.3);
  scene.add(atkTree, defTree);

  const beetles = [];
  for (let i = 0; i < 5; i++) {
    const b = buildBeetle(THREE);
    scene.add(b);
    beetles.push(b);
  }
  const reboundBeetle = buildBeetle(THREE);
  scene.add(reboundBeetle);

  const alarmStrand = buildBioStrand(THREE, scene, [
    [shdX - 1.05, -0.85, 1.72],
    [shdX, -1.38, 1.82],
    [shdX + 1.05, -0.85, 1.72],
  ], { radius: 0.046, rgb: [2.0, 0.32, 0.28], packetRgb: [2.4, 0.65, 0.28], speed: 1.15, packetCount: 4 });
  allStrands.push(alarmStrand);

  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(shdX + 1.15, 2.15, -0.2);
  const shieldWire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.38, 1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.32, 1.9, 1.8), wireframe: true, transparent: true, opacity: 0.72 })
  );
  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.35, 2),
    new THREE.MeshBasicMaterial({ color: '#45f5e2', transparent: true, opacity: 0.16, depthWrite: false })
  );
  shieldGroup.add(shieldWire, shieldDome);
  shieldGroup.scale.setScalar(0.001);
  scene.add(shieldGroup);

  const impactFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.45, 1.45, 1.45) })
  );
  impactFlash.visible = false;
  scene.add(impactFlash);

  // ---------------- SET 6: EPIC PANORAMIC FOREST FINALE (x=122, y=0) ----------------
  const finX = 122;
  addBackdrop(finX, skyTexFinale);
  const floor6 = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 16),
    new THREE.MeshStandardMaterial({ map: mossTex, roughness: 0.92 })
  );
  floor6.position.set(finX, 0, -6.25);
  floor6.rotation.x = -Math.PI / 2;
  floor6.receiveShadow = true;
  scene.add(floor6);

  const strata6 = new THREE.Mesh(
    new THREE.BoxGeometry(26, 11.5, 8),
    new THREE.MeshStandardMaterial({ color: '#1b223b', roughness: 0.94 })
  );
  strata6.position.set(finX, -5.77, -2.35);
  scene.add(strata6);

  const finTrees = [];
  for (let i = -4; i <= 4; i++) {
    const h = 3.5 - Math.abs(i) * 0.25 + (i % 2 ? 0.32 : 0);
    const col = i % 3 === 0 ? '#368a7a' : i % 2 === 0 ? '#66ba74' : '#94d97a';
    const tr = buildTree(THREE, { height: h, canopyCol: col });
    tr.position.set(finX + i * 1.05, 0, -1.6 - Math.abs(i) * 0.32);
    scene.add(tr);
    finTrees.push(tr);

    scene.add(buildRootBranch(THREE, [
      [finX + i * 1.05, 0, 1.35],
      [finX + i * 0.96, -1.0, 1.72],
      [finX + i * 1.10, -1.85, 1.76],
    ], 0.11, 0.03));
  }
  const finMushL = buildMushroom(THREE, { scale: 0.72, capColor: '#e85642' });
  finMushL.position.set(finX - 0.72, 0, 0.25);
  const finMushR = buildMushroom(THREE, { scale: 0.80, capColor: '#e85642' });
  finMushR.position.set(finX + 0.72, 0, 0.30);
  scene.add(finMushL, finMushR);

  for (let row = 0; row < 3; row++) {
    allStrands.push(
      buildBioStrand(THREE, scene, [
        [finX - 4.0, -0.65 - row * 0.52, 1.74],
        [finX - 1.6, -1.05 - row * 0.50, 1.82],
        [finX + 1.6, -0.85 - row * 0.54, 1.82],
        [finX + 4.0, -0.68 - row * 0.52, 1.74],
      ], {
        radius: 0.034,
        rgb: row === 1 ? [0.22, 1.68, 1.58] : [1.65, 1.28, 0.34],
        packetRgb: row === 1 ? [2.1, 1.7, 0.4] : [0.38, 2.2, 2.0],
        speed: 0.48 + row * 0.12,
        packetCount: 4,
      })
    );
  }

  const fireflies = new Smoke(scene, { color: '#ffd166', maxPoints: 400, H: ctx.H, additive: true, near: 1.5 });
  for (let i = 0; i < 16; i++) {
    fireflies.wisps.push({
      n: 6,
      size: 0.14,
      alpha: 0.65,
      speed: 0.12 + (i % 4) * 0.03,
      seed: i * 1.7,
      on: t => t >= tOrganism - 1.0,
      path: (u, t) => [
        finX - 4.2 + i * 0.55 + Math.sin(t * 1.4 + i) * 0.4,
        0.3 + u * 4.2,
        -0.5 + Math.cos(t * 1.2 + i) * 1.4,
      ],
    });
  }

  // ---------------- QUDO OWL PRESENTER CARD ----------------
  const owlAssets = await QudoOwlCard.loadAssets();
  const owl = new QudoOwlCard(owlAssets, scene, { height: 1.35 });
  owl.draw({ expr: 'surprised', mouth: 0 });

  // ---------------- CONTINUOUS GLIDING 9:16 CAMERA PATH ----------------
  const camPath = new CamPath([
    // 1. Hook frame 0: centered on Qudo Owl + glowing mushroom cluster sitting cleanly above captions
    { t: 0, pos: [-0.08, 0.95, 4.9], look: [-0.04, 0.42, 1.25], fov: 46, creep: 0.25, drift: 0.08 },
    // 2. Glide out & up across tall sunlit oaks
    { t: tWalk, pos: [0.15, 1.55, 7.8], look: [0.0, 1.05, -0.8], fov: 49, move: 'glide', dur: 1.15, creep: 0.22, drift: 0.12 },
    // 3. Whip dive down into underground bioluminescent cavern (owl framed cleanly above y=0.78 captions)
    { t: tDive + 0.15, pos: [0.0, cavY + 2.35, 7.8], look: [0.0, cavY + 1.45, -0.5], fov: 50, move: 'whip', dur: 0.34, creep: 0.24, drift: 0.10 },
    // 4. Push smoothly onto hero cavern mushroom & hyphae + owl
    { t: tMantar - 0.15, pos: [-0.15, cavY + 1.75, 6.4], look: [0.0, cavY + 1.10, 0.3], fov: 48, move: 'glide', dur: 1.1, creep: 0.24, drift: 0.08 },
    // 5. Whip-pan spin to Symbiosis 2-lane exchange diorama
    { t: tBedava + 0.15, pos: [symX, cavY + 2.05, 7.8], look: [symX, cavY + 1.15, 0.0], fov: 50, move: 'whip', dur: 0.36, creep: 0.20, drift: 0.08 },
    // 6. Whip-pan spin to chiaroscuro Anne Ağaç & Shaded Fidan rescue (full 9:16 cutaway framing)
    { t: tSurprise + 0.1, pos: [resX, 1.55, 9.0], look: [resX, 0.35, 0.0], fov: 50, move: 'whip', dur: 0.36, creep: 0.18, drift: 0.08 },
    // 7. Whip-pan spin to Beetle attack & Geodesic Hex Shield (cutaway alarm strand visible below!)
    { t: tAttack - 0.25, pos: [shdX, 1.65, 9.0], look: [shdX, 0.45, 0.0], fov: 50, move: 'whip', dur: 0.36, creep: 0.18, drift: 0.08 },
    // 8. Whip-pan to panoramic 9-tree living organism + epic slow pullback
    { t: tOrganism, pos: [finX, 1.10, 7.8], look: [finX, 0.45, -0.5], fov: 49, move: 'whip', dur: 0.36, creep: 0.06, drift: 0.05 },
    { t: DUR - 0.4, pos: [finX, 1.55, 13.0], look: [finX, 0.35, -0.5], fov: 50, move: 'glide', dur: DUR - tOrganism - 0.4, creep: 0.04, drift: 0.04 },
  ], { fps: FPS });

  camPath.kick(tHayir, 1.25);
  camPath.kick(tAttack, 0.95);
  camPath.kick(tShield, 0.85);

  const exprBeats = [
    { t: 0, expr: 'surprised' },
    { t: tWalk, expr: 'curious' },
    { t: tInternet, expr: 'excited' },
    { t: tBedava, expr: 'curious' },
    { t: tHayir, expr: 'serious' },
    { t: tSeker, expr: 'excited' },
    { t: tSurprise, expr: 'surprised' },
    { t: tBesin, expr: 'warm' },
    { t: tAttack, expr: 'serious' },
    { t: tShield, expr: 'excited' },
    { t: tOrganism, expr: 'warm' },
    { t: tFinalLook, expr: 'wink' },
  ];
  const swapTimes = exprBeats.slice(1).map(b => b.t);

  state = {
    sun, owl, camPath, exprBeats, swapTimes, allStrands,
    sapling, beetles, reboundBeetle,
    shieldGroup, shieldWire, impactFlash, finTrees, fireflies,
    tDive, tInternet, tMantar, tHyphae, tBedava, tHayir, tSeker, tMineral,
    tSurprise, tBesin, tAttack, tSignal, tShield, tOrganism, tFinalLook,
    cavY, symX, resX, shdX, finX,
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
    sun, owl, camPath, exprBeats, swapTimes, allStrands,
    sapling, beetles, reboundBeetle, shieldGroup, shieldWire, impactFlash,
    finTrees, fireflies,
    tDive, tInternet, tMantar, tHyphae, tBedava, tHayir, tSeker, tMineral,
    tSurprise, tBesin, tAttack, tSignal, tShield, tOrganism, tFinalLook,
    cavY, symX, resX, shdX, finX,
  } = state;

  const camState = camPath.apply(ctx.cam, t);
  const mouth = flap(ctx.env, t, FPS);
  const blink = blinkAt(t, 7, swapTimes, FPS);
  const expr = getExpr(t, exprBeats);

  const centerX = camState.pos.x;
  sun.position.set(centerX - 10, 16, 12);
  sun.target.position.set(centerX, 0, -1);
  sun.target.updateMatrixWorld();

  for (const st of allStrands) {
    for (const pk of st.packets) {
      const rawU = (t * pk.speed + pk.offset) % 1;
      const u = rawU < 0 ? rawU + 1 : rawU;
      pk.mesh.position.copy(st.curve.getPointAt(u));
    }
  }

  const feedU = smoother((t - (tBesin - 1.2)) / 1.8);
  sapling.rotation.z = lerp(-0.24, 0.0, feedU);
  sapling.scale.setScalar(lerp(0.76, 1.26, feedU));
  sapling.userData.leafMat.color.set('#959a7a').lerp(new ctxTHREE.Color('#7be06b'), feedU);

  for (let i = 0; i < beetles.length; i++) {
    const b = beetles[i];
    const ang = t * 2.2 + i * 1.25;
    b.position.set(
      shdX - 1.15 + Math.cos(ang) * (0.75 + (i % 2) * 0.25),
      2.2 + Math.sin(t * 4.5 + i) * 0.30 + (i % 3) * 0.24,
      Math.sin(ang) * 0.55
    );
    b.rotation.y = -ang + Math.PI / 2;
    const flapWing = Math.sin(t * 42 + i) * 0.45;
    b.userData.wL.rotation.x = Math.PI * 0.4 + flapWing;
    b.userData.wR.rotation.x = -Math.PI * 0.4 - flapWing;
  }

  const shdU = clamp((t - (tShield - 0.3)) / 0.5);
  const shdPop = shdU === 0 || shdU === 1 ? shdU : 1 - Math.exp(-7 * shdU) * Math.cos(10 * shdU);
  shieldGroup.scale.setScalar(Math.max(0.001, shdPop));
  shieldWire.rotation.y = t * 0.45;
  shieldWire.rotation.z = Math.sin(t * 0.7) * 0.12;

  const bc = (t * 1.15) % 1;
  const hitX = shdX - 0.18;
  const rbx = bc < 0.45 ? lerp(shdX - 0.75, hitX, bc / 0.45) : lerp(hitX, shdX - 0.70, (bc - 0.45) / 0.55);
  const rby = 2.15 - Math.sin(bc * Math.PI) * 0.28;
  reboundBeetle.position.set(rbx, rby, 0.3);
  reboundBeetle.rotation.y = bc < 0.45 ? 0 : Math.PI;
  reboundBeetle.visible = shdPop > 0.25;
  impactFlash.position.set(hitX, 2.15, 0.3);
  impactFlash.visible = shdPop > 0.25 && Math.abs(bc - 0.45) < 0.08;

  for (let i = 0; i < finTrees.length; i++) {
    const s = 1 + Math.sin(t * 2.8 - Math.abs(i - 4) * 0.45) * 0.015;
    finTrees[i].scale.setScalar(s);
  }
  fireflies.update(t);

  // Qudo Owl positioned cleanly inside the active 9:16 safe framing!
  let lOff = [-22, 82], rOff = [28, 76], lPose = 'rest', rPose = 'rest', magScale = 0;
  let lookX = 0, lookY = -0.1;

  if (t < tDive) {
    owl.setPos(-0.42, 0, 1.48, 0.88);
    owl.setTint(1.0, 0.99, 0.96);
    if (t < 1.0) {
      rOff = [78, 6]; rPose = 'open'; magScale = 1.0; lookX = 0.2; lookY = 0.0;
    } else {
      lookX = -0.2; lookY = -0.28;
    }
  } else if (t < tBedava) {
    owl.setPos(-0.55, cavY, 1.65, 0.95);
    owl.setTint(0.95, 1.0, 1.02);
    if (t >= tInternet - 0.2 && t < tMantar) {
      rOff = [82, 4]; rPose = 'open'; magScale = 1.0; lookX = 0.35; lookY = -0.15;
    } else if (t >= tHyphae - 0.2) {
      rOff = [80, 12]; rPose = 'open'; magScale = 1.0; lookX = 0.25; lookY = -0.25;
    } else {
      lOff = [-66, 22]; lPose = 'open'; lookX = 0.15; lookY = -0.15;
    }
  } else if (t < tSurprise) {
    owl.setPos(symX, cavY, 0.45, 0.92);
    owl.setTint(0.96, 1.0, 1.02);
    if (t >= tHayir - 0.15 && t < tSeker) {
      lOff = [-68, 18]; lPose = 'stop'; lookX = 0; lookY = 0;
    } else if (t >= tMineral - 0.25) {
      rOff = [78, 14]; rPose = 'open'; magScale = 1.0; lookX = 0.4; lookY = -0.2;
    } else if (t >= tSeker - 0.15) {
      lOff = [-68, 20]; lPose = 'open'; lookX = -0.4; lookY = -0.2;
    }
  } else if (t < tAttack - 0.4) {
    owl.setPos(resX - 0.12, 0, 1.45, 0.90);
    owl.setTint(1.0, 0.99, 0.97);
    if (t >= tBesin - 0.3) {
      rOff = [78, 20]; rPose = 'point'; lookX = 0.4; lookY = -0.2;
    } else {
      lookX = -0.3; lookY = -0.2;
    }
  } else if (t < tOrganism - 0.2) {
    owl.setPos(shdX - 0.10, 0, 1.50, 0.90);
    owl.setTint(1.0, 0.98, 0.96);
    if (t >= tShield - 0.25) {
      lOff = [-68, 18]; lPose = 'stop'; lookX = 0.4; lookY = -0.2;
    } else {
      lookX = -0.4; lookY = -0.22;
    }
  } else {
    owl.setPos(finX, 0, 2.85, 1.02);
    owl.setTint(1.0, 0.99, 0.96);
    if (t >= tFinalLook - 0.2) {
      rOff = [78, 8]; rPose = 'open'; magScale = 1.0; lookX = 0; lookY = 0;
    } else {
      lOff = [-70, 22]; lPose = 'open'; lookX = 0; lookY = -0.2;
    }
  }

  owl.face(ctx.cam);
  owl.castFrom(sun.position, true);
  owl.draw({ mouth, blink, expr, look: lookX, lookY, lOff, rOff, lPose, rPose, magScale });

  const inCavern = t >= tDive && t < tSurprise;
  const distToOwl = ctx.cam.position.distanceTo(owl.mesh.position);
  return {
    focus: Math.max(2.0, distToOwl),
    coc: camState.moving > 0.15 ? 0 : (inCavern ? 3.0 : 2.2),
    range: 8.5,
    sat: inCavern ? 1.15 : 1.12,
    lift: inCavern ? [0.045, 0.045, 0.095] : [0.060, 0.052, 0.092],
    vignette: inCavern ? 0.24 : 0.14,
    contrast: 1.06,
    bloom: inCavern ? 0.75 : 0.52,
    bloomAt: 1.05,
    blur: camState.moving > 0.12 ? 12 : 1,
  };
}
