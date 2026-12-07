import * as THREE from 'three';

const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const matCache = new Map();
function mat(color, rough = 0.75, extra = {}) {
  const key = color + rough + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra }));
  return matCache.get(key);
}

// Smooth tapered limb segment hanging down (-y) from its joint. profile: [[radius, y], ...] with y <= 0
function lathe(profile, m, { sx = 1, sz = 1, seg = 16 } = {}) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y));
  const g = new THREE.LatheGeometry(pts, seg);
  g.scale(sx, 1, sz);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = true;
  return mesh;
}

// profile helper: smooth tube from r0 at y=0 to r1 at y=-len with rounded caps
function limb(r0, r1, len, bulge = 0, bulgeAt = 0.35) {
  const p = [[0, 0.02 + r0 * 0.4], [r0 * 0.7, r0 * 0.25], [r0, 0]];
  const n = 6;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const b = bulge * Math.exp(-((t - bulgeAt) ** 2) / 0.03);
    p.push([lerp(r0, r1, t) + b, -len * t]);
  }
  p.push([r1, -len], [r1 * 0.7, -len - r1 * 0.3], [0, -len - r1 * 0.55]);
  return p;
}

export const SKIN = ['#8d5a3b', '#c58c64', '#e0ac85', '#6b4430', '#b37a55', '#f0c4a0', '#9c6644'];

// Jointed human figure. Faces +z. Arm segments hang along -y from shoulder groups.
export class Figure {
  constructor({ jersey, pants, trim, sleeve = null, sock = null, skin = '#c58c64', cap, helmet = false, scale = 1, number = null, gloves = null, shoe = '#141414' }) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.body.scale.setScalar(scale);
    const J = (this.j = {});
    const mJ = mat(jersey, 0.82), mP = mat(pants, 0.85), mT = mat(trim, 0.6), mS = mat(skin, 0.55);
    const mSl = mat(sleeve || trim, 0.7), mSock = mat(sock || trim, 0.75), mC = mat(cap, helmet ? 0.28 : 0.7, helmet ? { metalness: 0.15 } : {});
    const mShoe = mat(shoe, 0.45), mHair = mat('#1e1812', 0.9);
    const mHand = gloves ? mat(gloves, 0.6) : mS;

    J.hips = new THREE.Group(); J.hips.position.y = 0.97; this.body.add(J.hips);
    // pelvis / seat of the pants
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), mP); pelvis.scale.set(1.05, 0.72, 0.82); pelvis.position.y = -0.02; pelvis.castShadow = true; J.hips.add(pelvis);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.158, 0.045, 24), mat('#1b1b1d', 0.5)); belt.scale.z = 0.8; belt.position.y = 0.07; J.hips.add(belt);

    J.torso = new THREE.Group(); J.torso.position.y = 0.06; J.hips.add(J.torso);
    const chest = lathe([[0, -0.02], [0.135, 0], [0.142, 0.08], [0.158, 0.2], [0.178, 0.33], [0.185, 0.42], [0.165, 0.49], [0.11, 0.535], [0.06, 0.55], [0, 0.56]].map(([r, y]) => [r, y]), mJ, { sx: 1.15, sz: 0.74, seg: 24 });
    J.torso.add(chest);
    // button placket + collar trim (front)
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.42, 0.006), mT); placket.position.set(0, 0.25, 0.128); placket.rotation.x = -0.05; J.torso.add(placket);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.008, 6, 20, Math.PI), mT); collar.position.set(0, 0.53, 0.035); collar.rotation.set(-1.2, 0, Math.PI); J.torso.add(collar);
    if (number !== null) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 256;
      const g = c.getContext('2d');
      g.font = '900 170px "Arial Black", "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 14; g.strokeStyle = '#ffffff'; g.strokeText(String(number), 128, 138);
      g.fillStyle = trim; g.fillText(String(number), 128, 138);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const back = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
      back.position.set(0, 0.3, -0.132); back.rotation.y = Math.PI; J.torso.add(back);
      this.numberMesh = back;
    }
    J.neck = new THREE.Group(); J.neck.position.y = 0.53; J.torso.add(J.neck);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.1, 14), mS); neck.position.y = 0.04; J.neck.add(neck);
    J.headG = new THREE.Group(); J.headG.position.y = 0.09; J.neck.add(J.headG);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 18), mS); head.scale.set(0.9, 1.12, 1.0); head.position.y = 0.09; head.castShadow = true; J.headG.add(head);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 12), mS); jaw.scale.set(0.95, 0.75, 1.0); jaw.position.set(0, 0.025, 0.022); J.headG.add(jaw);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.04, 8), mS); nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.085, 0.1); J.headG.add(nose);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mS); ear.scale.set(0.5, 1, 0.8); ear.position.set(sx * 0.09, 0.085, -0.005); J.headG.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), mat('#1a1410', 0.3)); eye.position.set(sx * 0.033, 0.105, 0.088); J.headG.add(eye);
    }
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.103, 20, 12, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.4), mHair); hair.scale.set(0.92, 1.1, 1.02); hair.position.set(0, 0.095, -0.006); J.headG.add(hair);
    if (helmet) {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.122, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), mC); shell.scale.set(0.95, 1.0, 1.08); shell.position.y = 0.115; shell.castShadow = true; J.headG.add(shell);
      const flap = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10, 0, Math.PI, 0, Math.PI), mC); flap.scale.set(0.45, 1.0, 1.0); flap.rotation.y = -Math.PI / 2; flap.position.set(0.098, 0.07, -0.005); J.headG.add(flap);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.115, 0.01, 24, 1, false, -Math.PI * 0.42, Math.PI * 0.84), mC); brim.position.set(0, 0.125, 0.02); brim.rotation.x = 0.08; J.headG.add(brim);
    } else {
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.112, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), mC); crown.scale.set(0.95, 0.95, 1.05); crown.position.y = 0.12; J.headG.add(crown);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.107, 0.107, 0.03, 24, 1, true), mC); band.scale.z = 1.05; band.position.y = 0.11; J.headG.add(band);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.008, 24, 1, false, -Math.PI * 0.36, Math.PI * 0.72), mC); brim.scale.set(0.9, 1, 1.25); brim.position.set(0, 0.117, 0.07); brim.rotation.x = 0.12; J.headG.add(brim);
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), mC); button.position.y = 0.226; J.headG.add(button);
    }
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1; // figure's left is +x
      const sh = (J['sh' + side] = new THREE.Group()); sh.position.set(sx * 0.2, 0.46, -0.005); J.torso.add(sh);
      const delt = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), mJ); delt.scale.set(1, 0.95, 0.95); delt.position.y = -0.015; sh.add(delt);
      const sleeveTop = lathe(limb(0.066, 0.058, 0.13), mJ); sh.add(sleeveTop);
      sh.add(lathe(limb(0.054, 0.045, 0.29, 0.007, 0.4), mSl));
      const el = (J['el' + side] = new THREE.Group()); el.position.y = -0.3; sh.add(el);
      el.add(lathe(limb(0.046, 0.034, 0.25, 0.006, 0.25), mSl));
      const hand = new THREE.Group(); hand.position.y = -0.27; el.add(hand);
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), mHand); palm.scale.set(0.85, 1.2, 0.55); palm.position.y = -0.03; palm.castShadow = true; hand.add(palm);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.035, 4, 8), mHand); thumb.position.set(sx * 0.035, -0.02, 0.018); thumb.rotation.z = sx * 0.6; hand.add(thumb);
      J['hand' + side] = hand;
      const hip = (J['hip' + side] = new THREE.Group()); hip.position.set(sx * 0.092, -0.03, 0); J.hips.add(hip);
      hip.add(lathe(limb(0.088, 0.062, 0.44, 0.006, 0.3), mP, { sz: 1.05 }));
      const kn = (J['kn' + side] = new THREE.Group()); kn.position.y = -0.44; hip.add(kn);
      kn.add(lathe(limb(0.064, 0.058, 0.16), mP));
      kn.add(lathe([[0.058, -0.14], [0.06, -0.2], [0.055, -0.28], [0.042, -0.38], [0.038, -0.42], [0, -0.43]], mSock));
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), mShoe); shoe.scale.set(0.82, 0.6, 2.0); shoe.position.set(0, -0.46, 0.055); shoe.castShadow = true; kn.add(shoe);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.25), mat('#e8e4da', 0.6)); sole.position.set(0, -0.488, 0.055); kn.add(sole);
    }
    this.joints = ['hips', 'torso', 'neck', 'shL', 'shR', 'elL', 'elR', 'hipL', 'hipR', 'knL', 'knR'];
  }

  // pose: { joint: [rx, ry, rz], root: [x, y, z] }
  apply(pose) {
    for (const k of this.joints) {
      const r = pose[k] || [0, 0, 0];
      this.j[k].rotation.set(r[0], r[1], r[2]);
    }
    const p = pose.root || [0, 0, 0];
    this.body.position.set(p[0], p[1], p[2]);
  }

  static blend(a, b, t) {
    const out = {};
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      const va = a[k] || [0, 0, 0], vb = b[k] || [0, 0, 0];
      out[k] = [lerp(va[0], vb[0], t), lerp(va[1], vb[1], t), lerp(va[2], vb[2], t)];
    }
    return out;
  }
}

// Two-bone IK for an arm. Target & pole are in the shoulder's parent (torso) space.
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
export function armIK(shoulder, elbow, target, pole, a = 0.3, b = 0.3) {
  _v.copy(target).sub(shoulder.position);
  const d = THREE.MathUtils.clamp(_v.length(), 0.08, a + b - 0.002);
  _v.normalize();
  const alpha = Math.acos(THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  _n.crossVectors(_v, pole).normalize();
  _u.copy(_v).applyAxisAngle(_n, alpha);
  const y = _u.clone().negate();
  const x = _n.clone();
  _z.crossVectors(x, y).normalize();
  x.crossVectors(y, _z).normalize();
  _m.makeBasis(x, y, _z);
  shoulder.quaternion.setFromRotationMatrix(_m);
  const gamma = Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  elbow.rotation.set(-(Math.PI - gamma), 0, 0);
}

function sample(track, t) {
  if (t <= track[0][0]) return track[0][1];
  for (let i = 0; i < track.length - 1; i++) {
    const [t0, p0] = track[i], [t1, p1] = track[i + 1];
    if (t <= t1) return Figure.blend(p0, p1, ease((t - t0) / (t1 - t0)));
  }
  return track[track.length - 1][1];
}

// generic keyed vector track (for IK targets)
function vtrack(track, t, out) {
  if (t <= track[0][0]) return out.copy(track[0][1]);
  for (let i = 0; i < track.length - 1; i++) {
    const [t0, a] = track[i], [t1, b] = track[i + 1];
    if (t <= t1) return out.lerpVectors(a, b, ease((t - t0) / (t1 - t0)));
  }
  return out.copy(track[track.length - 1][1]);
}

function fieldGlove(color = '#6e3a1c') {
  const g = new THREE.Group();
  const leather = mat(color, 0.55);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), leather); body.scale.set(0.6, 1.4, 1.1); body.position.y = -0.07; g.add(body);
  const web = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), mat('#4a2511', 0.6)); web.position.set(0.03, -0.16, 0.03); g.add(web);
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

// ---- Pitcher (right-handed; mirrored for lefties) ----
const P_SET = { shL: [-0.7, 0, -0.25], elL: [-1.7, 0, 0], shR: [-0.7, 0, 0.25], elR: [-1.7, 0, 0], torso: [0.06, 0, 0], neck: [0.05, 0, 0], hipL: [-0.05, 0, 0.06], hipR: [-0.05, 0, -0.06], knL: [0.08, 0, 0], knR: [0.08, 0, 0] };
const P_TURN = { hips: [0, -1.1, 0], torso: [0, -0.2, 0], neck: [0, 1.1, 0], shL: [-0.5, 0, -0.2], elL: [-1.8, 0, 0], shR: [-0.6, 0, 0.2], elR: [-1.8, 0, 0], hipL: [-0.2, 0, 0.1], knL: [0.25, 0, 0], knR: [0.15, 0, 0] };
const P_LIFT = { hips: [0, -1.4, 0], torso: [-0.05, -0.1, 0], neck: [0, 1.3, 0], shL: [-0.4, 0, -0.15], elL: [-1.9, 0, 0], shR: [-0.5, 0, 0.15], elR: [-1.9, 0, 0], hipL: [-1.55, 0, 0.1], knL: [1.7, 0, 0], hipR: [-0.1, 0, 0], knR: [0.25, 0, 0], root: [0, 0.03, 0] };
const P_STRIDE = { hips: [0, -0.9, 0], torso: [0.05, -0.5, 0], neck: [0, 1.2, 0], shL: [-1.4, 0, -0.9], elL: [-0.4, 0, 0], shR: [0.4, 0, 1.6], elR: [-1.9, 0, 0], hipL: [-0.95, 0.2, 0.25], knL: [0.55, 0, 0], hipR: [0.35, 0, -0.1], knR: [0.7, 0, 0], root: [0.0, -0.16, 0.55] };
const P_RELEASE = { hips: [0, 0.1, 0], torso: [0.55, 0.45, 0], neck: [-0.4, -0.2, 0], shL: [-0.6, 0, -0.5], elL: [-1.6, 0, 0], shR: [-2.4, 0.2, 0.35], elR: [-0.25, 0, 0], hipL: [-0.8, 0, 0.1], knL: [0.35, 0, 0], hipR: [0.6, 0, -0.1], knR: [1.0, 0, 0], root: [0, -0.24, 0.95] };
const P_FOLLOW = { hips: [0, 0.4, 0], torso: [0.85, 0.5, 0], neck: [-0.7, -0.3, 0], shL: [-0.3, 0, -0.6], elL: [-1.8, 0, 0], shR: [-0.9, 0.4, -0.5], elR: [-0.4, 0, 0], hipL: [-0.6, 0, 0.1], knL: [0.45, 0, 0], hipR: [1.1, 0, -0.1], knR: [1.4, 0, 0], root: [0, -0.3, 1.05] };
const P_RECOVER = { hips: [0, 0.1, 0], torso: [0.25, 0, 0], neck: [-0.15, 0, 0], shL: [-0.5, 0, -0.3], elL: [-1.4, 0, 0], shR: [-0.1, 0, 0.15], elR: [-0.3, 0, 0], hipL: [-0.3, 0, 0.1], knL: [0.4, 0, 0], hipR: [-0.1, 0, -0.1], knR: [0.4, 0, 0], root: [0, -0.06, 0.95] };

export const RELEASE_AT = 1.12; // seconds into the delivery
const PITCH_TRACK = [[0, P_SET], [0.3, P_TURN], [0.62, P_LIFT], [0.92, P_STRIDE], [RELEASE_AT, P_RELEASE], [1.4, P_FOLLOW], [2.3, P_RECOVER]];

const HOME = { jersey: '#f4f1e8', pants: '#f4f1e8', trim: '#1d6f72', sleeve: '#1d6f72', sock: '#1d6f72', cap: '#1d6f72' };
const AWAY = { jersey: '#aeb3ba', pants: '#aeb3ba', trim: '#2b2f6b', sleeve: '#2b2f6b', sock: '#2b2f6b', cap: '#2b2f6b' };

export class Pitcher {
  constructor(scene, moundZ) {
    this.mirror = new THREE.Group(); scene.add(this.mirror);
    this.fig = new Figure({ ...HOME, skin: SKIN[1], number: 34, scale: 1.04 });
    this.fig.root.position.set(0, 0.254, moundZ + 0.1);
    this.mirror.add(this.fig.root);
    const glove = fieldGlove('#3a2414'); this.fig.j.handL.add(glove);
    this.reset();
  }
  setHand(h) { this.mirror.scale.x = h === 'L' ? -1 : 1; if (this.fig.numberMesh) this.fig.numberMesh.scale.x = h === 'L' ? -1 : 1; }
  reset() { this.t = -1; this.fig.apply(P_SET); }
  start() { this.t = 0; }
  update(dt) {
    if (this.t < 0) { this.fig.apply(P_SET); return; }
    this.t += dt;
    this.fig.apply(sample(PITCH_TRACK, this.t));
  }
}

// ---- Batter (right-handed stance on the third-base side; mirrored for lefties) ----
const B_STANCE = { hips: [0, 0, 0], torso: [0.3, -0.22, 0], neck: [-0.28, -1.2, 0], hipL: [-0.28, 0, 0.2], knL: [0.45, 0, 0], hipR: [-0.28, 0, -0.2], knR: [0.45, 0, 0], root: [0, -0.07, 0] };
const B_LOAD = { ...B_STANCE, torso: [0.3, -0.42, 0], hipL: [-0.6, 0, 0.12], knL: [0.95, 0, 0], root: [0, -0.04, -0.06] };
const B_STRIDE = { ...B_STANCE, torso: [0.28, -0.36, 0], hipL: [-0.35, 0, 0.34], knL: [0.3, 0, 0], hipR: [-0.15, 0, -0.25], knR: [0.55, 0, 0], root: [0, -0.1, 0.12] };
const B_TAKE = { ...B_STRIDE, torso: [0.22, -0.2, 0], neck: [-0.35, -1.12, 0] };
// swing: hips & torso fire toward the pitcher (+y rotation), back knee drives down
const B_CONTACT = { hips: [0, 0.75, 0], torso: [0.22, 0.65, 0.06], neck: [-0.3, -1.45, 0], hipL: [-0.42, 0, 0.36], knL: [0.12, 0, 0], hipR: [-0.1, 0, -0.3], knR: [0.85, 0, 0], root: [0, -0.13, 0.14] };
const B_FINISH = { hips: [0, 1.15, 0], torso: [0.1, 0.9, 0.12], neck: [-0.25, -1.5, 0], hipL: [-0.35, 0, 0.36], knL: [0.1, 0, 0], hipR: [0.05, 0, -0.3], knR: [1.05, 0, 0], root: [0, -0.12, 0.14] };

// hand targets (torso space) and bat tip directions
const H_STANCE = V(-0.14, 0.62, 0.17);
const H_LOAD = V(-0.2, 0.62, 0.1);
const H_CONTACT = V(0.0, 0.3, 0.42);
const H_FINISH = V(0.2, 0.62, 0.06);
const D_STANCE = V(-0.45, 0.82, -0.36).normalize();
const D_LOAD = V(-0.55, 0.7, -0.45).normalize();
const D_PRE = V(-0.95, 0.1, -0.3).normalize();
const D_CONTACT = V(-0.25, 0.02, 0.97).normalize();
const D_FINISH = V(0.35, 0.5, -0.8).normalize();
const UP = V(0, 1, 0);

export class Batter {
  constructor(scene) {
    this.mirror = new THREE.Group(); scene.add(this.mirror);
    this.holder = new THREE.Group(); this.mirror.add(this.holder);
    this.t = -1; this.swing = false;
    this.q = new THREE.Quaternion(); this.qa = new THREE.Quaternion(); this.qb = new THREE.Quaternion();
    this.h = new THREE.Vector3();
    this.build({ hand: 'R', number: 22, height: 1.85 });
  }
  build(b) {
    if (this.fig) this.holder.remove(this.fig.root);
    const s = (b.height + 0.03) / 1.85;
    const skin = SKIN[(b.number * 7) % SKIN.length];
    this.fig = new Figure({ ...AWAY, skin, helmet: true, scale: s, number: b.number, gloves: '#f2f2f2' });
    this.fig.root.position.set(-0.98, 0, -0.22);
    this.fig.root.rotation.y = Math.PI / 2;
    this.holder.add(this.fig.root);
    const wood = new THREE.MeshStandardMaterial({ color: '#cf9e64', roughness: 0.38 });
    const bat = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.1], [0.016, -0.1], [0.012, -0.08], [0.012, 0.25], [0.022, 0.45], [0.032, 0.62], [0.034, 0.74], [0.03, 0.76], [0, 0.765]].map(([r, y]) => new THREE.Vector2(r, y)), 14), wood);
    barrel.castShadow = true; bat.add(barrel);
    const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.16, 10), mat('#1a1a1a', 0.8)); tape.position.y = 0.0; bat.add(tape);
    this.bat = bat;
    this.fig.j.torso.add(bat);
    this.fig.apply(B_STANCE);
    this.pose(H_STANCE, D_STANCE);
  }
  pose(hand, dir) {
    const J = this.fig.j;
    const hR = hand, hL = this.h.copy(hand).add(V(0.035, -0.07, 0.02));
    armIK(J.shR, J.elR, hR, V(-0.6, -1.0, -0.6));
    armIK(J.shL, J.elL, hL, V(0.3, -1.0, 0.5));
    this.bat.position.copy(hR).add(V(0, -0.03, 0));
    this.bat.quaternion.setFromUnitVectors(UP, dir);
  }
  setBatter(b) {
    this.mirror.scale.x = b.hand === 'L' ? -1 : 1;
    this.build(b);
    if (this.fig.numberMesh) this.fig.numberMesh.scale.x = b.hand === 'L' ? -1 : 1;
    this.t = -1;
  }
  // swingAt: seconds after start when the bat should cross the plate (or null to take)
  start(swingAt = null) { this.t = 0; this.swingAt = swingAt; }
  update(dt, clock) {
    if (this.t < 0) {
      const w = Math.sin(clock * 2.1) * 0.06;
      this.fig.apply(B_STANCE);
      this.pose(H_STANCE, this.h.copy(D_STANCE).add(V(w, 0, w * 0.5)).normalize());
      return;
    }
    this.t += dt;
    const t = this.t;
    if (this.swingAt == null) {
      this.fig.apply(sample([[0, B_STANCE], [0.55, B_STANCE], [0.95, B_LOAD], [1.25, B_STRIDE], [1.7, B_TAKE], [3, B_TAKE]], t));
      const k = THREE.MathUtils.clamp((t - 0.55) / 0.4, 0, 1);
      this.pose(this.h.lerpVectors(H_STANCE, H_LOAD, ease(k)), D_STANCE.clone().lerp(D_LOAD, ease(k)).normalize());
      return;
    }
    // swing timeline anchored on contact time C
    const C = this.swingAt;
    const keys = [[0, B_STANCE], [0.55, B_STANCE], [0.95, B_LOAD], [C - 0.16, B_STRIDE], [C, B_CONTACT], [C + 0.22, B_FINISH], [C + 1.6, B_FINISH]];
    this.fig.apply(sample(keys, t));
    const hk = [[0, H_STANCE], [0.95, H_LOAD], [C - 0.16, H_LOAD], [C, H_CONTACT], [C + 0.22, H_FINISH], [9, H_FINISH]];
    vtrack(hk, t, this.h);
    const hand = this.h.clone();
    const dk = [[0, D_STANCE], [0.95, D_LOAD], [C - 0.16, D_LOAD], [C - 0.07, D_PRE], [C, D_CONTACT], [C + 0.22, D_FINISH], [9, D_FINISH]];
    let dir = dk[dk.length - 1][1];
    for (let i = 0; i < dk.length - 1; i++) {
      if (t <= dk[i + 1][0]) {
        const u = THREE.MathUtils.clamp((t - dk[i][0]) / (dk[i + 1][0] - dk[i][0]), 0, 1);
        this.qa.setFromUnitVectors(UP, dk[i][1]); this.qb.setFromUnitVectors(UP, dk[i + 1][1]);
        this.q.slerpQuaternions(this.qa, this.qb, ease(u));
        dir = UP.clone().applyQuaternion(this.q);
        break;
      }
    }
    this.pose(hand, dir);
  }
}

// ---- Catcher's mitt: thick padded leather with laced rim ----
function leatherTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#7b3f1c'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const v = Math.random();
    g.fillStyle = `rgba(${v < 0.5 ? '40,18,6' : '170,105,60'},${0.05 + Math.random() * 0.08})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  // finger-stall seams on the back
  g.strokeStyle = 'rgba(45,20,8,0.75)'; g.lineWidth = 5;
  for (const x of [150, 230, 310]) { g.beginPath(); g.moveTo(x, 60); g.quadraticCurveTo(x + 10, 250, x - 10, 440); g.stroke(); }
  // stitching
  g.strokeStyle = 'rgba(235,215,180,0.7)'; g.lineWidth = 2; g.setLineDash([7, 7]);
  g.beginPath(); g.ellipse(250, 270, 205, 190, 0, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function laceTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#5a2b12'; g.fillRect(0, 0, 256, 32);
  for (let x = 0; x < 256; x += 16) { g.fillStyle = '#c9a27a'; g.fillRect(x + 3, 4, 8, 24); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + 3, 24, 8, 4); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(10, 1);
  return t;
}

export function catchersMitt() {
  // Back of a left-handed catcher's mitt as seen by the ump: rounded, wider than tall,
  // with the thumb lobe on the right and the wrist opening at the bottom.
  const g = new THREE.Group();
  const leather = new THREE.MeshStandardMaterial({ map: leatherTexture(), roughness: 0.46, metalness: 0.02 });
  const outline = [
    [-0.02, -0.175], [-0.1, -0.165], [-0.15, -0.1], [-0.168, -0.01], [-0.155, 0.075], [-0.11, 0.135], [-0.035, 0.162],
    [0.045, 0.158], [0.11, 0.12], [0.145, 0.055], [0.15, -0.015], [0.175, -0.06], [0.19, -0.115], [0.165, -0.16],
    [0.11, -0.178], [0.05, -0.17],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape();
  shape.moveTo(outline[0].x, outline[0].y);
  shape.splineThru([...outline.slice(1), outline[0]]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.028, bevelSegments: 6, curveSegments: 40 });
  // map leather texture across the mitt's face
  const uv = geo.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 0.4 + 0.5, uv.getY(k) / 0.4 + 0.5);
  geo.computeVertexNormals();
  // puff the back so it bulges toward the ump like a padded mitt
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
    if (z > 0.03) pos.setZ(k, z + 0.035 * Math.max(0, 1 - (x * x + y * y) / 0.03));
  }
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, leather);
  body.position.z = -0.04;
  g.add(body);
  // rim lacing and the thumb seam
  const laceMat = new THREE.MeshStandardMaterial({ map: laceTexture(), roughness: 0.5 });
  const rimPts = shape.getSpacedPoints(80).map((p) => new THREE.Vector3(p.x * 1.02, p.y * 1.02, 0.0));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 120, 0.011, 6, true), laceMat));
  const seam = new THREE.CatmullRomCurve3([V(0.12, -0.17, 0.045), V(0.11, -0.09, 0.07), V(0.125, -0.01, 0.06), V(0.14, 0.04, 0.04)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(seam, 30, 0.008, 6, false), laceMat));
  // wrist strap across the opening
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.03), new THREE.MeshStandardMaterial({ color: '#2a1408', roughness: 0.55 }));
  strap.position.set(0.0, -0.135, 0.07); strap.rotation.z = -0.08; g.add(strap);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 10).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#c9a27a', metalness: 0.4, roughness: 0.4 }));
  pad.position.set(-0.06, -0.133, 0.088); g.add(pad);
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

// ---- Catcher: crouched, faces the pitcher (-z). Left arm follows the mitt. ----
export class Catcher {
  constructor(scene) {
    this.scene = scene;
    this.fig = new Figure({ jersey: '#26292f', pants: '#f4f1e8', trim: '#1d6f72', sleeve: '#26292f', sock: '#1d6f72', skin: SKIN[0], cap: '#1d2226', helmet: true, scale: 1.0, number: 8 });
    this.fig.root.position.set(0, 0, 0.98);
    this.fig.root.rotation.y = Math.PI;
    scene.add(this.fig.root);
    this.crouch = { hips: [0.2, 0, 0], torso: [0.42, 0, 0], neck: [-0.4, 0, 0], hipL: [-1.55, 0.25, 0.5], knL: [2.3, 0, 0], hipR: [-1.55, -0.25, -0.5], knR: [2.3, 0, 0], shR: [-0.3, 0, 0.5], elR: [-1.6, 0, 0], root: [0, -0.74, 0] };
    this.fig.apply(this.crouch);
    // gear
    const gear = mat('#1d6f72', 0.4), dark = mat('#1a1d21', 0.35, { metalness: 0.2 });
    const J = this.fig.j;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.07), gear); pad.position.set(0, 0.28, 0.14); J.torso.add(pad);
    for (const sx of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.4, 0.3), mat('#111', 0.6)); strap.position.set(sx * 0.12, 0.3, -0.02); strap.rotation.z = sx * 0.5; J.torso.add(strap);
    }
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 16), dark); shell.scale.set(1, 1.08, 1.12); shell.position.y = 0.11; J.headG.add(shell);
    const cage = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.01, 6, 20), mat('#2f353a', 0.35, { metalness: 0.7 })); cage.position.set(0, 0.07, 0.13); J.headG.add(cage);
    for (const k of ['knL', 'knR']) {
      const guard = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.3, 4, 10), gear); guard.position.set(0, -0.2, 0.04); J[k].add(guard);
    }
    this.mitt = catchersMitt();
    this.mitt.scale.setScalar(0.86);
    scene.add(this.mitt);
    this.home = new THREE.Vector3(0.04, 0.4, 0.36); // low and out of the ump's sightline until the pitch arrives
    this.mitt.position.copy(this.home);
    this.target = this.home.clone();
    this.local = new THREE.Vector3();
  }
  setTarget(v, speed = 12) {
    this.target.copy(v); this.speed = speed; this.rollTarget = v.y < 0.6 ? Math.PI : 0;
    // whole-body reaction: rise for high pitches, sink and lean in for low ones, shade toward the side
    this.bodyTarget = { y: THREE.MathUtils.clamp((v.y - 0.72) * 0.45, -0.13, 0.16), x: THREE.MathUtils.clamp(v.x * 0.35, -0.09, 0.09) };
  }
  relax() { this.target.copy(this.home); this.speed = 3; this.rollTarget = 0; this.bodyTarget = { y: 0, x: 0 }; }
  update(dt) {
    const k = 1 - Math.exp(-(this.speed || 6) * dt);
    const before = this.mitt.position.clone();
    this.mitt.position.lerp(this.target, k);
    // keep the mitt out in front of the mask: push it forward while it travels, and never inside the head
    const travel = before.distanceTo(this.target);
    this.mitt.position.z = Math.min(this.mitt.position.z, this.target.z - Math.min(0.12, travel * 0.35));
    const head = new THREE.Vector3(); this.fig.j.headG.getWorldPosition(head); head.y += 0.1;
    const dx = this.mitt.position.x - head.x, dy = this.mitt.position.y - head.y, dz = this.mitt.position.z - head.z;
    const dist = Math.hypot(dx, dy, dz), minD = 0.3;
    if (dist < minD) this.mitt.position.z = head.z - Math.sqrt(Math.max(0, minD * minD - dx * dx - dy * dy));
    this.mitt.lookAt(this.mitt.position.x, this.mitt.position.y, this.mitt.position.z + 1);
    // low pitches are caught fingers-down (a real framing tell)
    this.roll = (this.roll || 0) + ((this.rollTarget || 0) - (this.roll || 0)) * (1 - Math.exp(-14 * dt));
    this.mitt.rotateZ(this.roll);
    // body follows the pitch height a little (faster on the way out, easing back)
    const bt = this.bodyTarget || { y: 0, x: 0 };
    const bk = 1 - Math.exp(-(this.speed > 6 ? 12 : 4) * dt);
    this.bodyY = (this.bodyY || 0) + (bt.y - (this.bodyY || 0)) * bk;
    this.bodyX = (this.bodyX || 0) + (bt.x - (this.bodyX || 0)) * bk;
    this.fig.body.position.set(-this.bodyX, this.crouch.root[1] + this.bodyY, 0); // root is turned to face the pitcher, so x is mirrored
    this.fig.j.torso.rotation.x = this.crouch.torso[0] - this.bodyY * 1.3;
    this.fig.j.neck.rotation.x = this.crouch.neck[0] + this.bodyY * 0.8;
    // reach the glove hand (left) toward the mitt
    const J = this.fig.j;
    this.fig.root.updateMatrixWorld(true);
    this.local.copy(this.mitt.position).add(V(0, -0.05, 0.08));
    J.torso.worldToLocal(this.local);
    armIK(J.shL, J.elL, this.local, V(1, -0.6, -0.2));
  }
}

// Fielders standing around in ready position
export function fielders(scene, bases) {
  const spots = [
    [bases.first[0] - 2.5, bases.first[1] - 4], [7.5, -33], [-7.5, -33], [bases.third[0] + 2.5, bases.third[1] - 4],
    [-30, -78], [0, -95], [30, -80],
  ];
  const ready = { hips: [0.1, 0, 0], torso: [0.38, 0, 0], neck: [-0.38, 0, 0], hipL: [-0.45, 0, 0.28], knL: [0.65, 0, 0], hipR: [-0.45, 0, -0.28], knR: [0.65, 0, 0], shL: [-0.5, 0, -0.2], elL: [-0.9, 0, 0], shR: [-0.5, 0, 0.2], elR: [-0.9, 0, 0], root: [0, -0.13, 0] };
  const figs = spots.map(([x, z], i) => {
    const f = new Figure({ ...HOME, skin: SKIN[(i * 3) % SKIN.length], number: [3, 4, 6, 5, 7, 8, 9][i] });
    f.root.position.set(x, 0, z);
    f.root.lookAt(0, 0, 0);
    f.apply(ready);
    f.j.handL.add(fieldGlove());
    scene.add(f.root);
    return f;
  });
  const u = new Figure({ jersey: '#151618', pants: '#5a5e66', trim: '#151618', sleeve: '#151618', sock: '#151618', cap: '#151618', skin: SKIN[2] });
  u.root.position.set(bases.first[0] + 3, 0, bases.first[1] - 3); u.root.lookAt(0, 0, 0);
  u.apply({ hips: [0.1, 0, 0], torso: [0.3, 0, 0], hipL: [-0.3, 0, 0.2], knL: [0.5, 0, 0], hipR: [-0.3, 0, -0.2], knR: [0.5, 0, 0], shL: [-0.2, 0, -0.1], elL: [-1.2, 0, 0], shR: [-0.2, 0, 0.1], elR: [-1.2, 0, 0], root: [0, -0.1, 0] });
  scene.add(u.root);
  return figs;
}
