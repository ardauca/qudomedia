// qudo-owl-card.js — 2D Articulated Full-Body Qudo Owl Card with turnaround angles, poses & 3D cast shadows.
import * as THREE from 'three';

const CW = 768;
const CH = 1024;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const TURN_KEYS = ['front', '3q_right', 'side_right', 'back', '3q_left', 'side_left'];
const POSE_KEYS = ['researching', 'note_taking', 'thinking', 'explaining', 'reading', 'idea'];

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

function tryLoadImg(src) {
  return loadImg(src).catch(() => null);
}

function solve2BoneArm(origin, target, len1, len2, dirHint) {
  let dx = target[0] - origin[0];
  let dy = target[1] - origin[1];
  let d = Math.hypot(dx, dy);
  if (d < 1e-4) {
    dx = dirHint[0];
    dy = dirHint[1];
    d = Math.hypot(dx, dy) || 1;
  }
  const minD = Math.abs(len1 - len2) + 6;
  const maxD = (len1 + len2) * 0.985;
  const clamped = Math.max(minD, Math.min(maxD, d));
  const ux = dx / d;
  const uy = dy / d;
  const q = (len1 * len1 - len2 * len2 + clamped * clamped) / (2 * clamped);
  const h = Math.sqrt(Math.max(0, len1 * len1 - q * q));
  const c1 = [origin[0] + q * ux - h * uy, origin[1] + q * uy + h * ux];
  const c2 = [origin[0] + q * ux + h * uy, origin[1] + q * uy - h * ux];
  const s1 = (c1[0] - origin[0]) * dirHint[0] + (c1[1] - origin[1]) * dirHint[1];
  const s2 = (c2[0] - origin[0]) * dirHint[0] + (c2[1] - origin[1]) * dirHint[1];
  const elbow = s1 >= s2 ? c1 : c2;
  return [origin, elbow, [origin[0] + ux * clamped, origin[1] + uy * clamped]];
}

export class QudoOwlCard {
  static async loadAssets() {
    const rigMeta = await (await fetch('/mascots/main/rig/rig.json')).json();
    const [closed, mid, open] = await Promise.all([
      loadImg('/mascots/main/rig/torso_eyes_blank_closed.png'),
      loadImg('/mascots/main/rig/torso_eyes_blank_mid.png'),
      loadImg('/mascots/main/rig/torso_eyes_blank_open.png'),
    ]);

    const turnEntries = await Promise.all(
      TURN_KEYS.map(async k => [k, await tryLoadImg(`/mascots/main/cutout/turn_${k}.png`)])
    );
    const poseEntries = await Promise.all(
      POSE_KEYS.map(async k => [k, await tryLoadImg(`/mascots/main/cutout/pose_${k}.png`)])
    );

    return {
      rigMeta,
      sprites: { closed, mid, open },
      turns: Object.fromEntries(turnEntries),
      poses: Object.fromEntries(poseEntries),
    };
  }

  constructor(assets, scene, { height = 1.65 } = {}) {
    this.assets = assets;
    this.rig = assets.rigMeta;
    this.sprites = assets.sprites;
    this.turns = assets.turns || {};
    this.poses = assets.poses || {};
    this.height = height;

    this.c = document.createElement('canvas');
    this.c.width = CW;
    this.c.height = CH;
    this.g = this.c.getContext('2d');

    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;

    const worldH = height * (CH / 880);
    const worldW = worldH * (CW / CH);
    this.worldW = worldW;
    this.worldH = worldH;

    const geo = new THREE.PlaneGeometry(worldW, worldH);
    geo.translate(0, worldH / 2, 0);

    this.mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      depthWrite: true,
      alphaTest: 0.03,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.layers.set(1);

    // Soft contact shadow disc on layer 1 (pushed away from key light in castFrom)
    const sc = document.createElement('canvas');
    sc.width = sc.height = 128;
    const sx = sc.getContext('2d');
    const gr = sx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(18, 12, 32, 1)');
    gr.addColorStop(0.58, 'rgba(18, 12, 32, 0.72)');
    gr.addColorStop(1, 'rgba(18, 12, 32, 0)');
    sx.fillStyle = gr;
    sx.fillRect(0, 0, 128, 128);
    const sg = new THREE.PlaneGeometry(worldW * 0.65, worldW * 0.65);
    sg.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(
      sg,
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(sc),
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    this.shadow.layers.set(1);
    this.shadow.renderOrder = -1;

    // Invisible world-layer silhouette shadow caster (real 3D shadows on floor/props)
    this.caster = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        map: this.tex,
        alphaTest: 0.45,
        colorWrite: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.caster.castShadow = true;
    this.caster.userData.shadowOnly = true;
    (scene.userData.shadowOnly ||= []).push(this.caster);

    scene.add(this.mesh);
    scene.add(this.shadow);
    scene.add(this.caster);
    this._lastKey = '';
  }

  setPos(x, y, z, scale = 1, pitch = 0) {
    this.mesh.position.set(x, y, z);
    this.mesh.scale.setScalar(scale);
    this.mesh.rotation.order = 'YXZ';
    this.mesh.rotation.x = pitch;
    this.shadow.position.set(x, y + 0.015, z);
    this.shadow.scale.set(scale, 1, scale * 0.65);
    this.caster.position.copy(this.mesh.position);
    this.caster.scale.copy(this.mesh.scale);
    this.caster.rotation.copy(this.mesh.rotation);
  }

  face(cam) {
    const m = this.mesh.position;
    this.mesh.rotation.y = Math.atan2(cam.position.x - m.x, cam.position.z - m.z);
    this.shadow.rotation.y = this.mesh.rotation.y;
  }

  castFrom(light, isDir = false) {
    const m = this.mesh.position;
    const dx = isDir ? -light.x : light.x - m.x;
    const dz = isDir ? -light.z : light.z - m.z;
    this.caster.rotation.set(0, Math.atan2(dx, dz), 0);
    const n = Math.hypot(dx, dz) || 1;
    const sc = this.mesh.scale.x;
    this.shadow.position.set(m.x - (dx / n) * 0.14 * sc, m.y + 0.015, m.z - (dz / n) * 0.14 * sc);
    this.shadow.rotation.y = Math.atan2(dx, dz);
    this.shadow.scale.set(sc * 0.86, 1, sc * 1.05);
  }

  setTint(r, g, b) {
    this.mat.color.setRGB(r, g, b);
  }

  hide() {
    this.mesh.visible = this.shadow.visible = this.caster.visible = false;
  }

  show() {
    this.mesh.visible = this.shadow.visible = this.caster.visible = true;
  }

  _drawLegs(ctx, centerX, hipY, footY, step = 0, s = 1) {
    const ink = this.rig.colors.ink;
    const legH = Math.max(80, footY - hipY);
    const stepL = clamp(step, -1, 1) * 14 * s;
    const stepR = -stepL;

    const legs = [
      { cx: centerX - 50 * s, dy: Math.max(0, -stepL), dx: stepL * 0.45, shade: false },
      { cx: centerX + 50 * s, dy: Math.max(0, -stepR), dx: stepR * 0.45, shade: true },
    ];

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Hip waistband bridge under vest hem (prevents any seam gap)
    ctx.fillStyle = '#42281B';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 8.5 * s;
    ctx.beginPath();
    ctx.roundRect(centerX - 96 * s, hipY - 26 * s, 192 * s, 60 * s, 14 * s);
    ctx.fill();
    ctx.stroke();

    for (const lg of legs) {
      const lx = lg.cx + lg.dx;
      const topY = hipY - 4 * s;
      const ankleY = footY - 26 * s - lg.dy;
      const tw = 74 * s;

      // Cel-shaded trousers leg
      ctx.fillStyle = lg.shade ? '#372116' : '#42281B';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 8.5 * s;
      ctx.beginPath();
      ctx.roundRect(lx - tw / 2, topY, tw, ankleY - topY + 12 * s, 18 * s);
      ctx.fill();
      ctx.stroke();

      // Subtle inner shadow fold on leg
      ctx.fillStyle = '#2B1910';
      ctx.beginPath();
      ctx.roundRect(lx + tw * 0.14, topY + 26 * s, tw * 0.24, Math.max(24 * s, legH * 0.56), 8 * s);
      ctx.fill();

      // Rounded boot grounded cleanly at footY
      const bw = 90 * s;
      const bh = 40 * s;
      const bx = lx + (lg.cx < centerX ? -6 * s : 6 * s);
      const by = footY - bh - lg.dy;
      ctx.fillStyle = '#352317';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 8.5 * s;
      ctx.beginPath();
      ctx.roundRect(bx - bw / 2, by, bw, bh, [18 * s, 18 * s, 14 * s, 14 * s]);
      ctx.fill();
      ctx.stroke();

      // Crisp sole rim
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5 * s;
      ctx.beginPath();
      ctx.moveTo(bx - bw * 0.42, by + bh - 8 * s);
      ctx.lineTo(bx + bw * 0.42, by + bh - 8 * s);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawHand(ctx, wx, wy, angle, side, pose = 'open', magScale = 0, s = 1) {
    const col = this.rig.colors;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(angle);
    if (side < 0) ctx.scale(-1, 1);

    ctx.fillStyle = col.featherBrown;
    ctx.strokeStyle = col.ink;
    ctx.lineWidth = 8.2 * s;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Magnifying glass rendered strictly when actively raised (zero resting vest artifact!)
    if (magScale > 0.06) {
      ctx.save();
      ctx.translate(18 * s, -6 * s);
      ctx.rotate(lerp(1.4, 0.42, clamp(magScale)));
      ctx.scale(magScale * s, magScale * s);
      ctx.fillStyle = col.ink;
      ctx.beginPath(); ctx.roundRect(-7, -28, 14, 44, 6); ctx.fill();
      ctx.fillStyle = col.lens;
      ctx.strokeStyle = col.brass;
      ctx.lineWidth = 12;
      ctx.beginPath(); ctx.arc(0, -76, 44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = col.ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.arc(0, -76, 50, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 6.8;
      ctx.beginPath(); ctx.arc(0, -76, 28, -2.3, -1.4); ctx.stroke();
      ctx.restore();
    }

    if (pose === 'rest') {
      ctx.beginPath(); ctx.ellipse(4 * s, 0, 25 * s, 19 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 5 * s;
      ctx.beginPath(); ctx.moveTo(8 * s, -8 * s); ctx.lineTo(20 * s, -7 * s); ctx.moveTo(8 * s, 6 * s); ctx.lineTo(20 * s, 7 * s); ctx.stroke();
    } else if (pose === 'point') {
      ctx.beginPath(); ctx.ellipse(0, 0, 25 * s, 21 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(14 * s, -9 * s); ctx.lineTo(50 * s, -14 * s); ctx.arc(50 * s, -6 * s, 8 * s, -Math.PI / 2, Math.PI / 2); ctx.lineTo(14 * s, 4 * s);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (pose === 'stop') {
      ctx.beginPath(); ctx.roundRect(-23 * s, -36 * s, 46 * s, 56 * s, 20 * s); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 5.5 * s;
      ctx.beginPath(); ctx.moveTo(-7 * s, -28 * s); ctx.lineTo(-7 * s, -7 * s); ctx.moveTo(7 * s, -28 * s); ctx.lineTo(7 * s, -7 * s); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.ellipse(4 * s, 0, 26 * s, 21 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      for (const [fx, fy] of [[24, -14], [32, 0], [24, 14]]) {
        ctx.beginPath(); ctx.ellipse(fx * s, fy * s, 11.5 * s, 7.6 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawArm(ctx, shoulder, target, len1, len2, dirHint, side, pose, magScale = 0, s = 1) {
    const col = this.rig.colors;
    const [sh, el, wr] = solve2BoneArm(shoulder, target, len1, len2, dirHint);
    const midC = [el[0] * 0.98 + (sh[0] + wr[0]) * 0.01, el[1] * 0.98 + (sh[1] + wr[1]) * 0.01];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = col.ink; ctx.lineWidth = 54 * s;
    ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.quadraticCurveTo(lerp(sh[0], midC[0], 0.55), lerp(sh[1], midC[1], 0.55), el[0], el[1]); ctx.stroke();
    ctx.strokeStyle = col.sleeveCream; ctx.lineWidth = 37 * s;
    ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.quadraticCurveTo(lerp(sh[0], midC[0], 0.55), lerp(sh[1], midC[1], 0.55), el[0], el[1]); ctx.stroke();

    ctx.strokeStyle = col.ink; ctx.lineWidth = 42 * s;
    ctx.beginPath(); ctx.moveTo(el[0], el[1]); ctx.lineTo(wr[0], wr[1]); ctx.stroke();
    ctx.strokeStyle = col.featherBrown; ctx.lineWidth = 27 * s;
    ctx.beginPath(); ctx.moveTo(el[0], el[1]); ctx.lineTo(wr[0], wr[1]); ctx.stroke();

    const cuffAngle = Math.atan2(el[1] - sh[1], el[0] - sh[0]);
    ctx.save();
    ctx.translate(el[0], el[1]);
    ctx.rotate(cuffAngle);
    ctx.fillStyle = col.sleeveCream;
    ctx.strokeStyle = col.ink;
    ctx.lineWidth = 7 * s;
    ctx.beginPath(); ctx.roundRect(-17 * s, -22 * s, 24 * s, 44 * s, 9 * s); ctx.fill(); ctx.stroke();
    ctx.restore();

    const handAngle = Math.atan2(wr[1] - el[1], wr[0] - el[0]);
    this._drawHand(ctx, wr[0], wr[1], handAngle, side, pose, magScale, s);
    ctx.restore();
  }

  _drawEyesAndBrows(ctx, imgX0, imgY0, targetW, targetH, lookX, lookY, expr, blinkAmt, s = 1) {
    const ink = this.rig.colors.ink;
    const eyeDefs = [
      { x: imgX0 + this.rig.leftEye[0] * targetW, y: imgY0 + this.rig.leftEye[1] * targetH, isRight: false },
      { x: imgX0 + this.rig.rightEye[0] * targetW, y: imgY0 + this.rig.rightEye[1] * targetH, isRight: true },
    ];
    const rLens = this.rig.eyeRadius * targetH;

    for (const eye of eyeDefs) {
      const isWinkEye = expr === 'wink' && eye.isRight;
      const isHappyEyes = expr === 'happy';
      if (isWinkEye || isHappyEyes || blinkAmt > 0.72) {
        ctx.save();
        ctx.fillStyle = '#FAF8F2';
        ctx.beginPath(); ctx.arc(eye.x, eye.y, rLens * 0.74, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 8.4 * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (isWinkEye || isHappyEyes) ctx.arc(eye.x, eye.y + 8 * s, rLens * 0.44, Math.PI * 1.12, Math.PI * 1.88);
        else ctx.arc(eye.x, eye.y - 4 * s, rLens * 0.44, Math.PI * 0.12, Math.PI * 0.88);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const px = eye.x + lookX * 10.4 * s;
      const py = eye.y + lookY * 9.0 * s;
      const pScale = expr === 'surprised' ? 0.88 : (expr === 'serious' || expr === 'determined') ? 0.94 : 1.0;
      const pr = 22.4 * s * pScale;

      ctx.save();
      ctx.beginPath(); ctx.arc(eye.x, eye.y, rLens * 0.76, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#251F1B';
      ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(px - 7.2 * s, py - 7.2 * s, 6.4 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px + 6.8 * s, py + 6.4 * s, 3.2 * s, 0, Math.PI * 2); ctx.fill();

      if (blinkAmt > 0.05) {
        ctx.fillStyle = '#F5EFE0';
        ctx.fillRect(eye.x - rLens, eye.y - rLens, rLens * 2, rLens * 1.6 * blinkAmt);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 6 * s;
        ctx.beginPath();
        ctx.moveTo(eye.x - rLens, eye.y - rLens + rLens * 1.6 * blinkAmt);
        ctx.lineTo(eye.x + rLens, eye.y - rLens + rLens * 1.6 * blinkAmt);
        ctx.stroke();
      } else if (expr === 'warm' || expr === 'wink') {
        ctx.fillStyle = '#FAF8F2';
        ctx.beginPath(); ctx.arc(eye.x, eye.y + 36 * s, rLens * 0.65, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = 5.2 * s;
        ctx.beginPath(); ctx.arc(eye.x, eye.y + 36 * s, rLens * 0.65, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      }
      ctx.restore();
    }

    const browY = imgY0 + 0.165 * targetH;
    const sides = [-1, 1];
    ctx.save();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 10.4 * s;
    ctx.lineCap = 'round';
    sides.forEach((side, idx) => {
      let dy = 0, tilt = 0;
      if (expr === 'surprised') { dy = -12 * s; tilt = -0.18 * side; }
      else if (expr === 'curious' || expr === 'thinking') { dy = (side > 0 ? -8 : 2) * s; tilt = side > 0 ? -0.12 : 0.05; }
      else if (expr === 'confused') { dy = (side > 0 ? -10 : 5) * s; tilt = side > 0 ? -0.18 : 0.15; }
      else if (expr === 'serious' || expr === 'determined') { dy = 6 * s; tilt = 0.24 * side; }
      else if (expr === 'excited' || expr === 'warm' || expr === 'wink' || expr === 'happy') { dy = -6 * s; tilt = -0.10 * side; }
      ctx.save();
      ctx.translate(eyeDefs[idx].x, browY + dy);
      ctx.rotate(tilt);
      ctx.beginPath(); ctx.moveTo(-26 * s, 0); ctx.quadraticCurveTo(0, -8 * s, 26 * s, 0); ctx.stroke();
      ctx.restore();
    });
    ctx.restore();
  }

  _drawBadge(ctx, badge, bx, by, s = 1) {
    if (!badge) return;
    const ink = this.rig.colors.ink;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(s, s);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (badge === 'exclaim') {
      for (const [ox, rot] of [[-12, -0.12], [14, 0.14]]) {
        ctx.save();
        ctx.translate(ox, 0);
        ctx.rotate(rot);
        ctx.fillStyle = '#F9BC00';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-8, -42); ctx.lineTo(8, -42); ctx.lineTo(4, -8); ctx.lineTo(-4, -8); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 8, 6.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    } else if (badge === 'sparkle') {
      ctx.fillStyle = '#FFE066';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 30 : 10;
        if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
        else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (badge === 'question') {
      ctx.fillStyle = '#FEE8B6';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.font = '900 62px "PoppinsExtraBold", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeText('?', 0, 0);
      ctx.fillText('?', 0, 0);
    } else if (badge === 'bulb') {
      ctx.fillStyle = '#FFD43B';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, -14, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#B8A89A';
      ctx.beginPath(); ctx.roundRect(-10, 6, 20, 14, 4); ctx.fill(); ctx.stroke();
    } else if (badge === 'swirl') {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      for (let t = 0; t <= Math.PI * 4.2; t += 0.25) {
        const r = t * 2.1;
        const px = Math.cos(t) * r;
        const py = Math.sin(t) * r;
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * @param {object} p
   *   mouth (0..1), blink (0..1), expr, look (-1..1), lookY (-1..1),
   *   lOff [dx,dy], rOff [dx,dy], lPose, rPose, magScale (0..1), tilt (deg), tint [r,g,b],
   *   fullBody (default true), step (-1..1), angle ('front'|'3q_right'|'side_right'|'back'|'3q_left'|'side_left'),
   *   pose ('researching'|'note_taking'|'thinking'|'explaining'|'reading'|'idea'),
   *   badge ('exclaim'|'sparkle'|'question'|'bulb'|'swirl')
   */
  draw(p = {}) {
    if (p.tint) this.setTint(p.tint[0], p.tint[1], p.tint[2]);
    const key = JSON.stringify({ ...p, tint: undefined }, (k, v) =>
      typeof v === 'number' ? Math.round(v * 40) / 40 : v
    );
    if (key === this._lastKey) return;
    this._lastKey = key;

    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, CW, CH);

    const cx = CW / 2;
    const bottomY = CH - 24;
    const tiltRad = ((p.tilt || 0) * Math.PI) / 180;

    // 1) Action pose cutout override
    if (p.pose && this.poses[p.pose]) {
      const img = this.poses[p.pose];
      const th = p.pose === 'researching' ? 760 : 840;
      const tw = (img.width / img.height) * th;
      g.save();
      g.translate(cx, bottomY);
      g.rotate(tiltRad);
      g.drawImage(img, -tw / 2, -th, tw, th);
      if (p.badge) this._drawBadge(g, p.badge, tw * 0.42, -th * 0.88, 1.0);
      g.restore();
      this.tex.needsUpdate = true;
      return;
    }

    // 2) Turnaround angle cutout override (for non-front angles)
    const angle = p.angle || 'front';
    if (angle !== 'front' && this.turns[angle]) {
      const img = this.turns[angle];
      const th = 840;
      const tw = (img.width / img.height) * th;
      g.save();
      g.translate(cx, bottomY);
      g.rotate(tiltRad);
      g.drawImage(img, -tw / 2, -th, tw, th);
      if (p.badge) this._drawBadge(g, p.badge, tw * 0.56, -th * 0.88, 1.0);
      g.restore();
      this.tex.needsUpdate = true;
      return;
    }

    // 3) Articulated front rig (full-body with trousers/boots by default, or bust if fullBody: false)
    const fullBody = p.fullBody !== false;
    const m = clamp(p.mouth || 0, 0, 1);
    const torso = m >= 0.45 ? this.sprites.open : m >= 0.16 ? this.sprites.mid : this.sprites.closed;

    const targetH = fullBody ? 680 : 740;
    const s = targetH / 740;
    const targetW = (torso.width / torso.height) * targetH;
    const legSpan = fullBody ? 175 : 0;

    g.save();
    g.translate(cx, bottomY);
    g.rotate(tiltRad);

    // Torso sprite has transparent right-side margin; true body centerline sits at 0.39 * targetW and vest hem at 0.85 * targetH
    const bodyMidRatio = 0.39;
    const vestHemRatio = 0.85;
    const imgX0 = fullBody ? -bodyMidRatio * targetW : -targetW / 2;
    const imgY0 = fullBody ? -legSpan - vestHemRatio * targetH : -targetH;

    if (fullBody) {
      this._drawLegs(g, 0, -legSpan, 0, p.step || 0, s);
    }

    const shL = [imgX0 + this.rig.leftShoulder[0] * targetW, imgY0 + this.rig.leftShoulder[1] * targetH];
    const shR = [imgX0 + this.rig.rightShoulder[0] * targetW, imgY0 + this.rig.rightShoulder[1] * targetH];

    const sArm = 2.02 * s;
    const lOff = p.lOff || [-22, 82];
    const rOff = p.rOff || [28, 76];
    const targetL = [shL[0] + lOff[0] * sArm, shL[1] + lOff[1] * sArm];
    const targetR = [shR[0] + rOff[0] * sArm, shR[1] + rOff[1] * sArm];

    this._drawArm(g, shL, targetL, 48 * sArm, 45 * sArm, [-0.8, 0.8], -1, p.lPose || 'rest', 0, s);
    this._drawArm(g, shR, targetR, 48 * sArm, 45 * sArm, [0.8, 0.8], 1, p.rPose || 'rest', p.magScale || 0, s);
    g.drawImage(torso, imgX0, imgY0, targetW, targetH);
    this._drawEyesAndBrows(
      g,
      imgX0,
      imgY0,
      targetW,
      targetH,
      clamp(p.look || 0, -1, 1),
      clamp(p.lookY || 0, -1, 1),
      p.expr || 'curious',
      clamp(p.blink || 0, 0, 1),
      s
    );
    if (p.badge) {
      this._drawBadge(g, p.badge, targetW * 0.36, imgY0 + targetH * 0.08, s);
    }
    g.restore();

    this.tex.needsUpdate = true;
  }
}
