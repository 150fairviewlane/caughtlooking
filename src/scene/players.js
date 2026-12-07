import * as THREE from 'three';

const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

function mat(color, rough = 0.7) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough });
}

function capsule(r, len, m) {
  const g = new THREE.CapsuleGeometry(r, len, 4, 10);
  g.translate(0, -len / 2 - r * 0.2, 0); // hangs down from the joint
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = true;
  return mesh;
}

// Simple jointed figure. Faces +z. Joints are Groups so poses are just Euler rotations.
export class Figure {
  constructor({ jersey, pants, trim, skin = '#b9805c', cap, helmet = false, scale = 1, number = null }) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.body.scale.setScalar(scale);
    const J = (this.j = {});
    const mJ = mat(jersey), mP = mat(pants), mT = mat(trim, 0.6), mS = mat(skin, 0.6), mC = mat(cap, 0.5);
    const mShoe = mat('#141414', 0.5);
    J.hips = new THREE.Group(); J.hips.position.y = 0.98; this.body.add(J.hips);
    const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.12, 4, 10).rotateZ(Math.PI / 2), mP); pelvis.castShadow = true; J.hips.add(pelvis);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.05, 14), mT); belt.position.y = 0.07; J.hips.add(belt);
    J.torso = new THREE.Group(); J.torso.position.y = 0.05; J.hips.add(J.torso);
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.34, 4, 12), mJ); chest.position.y = 0.28; chest.scale.set(1.12, 1, 0.78); chest.castShadow = true; J.torso.add(chest);
    if (number !== null) {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'); g.fillStyle = trim; g.font = '900 86px Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(number), 64, 70);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const back = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7 }));
      back.position.set(0, 0.33, -0.142); back.rotation.y = Math.PI; J.torso.add(back);
    }
    J.neck = new THREE.Group(); J.neck.position.y = 0.58; J.torso.add(J.neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), mS); head.position.y = 0.12; head.scale.set(0.95, 1.08, 1); head.castShadow = true; J.neck.add(head);
    J.head = head;
    if (helmet) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), mC);
      h.position.y = 0.14; J.neck.add(h);
      const flap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mC); flap.position.set(0.11, 0.09, -0.01); flap.scale.set(0.5, 1, 1); J.neck.add(flap);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 16, 1, false, -Math.PI / 2, Math.PI), mC); brim.position.set(0, 0.17, 0.1); J.neck.add(brim);
    } else {
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.122, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mC); crown.position.y = 0.15; J.neck.add(crown);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.12), mC); brim.position.set(0, 0.155, 0.15); brim.rotation.x = 0.12; J.neck.add(brim);
    }
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1; // figure's left is +x
      const sh = (J['sh' + side] = new THREE.Group()); sh.position.set(sx * 0.215, 0.5, 0); J.torso.add(sh);
      const upper = capsule(0.058, 0.22, mJ); sh.add(upper);
      const el = (J['el' + side] = new THREE.Group()); el.position.y = -0.3; sh.add(el);
      el.add(capsule(0.05, 0.2, mS));
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mS); hand.position.y = -0.3; el.add(hand);
      J['hand' + side] = hand;
      const hip = (J['hip' + side] = new THREE.Group()); hip.position.set(sx * 0.1, -0.04, 0); J.hips.add(hip);
      hip.add(capsule(0.078, 0.3, mP));
      const kn = (J['kn' + side] = new THREE.Group()); kn.position.y = -0.44; hip.add(kn);
      kn.add(capsule(0.062, 0.3, mP));
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.16, 10), mT); sock.position.y = -0.33; kn.add(sock);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.26), mShoe); foot.position.set(0, -0.48, 0.05); foot.castShadow = true; kn.add(foot);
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

// Two-bone IK for an arm. shoulder/elbow are joint Groups (arm hangs along -y), target & pole in the parent (torso) space.
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
export function armIK(shoulder, elbow, target, pole, a = 0.3, b = 0.32) {
  _v.copy(target).sub(shoulder.position);
  const d = THREE.MathUtils.clamp(_v.length(), 0.05, a + b - 0.001);
  _v.normalize();
  const alpha = Math.acos(THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  _n.crossVectors(_v, pole).normalize();
  _u.copy(_v).applyAxisAngle(_n, alpha); // upper arm direction, bent toward the pole
  // basis: -y along upper arm, x = bend axis
  const y = _u.clone().negate();
  const x = _n.clone();
  _z.crossVectors(x, y).normalize();
  x.crossVectors(y, _z).normalize();
  _m.makeBasis(x, y, _z);
  shoulder.quaternion.setFromRotationMatrix(_m);
  const gamma = Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  elbow.rotation.set(0, 0, 0);
  elbow.rotation.x = -(Math.PI - gamma);
}

// Keyframed pose track: [[time, pose], ...]
function sample(track, t) {
  if (t <= track[0][0]) return track[0][1];
  for (let i = 0; i < track.length - 1; i++) {
    const [t0, p0] = track[i], [t1, p1] = track[i + 1];
    if (t <= t1) return Figure.blend(p0, p1, ease((t - t0) / (t1 - t0)));
  }
  return track[track.length - 1][1];
}

// ---- Pitcher (right-handed; mirrored for lefties) ----
const P_SET = { shL: [-0.7, 0, -0.25], elL: [-1.7, 0, 0], shR: [-0.7, 0, 0.25], elR: [-1.7, 0, 0], torso: [0.06, 0, 0], neck: [0, 0, 0] };
const P_TURN = { hips: [0, -1.1, 0], torso: [0, -0.2, 0], neck: [0, 1.1, 0], shL: [-0.5, 0, -0.2], elL: [-1.8, 0, 0], shR: [-0.6, 0, 0.2], elR: [-1.8, 0, 0], hipL: [-0.2, 0, 0.1], knL: [0.25, 0, 0], knR: [0.15, 0, 0] };
const P_LIFT = { hips: [0, -1.4, 0], torso: [-0.05, -0.1, 0], neck: [0, 1.3, 0], shL: [-0.4, 0, -0.15], elL: [-1.9, 0, 0], shR: [-0.5, 0, 0.15], elR: [-1.9, 0, 0], hipL: [-1.55, 0, 0.1], knL: [1.7, 0, 0], hipR: [-0.1, 0, 0], knR: [0.25, 0, 0], root: [0, 0.03, 0] };
const P_STRIDE = { hips: [0, -0.9, 0], torso: [0.05, -0.5, 0], neck: [0, 1.2, 0], shL: [-1.4, 0, -0.9], elL: [-0.4, 0, 0], shR: [0.4, 0, 1.6], elR: [-1.9, 0, 0], hipL: [-0.95, 0.2, 0.25], knL: [0.55, 0, 0], hipR: [0.35, 0, -0.1], knR: [0.7, 0, 0], root: [0.0, -0.16, 0.55] };
const P_RELEASE = { hips: [0, 0.1, 0], torso: [0.55, 0.45, 0], neck: [-0.4, -0.2, 0], shL: [-0.6, 0, -0.5], elL: [-1.6, 0, 0], shR: [-2.4, 0.2, 0.35], elR: [-0.25, 0, 0], hipL: [-0.8, 0, 0.1], knL: [0.35, 0, 0], hipR: [0.6, 0, -0.1], knR: [1.0, 0, 0], root: [0, -0.24, 0.95] };
const P_FOLLOW = { hips: [0, 0.4, 0], torso: [0.85, 0.5, 0], neck: [-0.7, -0.3, 0], shL: [-0.3, 0, -0.6], elL: [-1.8, 0, 0], shR: [-0.9, 0.4, -0.5], elR: [-0.4, 0, 0], hipL: [-0.6, 0, 0.1], knL: [0.45, 0, 0], hipR: [1.1, 0, -0.1], knR: [1.4, 0, 0], root: [0, -0.3, 1.05] };
const P_RECOVER = { hips: [0, 0.1, 0], torso: [0.25, 0, 0], neck: [-0.15, 0, 0], shL: [-0.5, 0, -0.3], elL: [-1.4, 0, 0], shR: [-0.1, 0, 0.15], elR: [-0.3, 0, 0], hipL: [-0.3, 0, 0.1], knL: [0.4, 0, 0], hipR: [-0.1, 0, -0.1], knR: [0.4, 0, 0], root: [0, -0.06, 0.95] };

export const RELEASE_AT = 1.12; // seconds into the delivery
const PITCH_TRACK = [[0, P_SET], [0.3, P_TURN], [0.62, P_LIFT], [0.92, P_STRIDE], [RELEASE_AT, P_RELEASE], [1.4, P_FOLLOW], [2.3, P_RECOVER]];

export class Pitcher {
  constructor(scene, moundZ) {
    this.mirror = new THREE.Group(); scene.add(this.mirror);
    this.fig = new Figure({ jersey: '#f3eee2', pants: '#f3eee2', trim: '#1d6f72', cap: '#1d6f72', number: 34, scale: 1.04 });
    this.fig.root.position.set(0, 0.254, moundZ + 0.1);
    this.mirror.add(this.fig.root);
    this.reset();
  }
  setHand(h) { this.mirror.scale.x = h === 'L' ? -1 : 1; }
  reset() { this.t = -1; this.fig.apply(P_SET); }
  start() { this.t = 0; }
  update(dt) {
    if (this.t < 0) { this.fig.apply(P_SET); return; }
    this.t += dt;
    this.fig.apply(sample(PITCH_TRACK, this.t));
  }
}

// ---- Batter (right-handed stance on the third-base side; mirrored for lefties) ----
const B_STANCE = { hips: [0, 0, 0], torso: [0.32, -0.25, 0], neck: [-0.3, -1.25, 0], shL: [-1.15, 0.0, -0.75], elL: [-1.0, 0, 0], shR: [-0.9, 0, 1.2], elR: [-1.85, 0, 0], hipL: [-0.25, 0, 0.18], knL: [0.45, 0, 0], hipR: [-0.25, 0, -0.18], knR: [0.45, 0, 0], root: [0, -0.07, 0] };
const B_LOAD = { ...B_STANCE, torso: [0.32, -0.4, 0], hipL: [-0.55, 0, 0.15], knL: [0.9, 0, 0], root: [0, -0.04, -0.06] };
const B_STRIDE = { ...B_STANCE, torso: [0.3, -0.33, 0], hipL: [-0.35, 0, 0.32], knL: [0.35, 0, 0], hipR: [-0.15, 0, -0.25], knR: [0.55, 0, 0], root: [0, -0.1, 0.12] };
const B_TAKE = { ...B_STRIDE, torso: [0.22, -0.2, 0], neck: [-0.35, -1.15, 0], shR: [-0.7, 0, 1.0] };

export class Batter {
  constructor(scene) {
    this.mirror = new THREE.Group(); scene.add(this.mirror);
    this.holder = new THREE.Group(); this.mirror.add(this.holder);
    this.t = -1; this.phase = 0;
    this.build('#b8bcc2', 22, 1.85);
  }
  build(jersey, number, height) {
    if (this.fig) this.holder.remove(this.fig.root);
    const s = height / 1.85;
    this.fig = new Figure({ jersey, pants: jersey, trim: '#2b2f6b', cap: '#2b2f6b', helmet: true, scale: s, number });
    // stand on the third-base side for a RHB: x < 0, facing the plate (+x)
    this.fig.root.position.set(-0.98, 0, -0.22);
    this.fig.root.rotation.y = Math.PI / 2;
    this.holder.add(this.fig.root);
    const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.013, 0.86, 12), new THREE.MeshStandardMaterial({ color: '#c99a62', roughness: 0.45 }));
    bat.geometry.translate(0, 0.36, 0); bat.castShadow = true;
    this.bat = bat;
    this.fig.j.torso.add(bat);
    this.fig.apply(B_STANCE);
    this.arms(0);
  }
  // hands held together near the back (right) shoulder, bat up and angled toward the catcher
  arms(w) {
    const J = this.fig.j;
    const hR = new THREE.Vector3(-0.16, 0.66 + w * 0.02, 0.16), hL = new THREE.Vector3(-0.12, 0.58, 0.18);
    armIK(J.shR, J.elR, hR, new THREE.Vector3(-1, -1.2, -0.3));
    armIK(J.shL, J.elL, hL, new THREE.Vector3(0.2, -1, 0.6));
    this.bat.position.copy(hR).add(new THREE.Vector3(0, -0.02, 0));
    this.bat.rotation.set(-0.35, 0, 0.55 + w);
  }
  setBatter(b) {
    this.mirror.scale.x = b.hand === 'L' ? -1 : 1;
    this.build(b.hand === 'L' ? '#a9aeb6' : '#b8bcc2', b.number, b.height + 0.03);
    this.t = -1;
  }
  start() { this.t = 0; }
  update(dt, clock) {
    if (this.t < 0) {
      const w = Math.sin(clock * 2.1) * 0.08;
      this.fig.apply(B_STANCE);
      this.arms(w);
      return;
    }
    this.t += dt;
    const track = [[0, B_STANCE], [0.55, B_STANCE], [0.95, B_LOAD], [1.25, B_STRIDE], [1.7, B_TAKE], [2.8, B_TAKE]];
    this.fig.apply(sample(track, this.t));
    this.arms(0);
  }
}

// ---- Catcher: crouched, faces the pitcher (-z). Mitt is tracked separately. ----
export class Catcher {
  constructor(scene) {
    this.fig = new Figure({ jersey: '#2a2d33', pants: '#f3eee2', trim: '#1d6f72', cap: '#1d2226', helmet: true, scale: 1.0, number: 8 });
    this.fig.root.position.set(0, 0, 0.86);
    this.fig.root.rotation.y = Math.PI;
    scene.add(this.fig.root);
    const crouch = { hips: [0.2, 0, 0], torso: [0.5, 0, 0], neck: [-0.35, 0, 0], hipL: [-1.55, 0.2, 0.45], knL: [2.25, 0, 0], hipR: [-1.55, -0.2, -0.45], knR: [2.25, 0, 0], shL: [-1.2, 0, -0.3], elL: [-0.6, 0, 0], shR: [-0.2, 0, 0.35], elR: [-1.3, 0, 0], root: [0, -0.66, 0] };
    this.fig.apply(crouch);
    // chest protector + shin guards (darker gear)
    const gear = new THREE.MeshStandardMaterial({ color: '#1d6f72', roughness: 0.5 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.06), gear); pad.position.set(0, 0.3, 0.13); this.fig.j.torso.add(pad);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 12), new THREE.MeshStandardMaterial({ color: '#1d2226', roughness: 0.35, metalness: 0.2 }));
    shell.position.y = 0.13; shell.scale.set(1, 1.05, 1.05); this.fig.j.neck.add(shell);
    const cage = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 16), new THREE.MeshStandardMaterial({ color: '#30363b', metalness: 0.6, roughness: 0.4 }));
    cage.position.set(0, 0.1, 0.13); this.fig.j.neck.add(cage);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.01, 6, 20), new THREE.MeshStandardMaterial({ color: '#111' }));
    strap.rotation.x = Math.PI / 2; strap.position.y = 0.12; this.fig.j.neck.add(strap);
    // mitt
    const mitt = new THREE.Group();
    const leather = new THREE.MeshStandardMaterial({ color: '#7a3f1d', roughness: 0.55 });
    const pocket = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), leather);
    pocket.rotation.x = -Math.PI / 2; pocket.scale.set(1, 1, 0.45);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.028, 8, 24), new THREE.MeshStandardMaterial({ color: '#5c2e14', roughness: 0.6 }));
    mitt.add(pocket, rim);
    mitt.traverse((o) => { o.castShadow = true; });
    scene.add(mitt);
    this.mitt = mitt;
    this.home = new THREE.Vector3(0.0, 0.62, 0.5);
    this.mitt.position.copy(this.home);
    this.target = this.home.clone();
  }
  setTarget(v, speed = 12) { this.target.copy(v); this.speed = speed; }
  relax() { this.target.copy(this.home); this.speed = 3; }
  update(dt) {
    const k = 1 - Math.exp(-(this.speed || 6) * dt);
    this.mitt.position.lerp(this.target, k);
    this.mitt.lookAt(this.mitt.position.x, this.mitt.position.y, this.mitt.position.z - 1);
  }
}

// Fielders standing around (stylized, idle sway)
export function fielders(scene, bases) {
  const spots = [
    [bases.first[0] - 2.5, bases.first[1] - 4], [7.5, -33], [-7.5, -33], [bases.third[0] + 2.5, bases.third[1] - 4],
    [-30, -78], [0, -95], [30, -80],
  ];
  const figs = spots.map(([x, z], i) => {
    const f = new Figure({ jersey: '#f3eee2', pants: '#f3eee2', trim: '#1d6f72', cap: '#1d6f72', number: [3, 4, 6, 5, 7, 8, 9][i] });
    f.root.position.set(x, 0, z);
    f.root.lookAt(0, 0, 0);
    f.apply({ hips: [0.1, 0, 0], torso: [0.35, 0, 0], neck: [-0.35, 0, 0], hipL: [-0.4, 0, 0.25], knL: [0.6, 0, 0], hipR: [-0.4, 0, -0.25], knR: [0.6, 0, 0], shL: [-0.5, 0, -0.2], elL: [-0.8, 0, 0], shR: [-0.5, 0, 0.2], elR: [-0.8, 0, 0], root: [0, -0.12, 0] });
    scene.add(f.root);
    return f;
  });
  // base umpires in black
  for (const [x, z] of [[bases.first[0] + 3, bases.first[1] - 3]]) {
    const u = new Figure({ jersey: '#151618', pants: '#5a5e66', trim: '#151618', cap: '#151618' });
    u.root.position.set(x, 0, z); u.root.lookAt(0, 0, 0);
    u.apply({ hips: [0.1, 0, 0], torso: [0.3, 0, 0], hipL: [-0.3, 0, 0.2], knL: [0.5, 0, 0], hipR: [-0.3, 0, -0.2], knR: [0.5, 0, 0], shL: [-0.2, 0, -0.1], elL: [-1.2, 0, 0], shR: [-0.2, 0, 0.1], elR: [-1.2, 0, 0], root: [0, -0.1, 0] });
    scene.add(u.root);
  }
  return figs;
}
