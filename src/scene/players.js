import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { AthleteSkin, athleteReady } from './athlete.js?v=20261223a';

// Every Figure made so far; they get a real body once the athlete model has loaded.
const FIGURES = new Set();
export function dressAll() { for (const f of FIGURES) f.dress(); }

const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const matCache = new Map();
function mat(color, rough = 0.75, extra = {}) {
  const key = color + rough + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra }));
  return matCache.get(key);
}

// Subtle woven-fabric bumps so uniforms don't look like plastic
let _fabric = null;
function fabricNormal() {
  if (_fabric) return _fabric;
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const n = Math.sin(x * 0.9) * 0.5 + Math.sin(y * 1.1) * 0.5 + (Math.random() - 0.5) * 0.6;
    img.data[i] = 128 + n * 10; img.data[i + 1] = 128 + Math.cos(x * 0.7 + y * 0.3) * 8; img.data[i + 2] = 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  _fabric = new THREE.CanvasTexture(c); _fabric.wrapS = _fabric.wrapT = THREE.RepeatWrapping; _fabric.repeat.set(6, 6);
  return _fabric;
}
const clothCache = new Map();
function cloth(color, rough = 0.85) {
  const k = color + rough;
  if (!clothCache.has(k)) clothCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough, normalMap: fabricNormal(), normalScale: new THREE.Vector2(0.35, 0.35) }));
  return clothCache.get(k);
}
function gloss(color) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12 });
}

// Batting helmet: glossy shell with a back lip, a molded ear flap on the side facing the pitcher, and a short brim.
function battingHelmet(m) {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.124, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.52), m);
  shell.scale.set(0.96, 0.98, 1.1); shell.position.y = 0.112; shell.castShadow = true; g.add(shell);
  // flared rim around the back and sides
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.012, 10, 48, Math.PI * 1.3), m);
  rim.rotation.set(Math.PI / 2, 0, Math.PI * 0.85); rim.scale.set(0.98, 1.12, 1); rim.position.y = 0.088; g.add(rim);
  // ear flap (pitcher side = figure's left, +x): rounded slab hugging the jaw
  const fs = new THREE.Shape(); fs.moveTo(0.05, 0.05); fs.quadraticCurveTo(0.075, -0.01, 0.045, -0.07); fs.quadraticCurveTo(0.0, -0.1, -0.045, -0.06); fs.quadraticCurveTo(-0.065, 0.0, -0.05, 0.05); fs.closePath();
  const flap = new THREE.Mesh(new THREE.ExtrudeGeometry(fs, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 4, curveSegments: 24 }), m);
  flap.rotation.y = Math.PI / 2; flap.position.set(0.105, 0.075, 0.0); flap.castShadow = true; g.add(flap);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.012, 16), new THREE.MeshStandardMaterial({ color: '#0b0d10' })); hole.rotation.y = Math.PI / 2; hole.position.set(0.127, 0.085, -0.005); g.add(hole);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.112, 0.012, 32, 1, false, -Math.PI * 0.32, Math.PI * 0.64), m);
  brim.scale.set(0.95, 1, 1.35); brim.position.set(0, 0.112, 0.03); brim.rotation.x = 0.1; g.add(brim);
  return g;
}

// Catcher's hockey-style helmet, seen mostly from behind: a painted glossy shell with moulded ridges and vents, a dark
// back plate held on by straps, and the mask frame at the front.
function catchersHelmet() {
  const g = new THREE.Group(), W = 1024, H = 512;
  const cv = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
  const [pc, p] = cv(), [bc, b] = cv();
  const U = 0.75 * W; // middle of the back
  p.fillStyle = '#17595c'; p.fillRect(0, 0, W, H); b.fillStyle = '#808080'; b.fillRect(0, 0, W, H);
  const shape = (g2, pts, fill) => { g2.fillStyle = fill; g2.beginPath(); pts.forEach(([x, y], i) => (i ? g2.lineTo(U + x, y) : g2.moveTo(U + x, y))); g2.closePath(); g2.fill(); };
  const both = (pts, fill, h) => { for (const s of [1, -1]) { shape(p, pts.map(([x, y]) => [x * s, y]), fill); if (h) shape(b, pts.map(([x, y]) => [x * s, y]), h); } };
  // side flashes and centre stripe
  both([[70, 130], [260, 205], [260, 270], [110, 205], [96, 330], [58, 330]], '#0f3638', '#8c8c8c');
  both([[70, 118], [260, 193], [260, 203], [70, 129]], '#fdb913');
  shape(p, [[-46, 0], [46, 0], [30, 250], [-30, 250]], '#0f3638'); shape(b, [[-50, 0], [50, 0], [33, 252], [-33, 252]], '#b4b4b4');
  shape(p, [[-30, 0], [30, 0], [15, 246], [-15, 246]], '#fdb913');
  // back plate
  const plate = [[-104, 262], [-78, 240], [78, 240], [104, 262], [96, 400], [60, 432], [-60, 432], [-96, 400]];
  shape(b, plate.map(([x, y]) => [x * 1.07, 336 + (y - 336) * 1.07]), '#303030'); shape(p, plate.map(([x, y]) => [x * 1.05, 336 + (y - 336) * 1.05]), '#071719');
  shape(p, plate, '#1d2327'); shape(b, plate, '#c8c8c8');
  p.fillStyle = '#e9e4d6'; p.font = '900 92px "Arial Black", Arial, sans-serif'; p.textAlign = 'center'; p.textBaseline = 'middle'; p.save(); p.translate(U, 330); p.scale(-1, 1); p.scale(-1, 1); p.fillText('8', 0, 0); p.restore();
  // vents
  for (const s of [-1, 1]) for (const [x, y, w, h] of [[130, 150, 16, 46], [168, 172, 14, 40], [66, 290, 12, 40], [66, 350, 12, 34]]) {
    for (const [q, f] of [[p, '#04090a'], [b, '#101010']]) { q.fillStyle = f; q.beginPath(); q.ellipse(U + s * x, y + h / 2, w / 2, h / 2, s * -0.25, 0, 7); q.fill(); }
  }
  // straps running round to the mask
  for (const y of [292, 372]) for (const s of [-1, 1]) { p.fillStyle = '#0b0d0f'; b.fillStyle = '#d8d8d8'; for (const q of [p, b]) q.fillRect(s > 0 ? U + 96 : U - 96 - 150, y, 150, 20); }
  const map = new THREE.CanvasTexture(pc); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bc); bump.anisotropy = 4;
  const shellMat = new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.36, metalness: 0.05, clearcoat: 0.9, clearcoatRoughness: 0.12, side: THREE.DoubleSide });
  const geo = new THREE.SphereGeometry(1, 72, 48, 0, Math.PI * 2, 0, Math.PI * 0.8), q = geo.attributes.position;
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), y = q.getY(i), z = q.getZ(i);
    const low = Math.max(0, -y); // tucks in toward the neck, more so at the back
    q.setXYZ(i, x * 0.132 * (1 - low * 0.22), y * (y > 0 ? 0.142 : 0.15) + 0.095, z * (z < 0 ? 0.158 : 0.135) * (1 - low * (z < 0 ? 0.3 : 0.1)));
  }
  geo.computeVertexNormals();
  // smooth the vertical seam where the sphere wraps
  const nn = geo.attributes.normal; for (let r = 0; r <= 48; r++) { const i = r * 73, j = i + 72, x = nn.getX(i) + nn.getX(j), y = nn.getY(i) + nn.getY(j), z = nn.getZ(i) + nn.getZ(j), l = Math.hypot(x, y, z) || 1; nn.setXYZ(i, x / l, y / l, z / l); nn.setXYZ(j, x / l, y / l, z / l); }
  const shell = new THREE.Mesh(geo, shellMat); shell.castShadow = true; g.add(shell);
  // mask frame: side bars and chin bar visible beyond the shell
  const cage = new THREE.MeshStandardMaterial({ color: '#3a4046', metalness: 0.75, roughness: 0.35 });
  for (const y of [0.115, 0.075, 0.035, -0.005]) { const bar = new THREE.Mesh(new THREE.TorusGeometry(0.129 * Math.sqrt(1 - ((y - 0.095) / 0.15) ** 2) * (1 - Math.max(0, 0.095 - y) * 1.47), 0.0055, 6, 28, Math.PI), cage); bar.rotation.x = Math.PI / 2; bar.scale.set(1, 1.35, 1); bar.position.set(0, y, 0.0); g.add(bar); }
  const chin = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 8, 24, Math.PI), cage); chin.rotation.set(Math.PI / 2, 0, 0); chin.position.set(0, -0.035, 0.1); g.add(chin);
  return g;
}

// A real-looking maple bat: knob, thin handle, long taper, cupped end, grip tape and wood grain.
function makeBat() {
  const g = new THREE.Group();
  const c = document.createElement('canvas'); c.width = 64; c.height = 512;
  const x = c.getContext('2d'); x.fillStyle = '#d8ae78'; x.fillRect(0, 0, 64, 512);
  for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(${120 + Math.random() * 40},${70 + Math.random() * 30},30,${0.1 + Math.random() * 0.18})`; x.lineWidth = 1 + Math.random() * 2; const px = Math.random() * 64; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + 6, 170, px - 6, 340, px + 3, 512); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const wood = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const prof = [[0, -0.115], [0.02, -0.112], [0.024, -0.1], [0.016, -0.092], [0.0125, -0.08], [0.0125, 0.2], [0.014, 0.28], [0.02, 0.38], [0.027, 0.48], [0.032, 0.58], [0.0335, 0.7], [0.0335, 0.745], [0.03, 0.752], [0.022, 0.75], [0.0, 0.742]];
  const barrel = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 32), wood);
  barrel.castShadow = true; g.add(barrel);
  const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.0138, 0.0138, 0.17, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#16181b', roughness: 0.85 }));
  tape.position.y = -0.0; g.add(tape);
  return g;
}

// A smooth tube swept along a curve through the joints, rebuilt as the pose changes.
// One continuous mesh per limb means no visible seams or ball-shaped joints.
class Sweep {
  constructor(mat, radius, t0 = 0, t1 = 1, segs = 28, radial = 18) {
    this.radius = radius; this.t0 = t0; this.t1 = t1; this.segs = segs; this.radial = radial;
    const n = (segs + 1) * (radial + 1);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.nrm = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nrm);
    const uv = new Float32Array(n * 2), idx = [];
    for (let i = 0; i <= segs; i++) for (let j = 0; j <= radial; j++) { const k = i * (radial + 1) + j; uv[k * 2] = j / radial * 2; uv[k * 2 + 1] = i / segs * 3; }
    for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }
  update(curve, up) {
    const { segs, radial } = this;
    const p = new THREE.Vector3(), tan = new THREE.Vector3(), nA = new THREE.Vector3(), bA = new THREE.Vector3(), d = new THREE.Vector3();
    let prevN = null;
    for (let i = 0; i <= segs; i++) {
      const t = this.t0 + (this.t1 - this.t0) * (i / segs);
      curve.getPointAt(t, p); curve.getTangentAt(t, tan);
      // parallel-transport style frame seeded from the limb's "up" (keeps the tube from twisting)
      if (!prevN) nA.copy(up).sub(d.copy(tan).multiplyScalar(up.dot(tan))).normalize();
      else nA.copy(prevN).sub(d.copy(tan).multiplyScalar(prevN.dot(tan))).normalize();
      prevN = nA.clone();
      bA.crossVectors(tan, nA).normalize();
      const r = this.radius(t);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        d.set(nA.x * ca + bA.x * sa, nA.y * ca + bA.y * sa, nA.z * ca + bA.z * sa);
        const k = i * (radial + 1) + j;
        this.pos.setXYZ(k, p.x + d.x * r, p.y + d.y * r, p.z + d.z * r);
        this.nrm.setXYZ(k, d.x, d.y, d.z);
      }
    }
    this.pos.needsUpdate = true; this.nrm.needsUpdate = true;
    this.geo.computeBoundingSphere();
  }
}
const smooth = (a, b, t) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
const legR = (t) => {
  if (t < 0.5) { const u = t / 0.5; return lerp(0.09, 0.06, u) + 0.009 * Math.sin(Math.PI * Math.min(1, u * 1.2)); }
  const u = (t - 0.5) / 0.5;
  return lerp(0.06, 0.038, smooth(0.15, 1, u)) + 0.006 * Math.exp(-((u - 0.28) ** 2) / 0.02);
};
const armR = (t) => {
  if (t < 0.52) { const u = t / 0.52; return lerp(0.06, 0.043, u) + 0.006 * Math.exp(-((u - 0.45) ** 2) / 0.05); }
  const u = (t - 0.52) / 0.48;
  return lerp(0.043, 0.03, smooth(0.25, 1, u)) + 0.005 * Math.exp(-((u - 0.2) ** 2) / 0.02);
};

// Smooth tapered limb segment hanging down (-y) from its joint. profile: [[radius, y], ...] with y <= 0
function lathe(profile, m, { sx = 1, sz = 1, seg = 28 } = {}) {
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
  const n = 10;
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
  constructor(opts) {
    const { jersey, pants, trim, sleeve = null, sock = null, skin = '#c58c64', cap, helmet = false, scale = 1, number = null, gloves = null, shoe = '#141414' } = opts;
    this.opts = opts;
    this.armA = 0.3; this.armB = 0.3;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.body.scale.setScalar(scale);
    const J = (this.j = {});
    this.sweeps = [];
    const mJ = cloth(jersey, 0.84), mP = cloth(pants, 0.86), mT = mat(trim, 0.6), mS = mat(skin, 0.5);
    const mSl = cloth(sleeve || trim, 0.7), mSock = cloth(sock || trim, 0.78), mC = helmet ? gloss(cap) : cloth(cap, 0.75);
    const mShoe = mat(shoe, 0.45), mHair = mat('#1e1812', 0.9);
    const mHand = gloves ? mat(gloves, 0.6) : mS;

    J.hips = new THREE.Group(); J.hips.position.y = 0.97; this.body.add(J.hips);
    // pelvis / seat of the pants: one rounded shape that sits inside the side profile,
    // with a gentle seat curve on the back only (nothing bulges out the front or below the crotch)
    const pelvis = lathe([[0, -0.108], [0.035, -0.104], [0.07, -0.088], [0.11, -0.055], [0.142, -0.018], [0.152, 0.03], [0.15, 0.09], [0, 0.096]], mP, { sx: 1.0, sz: 0.76, seg: 32 });
    J.hips.add(pelvis);
    // seat: one soft, slightly lifted curve across the back of the pants that blends into the thighs
    const seat = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 20), mP); seat.scale.set(1.28, 0.66, 0.8); seat.position.set(0, 0.008, -0.038); seat.castShadow = true; J.hips.add(seat);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.158, 0.045, 24), mat('#1b1b1d', 0.5)); belt.scale.z = 0.8; belt.position.y = 0.07; J.hips.add(belt);

    J.torso = new THREE.Group(); J.torso.position.y = 0.06; J.hips.add(J.torso);
    const chest = lathe([[0, -0.02], [0.13, 0], [0.132, 0.07], [0.145, 0.17], [0.168, 0.28], [0.182, 0.37], [0.184, 0.43], [0.165, 0.49], [0.115, 0.53], [0.06, 0.55], [0, 0.555]], mJ, { sx: 1.17, sz: 0.72, seg: 32 });
    const yoke = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 16), mJ); yoke.scale.set(2.45, 0.62, 1.12); yoke.position.y = 0.455; yoke.castShadow = true; J.torso.add(yoke);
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
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 24), mS); head.scale.set(0.9, 1.12, 1.0); head.position.y = 0.09; head.castShadow = true; J.headG.add(head);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 12), mS); jaw.scale.set(0.95, 0.75, 1.0); jaw.position.set(0, 0.025, 0.022); J.headG.add(jaw);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.042, 10), mS); nose.rotation.x = Math.PI / 2 + 0.25; nose.position.set(0, 0.07, 0.104); J.headG.add(nose);
    const mEye = mat('#1a1410', 0.3), mBrow = mat('#1e1812', 0.9);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), mS); ear.scale.set(0.45, 1, 0.75); ear.position.set(sx * 0.09, 0.085, -0.008); J.headG.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), mEye); eye.scale.set(1.2, 0.8, 0.6); eye.position.set(sx * 0.032, 0.092, 0.095); J.headG.add(eye);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.022, 4, 8), mBrow); brow.rotation.z = Math.PI / 2 + sx * 0.12; brow.position.set(sx * 0.033, 0.106, 0.095); J.headG.add(brow);
    }
    const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.026, 4, 8), mat('#5a2e22', 0.6)); mouth.rotation.z = Math.PI / 2; mouth.position.set(0, 0.036, 0.086); J.headG.add(mouth);
    // short hair on the back and sides only (the face stays clear), peeking out under the cap or helmet
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.104, 24, 14, Math.PI * 1.08, Math.PI * 0.84, Math.PI * 0.22, Math.PI * 0.42), mHair); hair.scale.set(0.93, 1.1, 1.02); hair.position.set(0, 0.093, -0.006); J.headG.add(hair);
    if (helmet === 'none') {
      // headgear added by the owner (catcher)
    } else if (helmet) {
      const hel = battingHelmet(mC); hel.position.y = 0.012; J.headG.add(hel); this.headgear = hel;
    } else {
      const capG = (this.headgear = new THREE.Group()); J.headG.add(capG);
      // six-panel crown: tall and a little boxy at the front, with stitched seams
      const cg = new THREE.SphereGeometry(1, 48, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), cp = cg.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), an = Math.atan2(x, z), seam = 1 - 0.012 * Math.pow(Math.abs(Math.cos(an * 3)), 24) * (1 - y * 0.6), fr = Math.max(0, z) * y * 0.16;
        cp.setXYZ(i, x * 0.107 * seam, Math.pow(y, 0.86) * 0.118 * (1 + fr * 0.5), z * 0.119 * seam + fr * 0.1);
      }
      cg.computeVertexNormals();
      const crown = new THREE.Mesh(cg, mC); crown.position.y = 0.108; crown.castShadow = true; capG.add(crown);
      // curved bill
      const bg = new THREE.CylinderGeometry(1, 1, 0.05, 32, 4, false, -Math.PI * 0.5, Math.PI), bp = bg.attributes.position;
      for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i); bp.setXYZ(i, x * 0.094, bp.getY(i) * 0.16 - x * x * 0.026 - Math.max(0, z) * 0.012, z * 0.098); }
      bg.computeVertexNormals();
      const bill = new THREE.Mesh(bg, cloth(opts.bill || cap, 0.7)); bill.position.set(0, 0.116, 0.093); bill.castShadow = true; capG.add(bill);
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), mC); button.position.y = 0.229; capG.add(button);
      const badge = new THREE.Mesh(new THREE.CircleGeometry(0.022, 20), mat('#fdb913', 0.7)); badge.position.set(0, 0.163, 0.123); badge.rotation.x = -0.28; if (cap !== '#151618') capG.add(badge);
    }
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1; // figure's left is +x
      const sh = (J['sh' + side] = new THREE.Group()); sh.position.set(sx * 0.2, 0.46, -0.005); J.torso.add(sh);
      const delt = new THREE.Mesh(new THREE.SphereGeometry(0.066, 24, 16), mJ); delt.scale.set(1, 1, 0.95); delt.position.y = -0.02; sh.add(delt);
      const el = (J['el' + side] = new THREE.Group()); el.position.y = -0.3; sh.add(el);
      // sleeve over undershirt, as one smooth swept arm
      const under = new Sweep(mSl, armR), sleeveTube = new Sweep(mJ, (t) => armR(t) + 0.008, 0, 0.27, 10);
      J.torso.add(under.mesh, sleeveTube.mesh);
      this.sweeps.push({ kind: 'arm', side, parts: [under, sleeveTube] });
      const hand = new THREE.Group(); hand.position.y = -0.27; el.add(hand);
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.048, 24, 16), mHand); palm.scale.set(0.82, 1.1, 0.55); palm.position.y = -0.03; palm.castShadow = true; hand.add(palm);
      const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.03, 6, 12), mHand); fingers.scale.set(1.25, 1, 0.75); fingers.position.set(0, -0.075, 0.012); fingers.rotation.x = 0.5; hand.add(fingers);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.035, 6, 10), mHand); thumb.position.set(sx * 0.034, -0.03, 0.02); thumb.rotation.z = sx * 0.6; hand.add(thumb);
      J['hand' + side] = hand;
      const hip = (J['hip' + side] = new THREE.Group()); hip.position.set(sx * 0.092, -0.03, 0); J.hips.add(hip);
      const kn = (J['kn' + side] = new THREE.Group()); kn.position.y = -0.44; hip.add(kn);
      // pant leg over sock, as one smooth swept leg
      const pantLeg = new Sweep(mP, (t) => legR(t) + (t > 0.62 ? 0.006 : 0.003), 0, 0.7, 26), sockTube = new Sweep(mSock, legR, 0.62, 1, 12);
      J.hips.add(pantLeg.mesh, sockTube.mesh);
      this.sweeps.push({ kind: 'leg', side, parts: [pantLeg, sockTube] });
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 14), mShoe); shoe.scale.set(0.8, 0.62, 2.0); shoe.position.set(0, -0.46, 0.055); shoe.castShadow = true; kn.add(shoe);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.25), mat('#e8e4da', 0.6)); sole.position.set(0, -0.488, 0.055); kn.add(sole);
    }
    this.joints = ['hips', 'torso', 'neck', 'shL', 'shR', 'elL', 'elR', 'hipL', 'hipR', 'knL', 'knR'];
    // the simple built-in body; hidden once the real athlete body is attached (headgear and number stay)
    const keep = new Set();
    if (this.headgear) this.headgear.traverse((o) => keep.add(o));
    if (this.numberMesh) keep.add(this.numberMesh);
    this.bodyMeshes = [];
    this.root.traverse((o) => { if (o.isMesh && !keep.has(o)) this.bodyMeshes.push(o); });
    FIGURES.add(this);
    if (athleteReady()) this.dress();
  }

  // Swap the simple body for the real rigged athlete (keeps this Figure as the animation rig).
  dress() {
    if (this.athlete || !athleteReady()) return;
    const o = this.opts;
    this.athlete = new AthleteSkin(this, { jersey: o.jersey, pants: o.pants, trim: o.trim, sleeve: o.sleeve || o.trim, sock: o.sock || o.trim, skin: o.skin || '#c58c64', gloves: o.gloves, shoe: o.shoe, number: o.number, name: o.name, numColor: o.numColor, numEdge: o.numEdge, harness: o.harness, strap: o.strap, pinstripes: o.pinstripes });
    for (const m of this.bodyMeshes) m.visible = false;
    if (this.headgear) { this.headgear.position.set(0, o.helmet === true ? 0.0 : -0.008, 0.006); this.headgear.scale.setScalar(o.helmet === true ? 1.02 : 1.0); }
    if (this.numberMesh) { this.numberMesh.visible = false; this.athlete.setNumber(o.number, o.name, this.flip || 1); }
    if (this.onDress) this.onDress();
    this.sync();
  }

  dispose() { FIGURES.delete(this); if (this.athlete) this.athlete.dispose(); }

  // new number / name; flip = -1 when the whole figure is mirrored, so the lettering still reads the right way
  setNumber(number, name, flip = 1) {
    this.opts.number = number; this.opts.name = name; this.flip = flip;
    if (this.numberMesh) this.numberMesh.scale.x = flip;
    if (this.athlete) this.athlete.setNumber(number, name, flip);
  }

  // pose: { joint: [rx, ry, rz], root: [x, y, z] }
  apply(pose) {
    for (const k of this.joints) {
      const r = pose[k] || [0, 0, 0];
      this.j[k].rotation.set(r[0], r[1], r[2]);
    }
    const p = pose.root || [0, 0, 0];
    this.body.position.set(p[0], p[1], p[2]);
    this.sync();
  }

  // Re-sweep arms and legs through the current joint positions
  sync() {
    if (this.athlete) { this.root.updateMatrixWorld(true); this.athlete.update(); return; }
    const J = this.j;
    this.root.updateMatrixWorld(true);
    const w = (obj, x, y, z) => obj.localToWorld(new THREE.Vector3(x, y, z));
    for (const s of this.sweeps) {
      const S = s.side;
      let pts, anchor, up;
      if (s.kind === 'leg') {
        anchor = J.hips;
        pts = [w(J['hip' + S], 0, 0.05, 0), w(J['hip' + S], 0, -0.22, 0.01), w(J['kn' + S], 0, 0, 0), w(J['kn' + S], 0, -0.22, -0.01), w(J['kn' + S], 0, -0.44, 0)];
        up = new THREE.Vector3(0, 0, 1).transformDirection(J['hip' + S].matrixWorld);
      } else {
        anchor = J.torso;
        pts = [w(J['sh' + S], 0, 0.01, 0), w(J['sh' + S], 0, -0.15, 0), w(J['el' + S], 0, 0, 0), w(J['el' + S], 0, -0.13, 0), w(J['el' + S], 0, -0.27, 0)];
        up = new THREE.Vector3(0, 0, 1).transformDirection(J['sh' + S].matrixWorld);
      }
      const inv = new THREE.Matrix4().copy(anchor.matrixWorld).invert();
      const local = pts.map((p) => p.applyMatrix4(inv));
      const upL = up.transformDirection(inv);
      const curve = new THREE.CatmullRomCurve3(local, false, 'centripetal');
      for (const part of s.parts) part.update(curve, upL);
    }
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

const HOME = { jersey: '#1f7376', pants: '#ece8dc', trim: '#fdb913', sleeve: '#12383b', sock: '#1d6f72', cap: '#1a6467', numColor: '#f6f2e8', numEdge: '#0f2d30', belt: '#12383b' };
const AWAY = { jersey: '#b9bdc2', pants: '#b9bdc2', trim: '#23305f', sleeve: '#1f2a55', sock: '#23305f', cap: '#1f2a55', numColor: '#23305f', numEdge: '#f2f1ec', belt: '#1b2347' };

export class Pitcher {
  constructor(scene, moundZ) {
    this.mirror = new THREE.Group(); scene.add(this.mirror);
    this.fig = new Figure({ ...HOME, skin: SKIN[1], number: 34, scale: 1.04 });
    this.fig.root.position.set(0, 0.254, moundZ + 0.1);
    this.mirror.add(this.fig.root);
    const glove = catchersMitt(); glove.scale.set(0.62, 0.74, 0.62); glove.position.set(0.0, -0.1, 0.0); glove.rotation.set(Math.PI, Math.PI * 0.5, 0); this.fig.j.handL.add(glove);
    this.reset();
  }
  setPitcher(p) { const f = p.hand === 'L' ? -1 : 1; this.mirror.scale.x = f; this.fig.setNumber(p.number ?? 34, p.name, f); }
  reset() { this.t = -1; this.fig.apply(P_SET); this.together(1); }
  start() { this.t = 0; }
  update(dt) {
    if (this.t < 0) { this.fig.apply(P_SET); this.together(1); return; }
    this.t += dt;
    this.fig.apply(sample(PITCH_TRACK, this.t));
    this.together(1 - THREE.MathUtils.smoothstep(this.t, 0.56, 0.84));
  }
  // ball hidden in the glove at the chest until the hands break
  together(k) {
    if (k <= 0) return;
    const J = this.fig.j, list = [J.shL, J.elL, J.shR, J.elR], was = this._was || (this._was = list.map(() => new THREE.Quaternion()));
    list.forEach((j, i) => was[i].copy(j.quaternion));
    armIK(J.shL, J.elL, V(0.055, 0.235, 0.27), V(1, -0.7, 0), this.fig.armA, this.fig.armB);
    armIK(J.shR, J.elR, V(-0.05, 0.215, 0.245), V(-1, -0.7, 0), this.fig.armA, this.fig.armB);
    list.forEach((j, i) => { const q = j.quaternion.clone(); j.quaternion.copy(was[i]).slerp(q, k); });
    this.fig.sync();
  }
}

// ---- Batter (right-handed stance on the third-base side; mirrored for lefties) ----
const B_STANCE = { hips: [0, 0, 0], torso: [0.3, -0.22, 0], neck: [-0.12, 1.45, 0], hipL: [-0.28, 0, 0.2], knL: [0.45, 0, 0], hipR: [-0.28, 0, -0.2], knR: [0.45, 0, 0], root: [0, -0.07, 0] };
const B_LOAD = { ...B_STANCE, torso: [0.3, -0.42, 0], hipL: [-0.6, 0, 0.12], knL: [0.95, 0, 0], root: [0, -0.04, -0.06] };
const B_STRIDE = { ...B_STANCE, torso: [0.28, -0.36, 0], hipL: [-0.35, 0, 0.34], knL: [0.3, 0, 0], hipR: [-0.15, 0, -0.25], knR: [0.55, 0, 0], root: [0, -0.1, 0.12] };
const B_TAKE = { ...B_STRIDE, torso: [0.22, -0.2, 0], neck: [-0.14, 1.3, 0] };
// swing: hips & torso fire toward the pitcher (+y rotation), back knee drives down
const B_CONTACT = { hips: [0, 0.75, 0], torso: [0.22, 0.65, 0.06], neck: [-0.12, 0.9, 0], hipL: [-0.42, 0, 0.36], knL: [0.12, 0, 0], hipR: [-0.1, 0, -0.3], knR: [0.85, 0, 0], root: [0, -0.13, 0.14] };
const B_FINISH = { hips: [0, 1.15, 0], torso: [0.1, 0.9, 0.12], neck: [-0.1, 0.6, 0], hipL: [-0.35, 0, 0.36], knL: [0.1, 0, 0], hipR: [0.05, 0, -0.3], knR: [1.05, 0, 0], root: [0, -0.12, 0.14] };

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

// A batting-gloved fist closed around the handle. Local frame: the bat runs along +y through the
// origin, the palm/wrist side is +z, the knuckles and wrapped fingers are on -z.
function battingFist(color) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.72 });
  const seam = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.82), roughness: 0.8 });
  // back of the hand / palm block that the handle passes through
  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.088, 0.062, 3, 0.017), m);
  palm.position.set(0.002, 0, 0.012); g.add(palm);
  // four fingers wrapped over the front of the handle, slightly staggered like a real grip
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0115, 0.03, 4, 10), i % 2 ? m : seam);
    f.rotation.z = Math.PI / 2;
    f.position.set(-0.002 + i * 0.0015, 0.031 - i * 0.0205, -0.02);
    g.add(f);
  }
  // thumb wrapping over the top of the fingers
  const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.03, 4, 10), m);
  th.rotation.set(0.5, 0, Math.PI / 2 - 0.35);
  th.position.set(0.016, 0.03, -0.006); g.add(th);
  // glove cuff at the wrist
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.03, 14), seam);
  cuff.rotation.x = Math.PI / 2; cuff.position.set(0, -0.004, 0.05); g.add(cuff);
  for (const o of g.children) o.castShadow = true;
  return g;
}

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
    if (this.fig) { this.holder.remove(this.fig.root); this.fig.dispose(); }
    const s = (b.height + 0.03) / 1.85;
    const skin = SKIN[(b.number * 7) % SKIN.length];
    this.fig = new Figure({ ...AWAY, skin, helmet: true, scale: s, number: b.number, name: b.name, gloves: '#f2f2f2' });
    this.fig.root.position.set(-0.98, 0, -0.22);
    this.fig.root.rotation.y = Math.PI / 2;
    this.holder.add(this.fig.root);
    // the model's own hands can't close around a bat convincingly, so hide them and use gloved fists
    this.fists = [battingFist('#f2f2f2'), battingFist('#f2f2f2')];
    for (const f of this.fists) { f.visible = false; this.fig.j.torso.add(f); }
    this.fig.onDress = () => {
      const A = this.fig.athlete; if (!A) return;
      for (const sd of ['r', 'l']) A.bones['hand_' + sd].scale.setScalar(0.001);
      for (const f of this.fists) f.visible = true;
    };
    if (this.fig.athlete) this.fig.onDress();
    const bat = makeBat();
    this.bat = bat;
    this.fig.j.torso.add(bat);
    this.fig.apply(B_STANCE);
    this.pose(H_STANCE, D_STANCE);
  }
  pose(hand, dir) {
    const J = this.fig.j;
    // Grip points on the bat: top hand at `hand`, bottom hand stacked right under it along the bat.
    const gTop = this._gTop || (this._gTop = new THREE.Vector3()), gBot = this._gBot || (this._gBot = new THREE.Vector3());
    gTop.copy(hand); gBot.copy(hand).addScaledVector(dir, -0.09);
    const A = this.fig.athlete;
    if (!A) {
      armIK(J.shR, J.elR, gTop, V(-0.6, -1.0, -0.6), this.fig.armA, this.fig.armB);
      armIK(J.shL, J.elL, gBot, V(0.3, -1.0, 0.5), this.fig.armA, this.fig.armB);
      this.fig.sync();
      this.bat.position.copy(gTop).add(V(0, -0.03, 0));
      this.bat.quaternion.setFromUnitVectors(UP, dir);
      return;
    }
    // Each wrist sits a fist's depth off the bat, on the side facing its own shoulder; two passes
    // let that side settle as the arm moves.
    const WR = 0.05;
    const side = (from, g, out) => { out.copy(from).sub(g); out.addScaledVector(dir, -out.dot(dir)); return out.normalize(); };
    const nR = side(J.shR.position, gTop, this._nR || (this._nR = new THREE.Vector3()));
    const nL = side(J.shL.position, gBot, this._nL || (this._nL = new THREE.Vector3()));
    const tR = this._tR || (this._tR = new THREE.Vector3()), tL = this._tL || (this._tL = new THREE.Vector3());
    const w = new THREE.Vector3();
    for (let i = 0; i < 2; i++) {
      tR.copy(gTop).addScaledVector(nR, WR); tL.copy(gBot).addScaledVector(nL, WR);
      armIK(J.shR, J.elR, tR, V(-0.6, -1.0, -0.6), this.fig.armA, this.fig.armB);
      armIK(J.shL, J.elL, tL, V(0.3, -1.0, 0.5), this.fig.armA, this.fig.armB);
      this.fig.sync();
      side(J.torso.worldToLocal(A.bones.hand_r.getWorldPosition(w)), gTop, nR);
      side(J.torso.worldToLocal(A.bones.hand_l.getWorldPosition(w)), gBot, nL);
    }
    this.bat.quaternion.setFromUnitVectors(UP, dir);
    this.bat.position.copy(gTop).add(gBot).multiplyScalar(0.5);
    // fists: +y along the bat, +z toward the wrist
    const m = this._m || (this._m = new THREE.Matrix4()), x = new THREE.Vector3();
    for (const [f, g, n] of [[this.fists[0], gTop, nR], [this.fists[1], gBot, nL]]) {
      x.crossVectors(dir, n).normalize();
      m.makeBasis(x, dir, n);
      f.quaternion.setFromRotationMatrix(m);
      f.position.copy(g);
    }
  }
  setBatter(b) {
    this.mirror.scale.x = b.hand === 'L' ? -1 : 1;
    this.build(b);
    this.fig.setNumber(b.number, b.name, b.hand === 'L' ? -1 : 1);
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
  // Back of a left-handed catcher's mitt as seen by the ump (local +z faces the ump):
  // a tall rounded finger section, a separate thumb lobe on the right joined by a laced web,
  // a thick rolled heel, and the wrist opening on the back where the forearm goes in.
  const g = new THREE.Group();
  const leather = new THREE.MeshStandardMaterial({ map: leatherTexture(), roughness: 0.46, metalness: 0.02, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: '#4a2410', roughness: 0.55 });
  const laceMat = new THREE.MeshStandardMaterial({ map: laceTexture(), roughness: 0.5 });
  const shapeOf = (pts) => {
    const v = pts.map(([x, y]) => new THREE.Vector2(x, y));
    const sh = new THREE.Shape(); sh.moveTo(v[0].x, v[0].y); sh.splineThru([...v.slice(1), v[0]]);
    return sh;
  };
  // a padded leather lobe: a smooth pillow that follows the outline (front flatter, back domed)
  const lobe = (sh, cx, cy, front, back, stalls = 0) => {
    const N = 72, M = 16;
    const ring = sh.getSpacedPoints(N).slice(0, N);
    const verts = [], uvs = [], idx = [];
    for (let j = 0; j <= M; j++) {
      const th = (j / M) * Math.PI;          // 0 = front center, PI = back center
      const rad = Math.pow(Math.sin(th), 0.45); // full edges, gently rounded
      const c = Math.cos(th);
      for (let i = 0; i < N; i++) {
        const p = ring[i];
        const x = cx + (p.x - cx) * rad, y = cy + (p.y - cy) * rad;
        let z = c > 0 ? -c * front : -c * back;
        if (stalls && c < 0) z += -c * stalls * (0.5 + 0.5 * Math.cos((2 * Math.PI * (x + 0.075)) / 0.066)) * THREE.MathUtils.smoothstep(y, -0.06, 0.02);
        verts.push(x, y, z); uvs.push(x / 0.4 + 0.5, y / 0.4 + 0.5);
      }
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const a = j * N + i, b = j * N + ((i + 1) % N), c2 = (j + 1) * N + i, d = (j + 1) * N + ((i + 1) % N);
      idx.push(a, c2, b, b, c2, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // the outline winding decides which way faces point; render both sides to be safe
    return new THREE.Mesh(geo, leather);
  };
  const rim = (sh, scale, r, z) => {
    const pts = sh.getSpacedPoints(70).map((p) => new THREE.Vector3(p.x * scale, p.y * scale, z));
    return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 110, r, 6, true), laceMat);
  };
  // finger section: taller than wide, rounded top leaning toward the thumb
  const fingers = shapeOf([
    [-0.11, -0.13], [-0.158, -0.07], [-0.172, 0.01], [-0.165, 0.09], [-0.132, 0.152], [-0.072, 0.188], [-0.005, 0.19],
    [0.05, 0.165], [0.083, 0.115], [0.098, 0.05], [0.096, -0.03], [0.078, -0.1], [0.035, -0.14], [-0.04, -0.15],
  ]);
  g.add(lobe(fingers, -0.035, 0.03, 0.035, 0.075, 0.012));
  g.add(rim(fingers, 1.01, 0.01, -0.005));
  // thumb lobe, lower and set a little forward
  const thumb = shapeOf([
    [0.07, -0.135], [0.125, -0.158], [0.172, -0.13], [0.198, -0.065], [0.2, 0.0], [0.183, 0.048], [0.15, 0.066],
    [0.118, 0.045], [0.1, -0.01], [0.088, -0.08],
  ]);
  const th = lobe(thumb, 0.148, -0.05, 0.03, 0.06); th.position.z = -0.008; g.add(th);
  g.add(rim(thumb, 1.0, 0.009, -0.012));
  // laced web filling the notch between thumb and fingers
  const web = shapeOf([[0.075, 0.135], [0.118, 0.098], [0.162, 0.06], [0.128, 0.02], [0.1, 0.03], [0.086, 0.07]]);
  const wg = new THREE.ExtrudeGeometry(web, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2 });
  const wm = new THREE.Mesh(wg, dark); wm.position.z = -0.045; g.add(wm);
  for (let i = 0; i < 4; i++) {
    const t = i / 3, a = new THREE.Vector3(0.082 + t * 0.03, 0.128 - t * 0.09, 0.0), b = new THREE.Vector3(0.12 + t * 0.042, 0.1 - t * 0.075, 0.0);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 2, 0.006, 5, false), laceMat));
  }
  // thick rolled heel along the bottom
  const heel = new THREE.CatmullRomCurve3([V(-0.12, -0.12, 0.0), V(-0.05, -0.152, 0.01), V(0.04, -0.152, 0.012), V(0.12, -0.15, 0.005), V(0.175, -0.125, -0.005)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(heel, 40, 0.026, 12, false), leather));
  // wrist opening on the back (the forearm disappears into it) with the strap above
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.05, 28), new THREE.MeshStandardMaterial({ color: '#160a04', roughness: 0.9 }));
  hole.scale.set(1.15, 0.62, 1); hole.position.set(0.01, -0.1, 0.069); g.add(hole);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.032, 0.022), dark);
  strap.position.set(0.01, -0.052, 0.07); strap.rotation.z = -0.06; g.add(strap);
  const snap = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 10).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#c9a27a', metalness: 0.4, roughness: 0.4 }));
  snap.position.set(-0.05, -0.05, 0.084); g.add(snap);
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

// ---- Catcher: crouched, faces the pitcher (-z). Left arm follows the mitt. ----
export class Catcher {
  constructor(scene) {
    this.scene = scene;
    this.fig = new Figure({ ...HOME, harness: true, skin: SKIN[0], helmet: 'none', scale: 1.0, number: 8 });
    this.fig.root.position.set(0, 0, 0.98);
    this.fig.root.rotation.y = Math.PI;
    scene.add(this.fig.root);
    this.crouch = { hips: [0.2, 0, 0], torso: [0.42, 0, 0], neck: [-0.4, 0, 0], hipL: [-1.55, 0.25, 0.5], knL: [2.3, 0, 0], hipR: [-1.55, -0.25, -0.5], knR: [2.3, 0, 0], shR: [-0.3, 0, 0.5], elR: [-1.6, 0, 0], root: [0, -0.74, 0] };
    this.fig.apply(this.crouch);
    // gear
    const gear = mat('#1d6f72', 0.4), dark = mat('#1a1d21', 0.35, { metalness: 0.2 });
    const J = this.fig.j;
    const pad = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.4, 0.08, 4, 0.035), gear); pad.position.set(0, 0.2, 0.15); J.torso.add(pad);
    for (let i = 0; i < 4; i++) { const rib = new THREE.Mesh(new RoundedBoxGeometry(0.29 - i * 0.015, 0.075, 0.03, 3, 0.012), mat(i % 2 ? '#12383b' : '#1d6f72', 0.45)); rib.position.set(0, 0.35 - i * 0.095, 0.195); J.torso.add(rib); }
    void dark;
    const helm = catchersHelmet(); helm.position.y = 0.0; J.headG.add(helm);
    for (const k of ['knL', 'knR']) {
      const guard = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.3, 4, 10), gear); guard.position.set(0, -0.2, 0.04); J[k].add(guard);
    }
    // glove hand lives inside the mitt: hide it (simple body now, real body once it loads)
    J.handL.visible = false;
    this.fig.onDress = () => { const h = this.fig.athlete && this.fig.athlete.bones.hand_l; if (h) h.scale.setScalar(0.001); };
    if (this.fig.athlete) this.fig.onDress();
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
  // pitch framing: after the catch, slide the mitt (and ball) by a small offset and hold it there
  frame(dx, dy) { this.target.x += dx; this.target.y += dy; this.speed = 11; }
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
    // the wrist sits in the opening on the back of the mitt, so the forearm goes into the glove
    this.mitt.updateMatrixWorld(true);
    this.local.set(0.01, -0.1, 0.02); this.mitt.localToWorld(this.local);
    // if the mitt is out of arm's reach (wide or high pitches), the catcher scoots forward toward it
    // (away from the ump, so he doesn't block the view) and leans a little that way. If it's still too
    // far, the mitt stops at the end of his arm, so the glove never floats free of the hand.
    const sh = this.fig.j.shL.getWorldPosition(this._sh || (this._sh = new THREE.Vector3()));
    const reach = (this.fig.armA + this.fig.armB) * 0.96;
    const v = this.local.clone().sub(sh);
    if (v.length() > reach) {
      const side2 = v.x * v.x + v.y * v.y;
      let fwd = side2 < reach * reach ? v.z + Math.sqrt(reach * reach - side2) : v.z; // world z (negative = toward the pitcher)
      fwd = Math.max(fwd, -0.3);
      v.z -= fwd;
      let move = new THREE.Vector3(0, 0, fwd);
      const gap = v.length() - reach;
      if (gap > 0) {
        const lean = v.clone().normalize().multiplyScalar(gap);
        lean.x = THREE.MathUtils.clamp(lean.x, -0.1, 0.1); lean.y = THREE.MathUtils.clamp(lean.y, -0.05, 0.12); lean.z = 0;
        move.add(lean); v.sub(lean);
      }
      // root is turned to face the pitcher, so world x and z are mirrored in body space
      this.fig.body.position.x -= move.x; this.fig.body.position.y += move.y; this.fig.body.position.z -= move.z;
      this.fig.root.updateMatrixWorld(true);
      sh.add(move);
      const left = v.length() - reach;
      if (left > 0) {
        // pull the mitt (and the wrist point) back to the end of the arm
        const back = v.normalize().multiplyScalar(-left);
        this.mitt.position.add(back); this.local.add(back);
        this.mitt.updateMatrixWorld(true);
      }
      this.shortBy = Math.max(0, left);
    } else this.shortBy = 0;
    J.torso.worldToLocal(this.local);
    armIK(J.shL, J.elL, this.local, V(1, -0.6, -0.2), this.fig.armA, this.fig.armB);
    this.fig.sync();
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
