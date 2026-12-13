// qudo-owl-card.js — 2D Articulated Qudo Owl Card with real 3D cast shadow inside Three.js scenes.
import * as THREE from 'three';

const CW = 768;
const CH = 1024;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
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
    return { rigMeta, sprites: { closed, mid, open } };
  }

  constructor(assets, scene, { height = 1.65 } = {}) {
    this.assets = assets;
    this.rig = assets.rigMeta;
    this.sprites = assets.sprites;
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

    // Invisible world-layer silhouette shadow caster (real 3D shadows on floor/trees)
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

  _drawHand(ctx, wx, wy, angle, side, pose = 'open', magScale = 0) {
    const col = this.rig.colors;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(angle);
    if (side < 0) ctx.scale(-1, 1);

    ctx.fillStyle = col.featherBrown;
    ctx.strokeStyle = col.ink;
    ctx.lineWidth = 8.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Magnifying glass rendered strictly when actively raised (zero resting vest artifact!)
    if (magScale > 0.06) {
      ctx.save();
      ctx.translate(18, -6);
      ctx.rotate(lerp(1.4, 0.42, clamp(magScale)));
      ctx.scale(magScale, magScale);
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
      ctx.beginPath(); ctx.ellipse(4, 0, 25, 19, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(8, -8); ctx.lineTo(20, -7); ctx.moveTo(8, 6); ctx.lineTo(20, 7); ctx.stroke();
    } else if (pose === 'point') {
      ctx.beginPath(); ctx.ellipse(0, 0, 25, 21, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(14, -9); ctx.lineTo(50, -14); ctx.arc(50, -6, 8, -Math.PI / 2, Math.PI / 2); ctx.lineTo(14, 4);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (pose === 'stop') {
      ctx.beginPath(); ctx.roundRect(-23, -36, 46, 56, 20); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 5.5;
      ctx.beginPath(); ctx.moveTo(-7, -28); ctx.lineTo(-7, -7); ctx.moveTo(7, -28); ctx.lineTo(7, -7); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.ellipse(4, 0, 26, 21, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      for (const [fx, fy] of [[24, -14], [32, 0], [24, 14]]) {
        ctx.beginPath(); ctx.ellipse(fx, fy, 11.5, 7.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawArm(ctx, shoulder, target, len1, len2, dirHint, side, pose, magScale = 0) {
    const col = this.rig.colors;
    const [sh, el, wr] = solve2BoneArm(shoulder, target, len1, len2, dirHint);
    const midC = [el[0] * 0.98 + (sh[0] + wr[0]) * 0.01, el[1] * 0.98 + (sh[1] + wr[1]) * 0.01];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = col.ink; ctx.lineWidth = 54;
    ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.quadraticCurveTo(lerp(sh[0], midC[0], 0.55), lerp(sh[1], midC[1], 0.55), el[0], el[1]); ctx.stroke();
    ctx.strokeStyle = col.sleeveCream; ctx.lineWidth = 37;
    ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.quadraticCurveTo(lerp(sh[0], midC[0], 0.55), lerp(sh[1], midC[1], 0.55), el[0], el[1]); ctx.stroke();

    ctx.strokeStyle = col.ink; ctx.lineWidth = 42;
    ctx.beginPath(); ctx.moveTo(el[0], el[1]); ctx.lineTo(wr[0], wr[1]); ctx.stroke();
    ctx.strokeStyle = col.featherBrown; ctx.lineWidth = 27;
    ctx.beginPath(); ctx.moveTo(el[0], el[1]); ctx.lineTo(wr[0], wr[1]); ctx.stroke();

    const cuffAngle = Math.atan2(el[1] - sh[1], el[0] - sh[0]);
    ctx.save();
    ctx.translate(el[0], el[1]);
    ctx.rotate(cuffAngle);
    ctx.fillStyle = col.sleeveCream;
    ctx.strokeStyle = col.ink;
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.roundRect(-17, -22, 24, 44, 9); ctx.fill(); ctx.stroke();
    ctx.restore();

    const handAngle = Math.atan2(wr[1] - el[1], wr[0] - el[0]);
    this._drawHand(ctx, wr[0], wr[1], handAngle, side, pose, magScale);
    ctx.restore();
  }

  _drawEyesAndBrows(ctx, imgX0, imgY0, targetW, targetH, lookX, lookY, expr, blinkAmt) {
    const ink = this.rig.colors.ink;
    const eyeDefs = [
      { x: imgX0 + this.rig.leftEye[0] * targetW, y: imgY0 + this.rig.leftEye[1] * targetH, isRight: false },
      { x: imgX0 + this.rig.rightEye[0] * targetW, y: imgY0 + this.rig.rightEye[1] * targetH, isRight: true },
    ];
    const rLens = this.rig.eyeRadius * targetH;

    for (const eye of eyeDefs) {
      const isWinkEye = expr === 'wink' && eye.isRight;
      if (isWinkEye || blinkAmt > 0.72) {
        ctx.save();
        ctx.fillStyle = '#FAF8F2';
        ctx.beginPath(); ctx.arc(eye.x, eye.y, rLens * 0.74, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 8.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (isWinkEye) ctx.arc(eye.x, eye.y + 8, rLens * 0.44, Math.PI * 1.12, Math.PI * 1.88);
        else ctx.arc(eye.x, eye.y - 4, rLens * 0.44, Math.PI * 0.12, Math.PI * 0.88);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      const px = eye.x + lookX * 10.4;
      const py = eye.y + lookY * 9.0;
      const pScale = expr === 'surprised' ? 0.90 : expr === 'serious' ? 0.94 : 1.0;
      const pr = 22.4 * pScale;

      ctx.save();
      ctx.beginPath(); ctx.arc(eye.x, eye.y, rLens * 0.76, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#251F1B';
      ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(px - 7.2, py - 7.2, 6.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px + 6.8, py + 6.4, 3.2, 0, Math.PI * 2); ctx.fill();

      if (blinkAmt > 0.05) {
        ctx.fillStyle = '#F5EFE0';
        ctx.fillRect(eye.x - rLens, eye.y - rLens, rLens * 2, rLens * 1.6 * blinkAmt);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(eye.x - rLens, eye.y - rLens + rLens * 1.6 * blinkAmt);
        ctx.lineTo(eye.x + rLens, eye.y - rLens + rLens * 1.6 * blinkAmt);
        ctx.stroke();
      } else if (expr === 'warm' || expr === 'wink') {
        ctx.fillStyle = '#FAF8F2';
        ctx.beginPath(); ctx.arc(eye.x, eye.y + 36, rLens * 0.65, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = 5.2;
        ctx.beginPath(); ctx.arc(eye.x, eye.y + 36, rLens * 0.65, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      }
      ctx.restore();
    }

    const browY = imgY0 + 0.165 * targetH;
    const sides = [-1, 1];
    ctx.save();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 10.4;
    ctx.lineCap = 'round';
    sides.forEach((side, idx) => {
      let dy = 0, tilt = 0;
      if (expr === 'surprised') { dy = -12; tilt = -0.18 * side; }
      else if (expr === 'curious') { dy = side > 0 ? -8 : 2; tilt = side > 0 ? -0.12 : 0.05; }
      else if (expr === 'serious') { dy = 6; tilt = 0.24 * side; }
      else if (expr === 'excited' || expr === 'warm' || expr === 'wink') { dy = -6; tilt = -0.10 * side; }
      ctx.save();
      ctx.translate(eyeDefs[idx].x, browY + dy);
      ctx.rotate(tilt);
      ctx.beginPath(); ctx.moveTo(-26, 0); ctx.quadraticCurveTo(0, -8, 26, 0); ctx.stroke();
      ctx.restore();
    });
    ctx.restore();
  }

  /**
   * @param {object} p
   *   mouth (0..1), blink (0..1), expr, look (-1..1), lookY (-1..1),
   *   lOff [dx,dy], rOff [dx,dy], lPose, rPose, magScale (0..1), tilt (deg), tint [r,g,b]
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

    const m = clamp(p.mouth || 0, 0, 1);
    const torso = m >= 0.45 ? this.sprites.open : m >= 0.16 ? this.sprites.mid : this.sprites.closed;

    const targetH = 740;
    const targetW = (torso.width / torso.height) * targetH;
    const cx = CW / 2;
    const bottomY = CH - 24;

    g.save();
    g.translate(cx, bottomY);
    g.rotate(((p.tilt || 0) * Math.PI) / 180);

    const imgX0 = -targetW / 2;
    const imgY0 = -targetH;
    const shL = [imgX0 + this.rig.leftShoulder[0] * targetW, imgY0 + this.rig.leftShoulder[1] * targetH];
    const shR = [imgX0 + this.rig.rightShoulder[0] * targetW, imgY0 + this.rig.rightShoulder[1] * targetH];

    // Normalized rig space (scale ~ 2.02x vs v4's 365px height)
    const sArm = 2.02;
    const lOff = p.lOff || [-22, 82];
    const rOff = p.rOff || [28, 76];
    const targetL = [shL[0] + lOff[0] * sArm, shL[1] + lOff[1] * sArm];
    const targetR = [shR[0] + rOff[0] * sArm, shR[1] + rOff[1] * sArm];

    this._drawArm(g, shL, targetL, 48 * sArm, 45 * sArm, [-0.8, 0.8], -1, p.lPose || 'rest', 0);
    this._drawArm(g, shR, targetR, 48 * sArm, 45 * sArm, [0.8, 0.8], 1, p.rPose || 'rest', p.magScale || 0);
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
      clamp(p.blink || 0, 0, 1)
    );
    g.restore();

    this.tex.needsUpdate = true;
  }
}
