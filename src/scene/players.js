import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ease, lerp, chooser, pickFrom, play, gait, stepRate, turnTo } from './motion.js?v=20261223d';
import { cleat } from './cleats.js?v=20261223d';
import { AthleteSkin, athleteReady } from './athlete.js?v=20261223d';

// Every Figure made so far; they get a real body once the athlete model has loaded.
const FIGURES = new Set();
export function dressAll() { for (const f of FIGURES) f.dress(); }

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

// What a player looks like: build, hair, beard, sleeves, pants. Worked out from their name and number, so the same player
// looks the same on everyone's screen.
const BUILDS = [[[0, 0, 0], 3], [[0, 0.012, 0.006], 3], [[0.03, 0.014, 0.014], 2.4], [[0.062, 0.022, 0.02], 1.5], [[-0.004, -0.005, -0.006], 2]];
const HAIR = [['#15100d', 4], ['#2a1a10', 3], ['#4b2f1a', 2], ['#8a5f30', 1.1], ['#7a3417', 0.7], ['#b98d4e', 0.6]];
const BEARDS = [[[0, 0, 0, 0], 3], [[1, 1, 1, 0.34], 2.6], [[1, 1, 1, 0.92], 3], [[0, 1, 1, 0.9], 1.6], [[0, 0, 1, 0.95], 0.9], [[1, 1, 0, 0.9], 0.6]];
const SLEEVES = [[[0.47, 0.47], 2.4], [[0.15, 0.15], 4], [[0.47, 0.15], 1.2], [[0.15, 0.47], 1.2], [[0.34, 0.34], 1]];
export function lookFor(player) {
  const r = chooser(`${player.name || 'player'}#${player.number}`), pale = r();
  const skin = SKIN[Math.floor(pale * SKIN.length)], dark = ['#8d5a3b', '#6b4430', '#9c6644', '#b37a55'].includes(skin);
  let hair = pickFrom(r, HAIR); if (dark) hair = r() < 0.75 ? '#15100d' : '#2a1a10';
  const sleeves = pickFrom(r, SLEEVES), bare = sleeves.map((q) => q < 0.4);
  return {
    skin, hair, bulk: pickFrom(r, BUILDS), beard: pickFrom(r, BEARDS), sleeves, bands: bare.map((b) => (b && r() < 0.45 ? 1 : 0)),
    longPants: r() < 0.58, mane: r() < 0.24 ? 1 : 0, eyeBlack: r() < 0.3, guard: r() < 0.55, girth: 0.985 + r() * 0.05,
  };
}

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
    this.athlete = new AthleteSkin(this, { jersey: o.jersey, pants: o.pants, trim: o.trim, sleeve: o.sleeve || o.trim, sock: o.sock || o.trim, skin: o.skin || '#c58c64', gloves: o.gloves, shoe: o.shoe, number: o.number, name: o.name, numColor: o.numColor, numEdge: o.numEdge, harness: o.harness, strap: o.strap, pinstripes: o.pinstripes, belt: o.belt, hair: o.hair, bulk: o.bulk, beard: o.beard, sleeves: o.sleeves, bands: o.bands, longPants: o.longPants, mane: o.mane, eyeBlack: o.eyeBlack, cleats: o.cleats });
    if (o.cleats) for (const sd of ['L', 'R']) { const c = cleat({ ...o.cleats, side: sd === 'L' ? 1 : -1 }); c.position.y = this.athlete.shin; this.j['kn' + sd].add(c); }
    if (o.girth) { this.body.scale.x *= o.girth; this.body.scale.z *= o.girth; o.girth = 0; }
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
const P_STRIDE = { hips: [0, -0.9, 0], torso: [0.05, -0.5, 0], neck: [0, 1.2, 0], shL: [-0.5, 0, 1.25], elL: [-0.55, 0, 0], shR: [0.1, 0, -1.0], elR: [-0.9, 0, 0], hipL: [-0.95, 0.2, 0.25], knL: [0.55, 0, 0], hipR: [0.35, 0, -0.1], knR: [0.7, 0, 0], root: [0.0, -0.16, 0.55] };
const P_RELEASE = { hips: [0, 0.1, 0], torso: [0.55, 0.45, 0], neck: [-0.4, -0.2, 0], shL: [-0.6, 0, -0.5], elL: [-1.6, 0, 0], shR: [-2.4, 0.2, 0.35], elR: [-0.25, 0, 0], hipL: [-0.8, 0, 0.1], knL: [0.35, 0, 0], hipR: [0.6, 0, -0.1], knR: [1.0, 0, 0], root: [0, -0.24, 0.95] };
const P_FOLLOW = { hips: [0, 0.4, 0], torso: [0.85, 0.5, 0], neck: [-0.7, -0.3, 0], shL: [-0.3, 0, -0.6], elL: [-1.8, 0, 0], shR: [-0.95, 0.4, 0.55], elR: [-0.4, 0, 0], hipL: [-0.6, 0, 0.1], knL: [0.45, 0, 0], hipR: [1.1, 0, -0.1], knR: [1.4, 0, 0], root: [0, -0.3, 1.05] };
const P_RECOVER = { hips: [0, 0.1, 0], torso: [0.25, 0, 0], neck: [-0.15, 0, 0], shL: [-0.5, 0, -0.3], elL: [-1.4, 0, 0], shR: [-0.1, 0, 0.15], elR: [-0.3, 0, 0], hipL: [-0.3, 0, 0.1], knL: [0.4, 0, 0], hipR: [-0.1, 0, -0.1], knR: [0.4, 0, 0], root: [0, -0.06, 0.95] };

export const RELEASE_AT = 1.12; // seconds into the delivery
// arm laid back, elbow at shoulder height, just before it comes through
const cock = (from, to, o) => ({ ...Figure.blend(from, to, 0.45), shR: [-1.95, 0, -1.5], elR: [-1.55, 0, 0], shL: [-0.5, 0, 0.5], elL: [-1.5, 0, 0], ...o });
const P_COCK = cock(P_STRIDE, P_RELEASE);
const PITCH_TRACK = [[0, P_SET], [0.3, P_TURN], [0.62, P_LIFT], [0.9, P_STRIDE], [1.02, P_COCK], [RELEASE_AT, P_RELEASE], [1.4, P_FOLLOW], [2.3, P_RECOVER]];

const HOME = { jersey: '#1f7376', pants: '#ece8dc', trim: '#fdb913', sleeve: '#12383b', sock: '#1d6f72', cap: '#1a6467', numColor: '#f6f2e8', numEdge: '#0f2d30', belt: '#12383b' };
const AWAY = { jersey: '#b9bdc2', pants: '#b9bdc2', trim: '#23305f', sleeve: '#1f2a55', sock: '#23305f', cap: '#1f2a55', numColor: '#23305f', numEdge: '#f2f1ec', belt: '#1b2347' };

// Each pitcher has his own way of throwing, picked from his name so he throws the same way for everybody.
// Every delivery lets the ball go at RELEASE_AT, so reaction times never depend on who is pitching.
// slot: where the ball leaves the hand (metres across toward the throwing arm / up), hands: path of the glove and ball.
const edit = (p, o) => ({ ...p, ...o });
const DELIVERY = {
  classic: { slot: null, track: PITCH_TRACK },
  highKick: {
    slot: null,
    track: [[0, P_SET], [0.26, P_TURN], [0.46, edit(P_LIFT, { hipL: [-1.5, 0, 0.1], root: [0, 0.02, 0] })],
      [0.68, edit(P_LIFT, { hips: [0, -1.55, 0], torso: [-0.24, -0.15, 0.05], neck: [0.12, 1.4, 0], hipL: [-2.25, 0, 0.16], knL: [1.25, 0, 0], knR: [0.12, 0, 0], root: [0, 0.05, -0.05] })],
      [0.9, edit(P_STRIDE, { torso: [-0.02, -0.55, 0], hipL: [-1.15, 0.2, 0.25], knL: [0.35, 0, 0] })], [1.02, P_COCK], [RELEASE_AT, P_RELEASE], [1.4, P_FOLLOW], [2.3, P_RECOVER]],
  },
  sidearm: {
    slot: [0.92, 1.22],
    track: [[0, P_SET], [0.3, P_TURN], [0.6, edit(P_LIFT, { hipL: [-1.15, 0, 0.1], knL: [1.5, 0, 0], torso: [0.12, -0.2, 0] })],
      [0.9, edit(P_STRIDE, { torso: [0.32, -0.75, 0.12], shR: [0.35, 0, -0.95], elR: [-0.6, 0, 0], root: [0, -0.24, 0.6] })],
      [1.02, cock(P_STRIDE, P_RELEASE, { torso: [0.42, -0.1, 0.32], shR: [-1.5, 0, -1.35], elR: [-1.3, 0, 0], root: [0, -0.28, 0.8] })],
      [RELEASE_AT, edit(P_RELEASE, { torso: [0.5, 0.5, 0.42], neck: [-0.35, -0.3, -0.3], shR: [-1.45, 0.2, -0.9], elR: [-0.2, 0, 0], root: [0, -0.3, 0.95] })],
      [1.4, edit(P_FOLLOW, { torso: [0.7, 0.95, 0.15], shR: [-1.1, 0.6, 0.7], neck: [-0.55, -0.7, 0] })], [2.3, P_RECOVER]],
  },
  overhead: { // old-school windup: hands go up over the head before the kick
    slot: [0.4, 1.94], hands: [[0, 0.055, 0.235, 0.27], [0.34, 0.05, 0.72, 0.16], [0.6, 0.055, 0.3, 0.27]],
    track: [[0, P_SET], [0.3, edit(P_SET, { torso: [-0.12, 0, 0], neck: [0.1, 0, 0], hipL: [0.12, 0, 0.06], knL: [0.2, 0, 0], root: [0, 0, -0.06] })], [0.64, P_LIFT], [0.9, P_STRIDE], [1.02, P_COCK],
      [RELEASE_AT, edit(P_RELEASE, { torso: [0.5, 0.45, -0.24], neck: [-0.36, -0.2, 0.14] })], [1.4, edit(P_FOLLOW, { torso: [1.0, 0.45, -0.1], neck: [-0.85, -0.3, 0] })], [2.3, P_RECOVER]],
  },
  slideStep: { // quick to the plate: hardly any kick
    slot: null,
    track: [[0, edit(P_SET, { hips: [0, -1.1, 0], neck: [0.05, 1.15, 0] })], [0.52, edit(P_SET, { hips: [0, -1.15, 0], neck: [0.05, 1.2, 0], hipL: [-0.1, 0, 0.08], knL: [0.2, 0, 0], knR: [0.2, 0, 0], root: [0, -0.03, 0] })],
      [0.74, edit(P_LIFT, { hipL: [-0.75, 0, 0.12], knL: [0.95, 0, 0], knR: [0.4, 0, 0], root: [0, -0.06, 0.1] })], [0.92, P_STRIDE], [1.02, P_COCK], [RELEASE_AT, P_RELEASE], [1.4, P_FOLLOW], [2.3, P_RECOVER]],
  },
  twister: { // turns his back on the plate, then uncoils
    slot: null,
    track: [[0, P_SET], [0.28, P_TURN], [0.62, edit(P_LIFT, { hips: [0, -2.15, 0], torso: [0.02, -0.35, 0], neck: [0.1, 0.75, 0], hipL: [-1.7, 0.1, 0.1], knL: [1.6, 0, 0] })],
      [0.9, edit(P_STRIDE, { hips: [0, -1.05, 0], neck: [0, 1.35, 0] })], [1.02, P_COCK], [RELEASE_AT, P_RELEASE], [1.4, P_FOLLOW], [2.3, P_RECOVER]],
  },
};
const STYLES = [['classic', 2], ['highKick', 2], ['sidearm', 1.7], ['overhead', 1.5], ['slideStep', 1.2], ['twister', 1.4]];
const styleOf = (p) => pickFrom(chooser(`${p.name}~delivery`), STYLES);
// where this pitcher's hand lets the ball go; the pitch still crosses the plate in exactly the same place and time
export function releaseFor(pitcher, r) {
  const slot = pitcher && DELIVERY[styleOf(pitcher)].slot;
  return slot ? { x: Math.sign(r.x) * (slot[0] + (Math.abs(r.x) - 0.53) * 0.5), y: slot[1] + (r.y - 1.78) * 0.6, z: r.z } : r;
}
const P_CATCH = { torso: [0.12, 0, 0], neck: [-0.05, 0, 0], hipL: [-0.2, 0, 0.14], hipR: [-0.12, 0, -0.14], knL: [0.3, 0, 0], knR: [0.25, 0, 0], shR: [-0.35, 0, -0.1], elR: [-1.2, 0, 0], shL: [-0.7, 0, -0.25], elL: [-1.4, 0, 0], root: [0, -0.04, 0.55] };

const HOME_SHOES = { upper: '#15393c', accent: '#fdb913', sole: '#eeece6' };
const AWAY_SHOES = [{ upper: '#1b2447', accent: '#e9e7e0', sole: '#eeece6' }, { upper: '#e6e4de', accent: '#23305f', sole: '#f2f0ea' }, { upper: '#17191d', accent: '#8d97a8', sole: '#e8e6e0' }];

export const TEAMS = { HOME, AWAY };

export class Pitcher {
  constructor(scene, moundZ) {
    this.mirror = new THREE.Group(); scene.add(this.mirror);
    this.moundZ = moundZ;
    this.pose = P_SET;
    this.build({ name: '', number: 34 });
    this.reset(true);
  }
  build(p) {
    if (this.fig) { this.mirror.remove(this.fig.root); this.fig.dispose(); }
    this.key = `${p.name}#${p.number}`;
    this.style = DELIVERY[styleOf(p)];
    this.fig = new Figure({ ...HOME, ...lookFor(p), number: p.number, name: p.name, scale: 1.04, cleats: HOME_SHOES });
    this.fig.root.position.set(0, 0.254, this.moundZ + 0.1);
    this.mirror.add(this.fig.root);
    const glove = catchersMitt(); glove.scale.set(0.62, 0.74, 0.62); glove.position.set(0.0, -0.1, 0.0); glove.rotation.set(Math.PI, Math.PI * 0.5, 0); this.fig.j.handL.add(glove);
  }
  setPitcher(p) {
    if (this.key !== `${p.name}#${p.number}`) { this.build(p); this.reset(true); }
    const f = p.hand === 'L' ? -1 : 1; this.mirror.scale.x = f; this.fig.setNumber(p.number ?? 34, p.name, f);
  }
  // back to the rubber; walks there smoothly unless told to snap
  reset(snap) { this.t = -1; this.catchT = -1; this.from = this.pose; this.back = snap ? 1 : 0; this.close = snap ? 1 : 0; if (snap) this.show(this.style.track[0][1], 1); }
  start(release) { this.t = 0; this.catchT = -1; this.release = release || null; this.enter = this.back < 1 ? 1 - this.back : 0; }
  // glove up for the throw back from the catcher, which arrives in `seconds`
  receive(seconds) { this.catchT = 0; this.catchAt = seconds; this.from = this.pose; }
  gloveAt(out) { return this.fig.j.handL.localToWorld(out.set(0, -0.1, 0.03)); }
  handAt(out) { return this.fig.j.handR.localToWorld(out.set(0, -0.09, 0.02)); }
  show(pose, hands) { this.pose = pose; this.fig.apply(pose); this.together(hands); }
  update(dt, clock = 0) {
    if (this.t < 0) {
      this.back = Math.min(1, this.back + dt / 0.6);
      const k = ease(this.back), breathe = Math.sin(clock * 1.6) * 0.012, set = this.style.track[0][1];
      const p = k < 1 ? Figure.blend(this.from, set, k) : { ...set };
      p.torso = [p.torso[0] + breathe, p.torso[1], p.torso[2]];
      this.close = Math.max(this.close || 0, k); this.show(p, this.close);
      return;
    }
    this.t += dt;
    if (this.catchT >= 0) {
      this.catchT += dt;
      const k = ease(this.catchT / 0.55), up = ease((this.catchT - this.catchAt + 0.5) / 0.35) * (1 - ease((this.catchT - this.catchAt - 0.12) / 0.5));
      this.show(Figure.blend(this.from, P_CATCH, k), 0);
      if (up > 0) this.reach(up);
      this.close = 0;
      return;
    }
    let p = play(this.style.track, this.t);
    if (this.enter > 0 && this.t < 0.3) p = Figure.blend(this.from, p, 1 - this.enter * (1 - ease(this.t / 0.3)));
    this.show(p, 1 - THREE.MathUtils.smoothstep(this.t, 0.56, 0.84));
    this.close = this.t < 0.84 ? 1 : 0;
    this.snapToRelease();
  }
  reach(k) {
    const J = this.fig.j, a = J.shL.quaternion.clone(), b = J.elL.quaternion.clone();
    armIK(J.shL, J.elL, V(0.1, 0.42, 0.44), V(1, -0.8, 0), this.fig.armA, this.fig.armB);
    J.shL.quaternion.copy(a.slerp(J.shL.quaternion, k)); J.elL.quaternion.copy(b.slerp(J.elL.quaternion, k));
    this.fig.sync();
  }
  // the hand comes through exactly where the ball leaves it
  snapToRelease() {
    const t = this.t, k = this.release ? THREE.MathUtils.smoothstep(t, 1.035, RELEASE_AT - 0.008) * (1 - THREE.MathUtils.smoothstep(t, RELEASE_AT + 0.015, RELEASE_AT + 0.12)) : 0;
    if (k <= 0) return;
    const J = this.fig.j, w = V(this.release.x, this.release.y, this.release.z); // world space already includes the mirror
    J.torso.worldToLocal(w);
    const a = J.shR.quaternion.clone(), b = J.elR.quaternion.clone();
    armIK(J.shR, J.elR, w, V(-0.8, -0.35, -0.9), this.fig.armA, this.fig.armB + 0.09);
    J.shR.quaternion.copy(a.slerp(J.shR.quaternion, k)); J.elR.quaternion.copy(b.slerp(J.elR.quaternion, k));
    this.fig.sync();
  }
  // ball hidden in the glove at the chest until the hands break
  together(k) {
    if (k <= 0) return;
    const J = this.fig.j, list = [J.shL, J.elL, J.shR, J.elR], was = this._was || (this._was = list.map(() => new THREE.Quaternion()));
    list.forEach((j, i) => was[i].copy(j.quaternion));
    let h = [0.055, 0.235, 0.27];
    if (this.style.hands && this.t > 0) { const H = this.style.hands; let i = 0; while (i < H.length - 2 && this.t > H[i + 1][0]) i++; const u = ease((this.t - H[i][0]) / (H[i + 1][0] - H[i][0])); h = [1, 2, 3].map((c) => lerp(H[i][c], H[i + 1][c], u)); }
    armIK(J.shL, J.elL, V(h[0], h[1], h[2]), V(1, -0.7, 0), this.fig.armA, this.fig.armB);
    armIK(J.shR, J.elR, V(h[0] - 0.105, h[1] - 0.02, h[2] - 0.025), V(-1, -0.7, 0), this.fig.armA, this.fig.armB);
    list.forEach((j, i) => { const q = j.quaternion.clone(); j.quaternion.copy(was[i]).slerp(q, k); });
    this.fig.sync();
  }
}

// ---- Batter (right-handed stance on the third-base side; mirrored for lefties) ----
const B_STANCE = { hips: [0, 0, 0], torso: [0.3, -0.22, 0], neck: [-0.12, 1.45, 0], hipL: [-0.28, 0, 0.2], knL: [0.45, 0, 0], hipR: [-0.28, 0, -0.2], knR: [0.45, 0, 0], root: [0, -0.07, 0] };
const B_LOAD = { ...B_STANCE, torso: [0.3, -0.42, 0], hipL: [-0.6, 0, 0.12], knL: [0.95, 0, 0], root: [0, -0.04, -0.06] };
const B_STRIDE = { ...B_STANCE, torso: [0.28, -0.36, 0], hipL: [-0.35, 0, 0.34], knL: [0.3, 0, 0], hipR: [-0.15, 0, -0.25], knR: [0.55, 0, 0], root: [0, -0.1, 0.12] };
const B_TAKE = { ...B_STRIDE, torso: [0.22, -0.2, 0], neck: [-0.14, 1.3, 0] };

// hand targets (torso space) and bat tip directions
const H_STANCE = V(-0.14, 0.62, 0.17);
const H_LOAD = V(-0.2, 0.62, 0.1);
const D_STANCE = V(-0.45, 0.82, -0.36).normalize();
const D_LOAD = V(-0.55, 0.7, -0.45).normalize();
const UP = V(0, 1, 0);

// A batting-gloved fist closed around the handle. Local frame: the bat runs along +y through the
// origin, the palm/wrist side is +z, the knuckles and wrapped fingers are on -z.
let _gloveBump = null;
function gloveBump() {
  if (_gloveBump) return _gloveBump;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  for (let y = 4; y < 128; y += 8) for (let x = (y / 8) % 2 ? 4 : 8; x < 128; x += 8) { g.fillStyle = '#4a4a4a'; g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill(); } // breathing holes
  _gloveBump = new THREE.CanvasTexture(c); _gloveBump.wrapS = _gloveBump.wrapT = THREE.RepeatWrapping; _gloveBump.repeat.set(1.5, 1.5); return _gloveBump;
}
const kit = new Map(); // gear that looks the same on everyone is modelled once and shared
const shared = (key, make) => { if (!kit.has(key)) kit.set(key, make()); return kit.get(key).clone(); };
function battingFist(color, accent = '#23305f') {
  const g = new THREE.Group(), put = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, bumpMap: gloveBump(), bumpScale: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.65 });
  const grip = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.86), roughness: 0.8 });
  put(new RoundedBoxGeometry(0.052, 0.088, 0.056, 5, 0.021), m, 0.003, 0, 0.013); // the hand the handle passes through
  // four fingers, each curling right round the handle and back to the palm
  for (let i = 0; i < 4; i++) {
    const y = 0.0325 - i * 0.0212, k = [1, 1.05, 1.0, 0.88][i], R = 0.0245 * k;
    const pts = []; for (let q = 0; q <= 9; q++) { const a = 0.35 - (q / 9) * 4.1; pts.push(new THREE.Vector3(Math.cos(a) * R * 1.12 + 0.001, y - q * 0.0004, Math.sin(a) * R - 0.004)); }
    put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 26, 0.0108 * k, 10, false), i % 2 ? grip : m, 0, 0, 0);
    const kn = put(new RoundedBoxGeometry(0.017, 0.0165 * k, 0.023, 3, 0.006), dark, 0.0275, y, -0.006); kn.rotation.y = 0.32; // padded knuckles
  }
  // thumb wrapping over the first two fingers
  const th = new THREE.CatmullRomCurve3([[0.004, 0.030, 0.032], [-0.020, 0.036, 0.020], [-0.034, 0.030, -0.002], [-0.030, 0.021, -0.024], [-0.014, 0.017, -0.036]].map((p) => new THREE.Vector3(...p)));
  put(new THREE.TubeGeometry(th, 20, 0.0112, 10, false), m, 0, 0, 0); put(new THREE.SphereGeometry(0.0112, 12, 10), m, -0.014, 0.017, -0.036);
  // back-of-hand panel, wrist strap with its tab, and the open cuff
  put(new RoundedBoxGeometry(0.008, 0.052, 0.032, 3, 0.003), dark, 0.0285, -0.004, 0.022);
  const cuff = put(new THREE.CylinderGeometry(0.0285, 0.026, 0.034, 20), m, 0, -0.003, 0.052); cuff.rotation.x = Math.PI / 2;
  const strap = put(new THREE.CylinderGeometry(0.0295, 0.0295, 0.017, 20), dark, 0, -0.003, 0.055); strap.rotation.x = Math.PI / 2;
  return g;
}

// take = the pitch goes by; the tracks run on delivery time
const B_WATCH = [[0, B_STANCE], [0.55, B_STANCE], [0.95, B_LOAD], [1.25, B_STRIDE], [1.7, B_TAKE], [3, B_TAKE]];
const B_UP = { torso: [0.08, -0.1, 0], neck: [-0.05, 0.9, 0], hipL: [-0.08, 0, 0.12], knL: [0.1, 0, 0], hipR: [-0.08, 0, -0.12], knR: [0.1, 0, 0], root: [0, -0.015, 0.04] };
const B_SLUMP = { ...B_UP, torso: [0.2, -0.1, 0], neck: [0.62, 0.15, 0], root: [0, -0.03, 0.03] };
const B_GLARE = { ...B_UP, torso: [0.1, -0.5, 0], neck: [0.02, -0.82, 0] };
const B_SKY = { ...B_UP, torso: [-0.1, -0.05, 0], neck: [-0.62, 0.2, 0] };
const B_GLANCE = { ...B_TAKE, torso: [0.22, -0.45, 0], neck: [0.0, -0.75, 0] };
// bat hanging low after a strikeout, or on the shoulder while he stares at the umpire
const H_LOW = V(0.02, 0.1, 0.3), D_LOW = V(0.35, -0.86, 0.36).normalize();
const H_SHOULDER = V(-0.1, 0.42, 0.24), D_SHOULDER = V(-0.62, 0.62, -0.48).normalize();
const HOME_SPOT = V(-0.98, 0, -0.22);

// One hitter, from walking up to the plate to walking (or trotting) away. The stage makes a new one for every plate
// appearance and lets the last one finish leaving on his own.
export class Batter {
  constructor(scene, b = { hand: 'R', number: 22, height: 1.85, name: '' }, { enter = false } = {}) {
    this.scene = scene; this.b = b;
    this.mirror = new THREE.Group(); scene.add(this.mirror);
    this.f = b.hand === 'L' ? -1 : 1; this.mirror.scale.x = this.f;
    this.h = new THREE.Vector3();
    const r = chooser(`${b.name}~mood`); this.temper = pickFrom(r, [['slump', 3], ['glare', 3.2], ['sky', 2]]); this.glances = r() < 0.5; this.waggle = 0.7 + r() * 0.8;
    this.build(b);
    this.mode = 'stance'; this.t = -1; this.grip = 'two'; this.fade = 1; this.phase = 0; this.speed = 0;
    this.pos = this.fig.root.position; this.pos.copy(HOME_SPOT); this.yaw = Math.PI / 2;
    this.now = { P: B_STANCE, H: H_STANCE.clone(), D: D_STANCE.clone() };
    if (enter) { this.mode = 'enter'; this.t = 0; this.pos.add(V(-1.75, 0, 0.5)); this.yaw = 1.9; this.now.P = gait(0, 0); }
    this.update(0, 0);
  }
  build(b) {
    const s = (b.height + 0.03) / 1.85, look = lookFor(b);
    this.fig = new Figure({ ...AWAY, ...look, helmet: true, scale: s, number: b.number, name: b.name, gloves: '#f2f2f2', cleats: AWAY_SHOES[b.number % AWAY_SHOES.length] });
    this.mirror.add(this.fig.root);
    const J = this.fig.j;
    // the model's own hands can't close around a bat convincingly, so hide them and use gloved fists
    this.fists = [0, 1].map(() => shared('fist', () => battingFist('#f2f2f2', AWAY.trim)));
    for (const f of this.fists) { f.visible = false; J.torso.add(f); }
    if (look.guard) J.elL.add(shared('guard', elbowGuard));
    this.fig.onDress = () => {
      const A = this.fig.athlete; if (!A) return;
      for (const sd of ['r', 'l']) A.bones['hand_' + sd].scale.setScalar(0.001);
      for (const f of this.fists) f.visible = true;
    };
    if (this.fig.athlete) this.fig.onDress();
    this.bat = shared('bat', makeBat);
    J.torso.add(this.bat);
    this.fig.setNumber(b.number, b.name, this.f);
  }
  dispose() {
    this.scene.remove(this.mirror); this.fig.dispose();
    this.gone = true;
  }
  shift(fade = 0.35) { // start a new movement from wherever he is right now
    this.was = { P: this.now.P, H: this.now.H.clone(), D: this.now.D.clone() }; this.fade = 0; this.fadeT = fade;
  }
  setGrip(g) {
    if (g === this.grip) return;
    const J = this.fig.j; this.armWas = [J.shR, J.elR, J.shL, J.elL].map((j) => j.quaternion.clone()); this.armK = 0;
    if (this.grip === 'none') J.torso.add(this.bat);
    this.grip = g;
    if (g === 'none') { this.mirror.updateMatrixWorld(true); this.mirror.attach(this.bat); this.drop = { t: 0, p: this.bat.position.clone(), q: this.bat.quaternion.clone() }; }
  }
  // seconds into the delivery (used by the replay, whatever he was doing before)
  jump(t) {
    this.mode = 'pitch'; this.t = t; this.setGrip('two'); this.armK = 1; this.fade = 1; this.speed = 0;
    this.pos.copy(HOME_SPOT); this.yaw = Math.PI / 2;
  }
  start() { this.shift(0.3); if (this.mode !== 'pitch' && this.mode !== 'stance') { this.jump(0); this.fade = 1; } this.mode = 'pitch'; this.t = 0; }
  // what he makes of the call: 'strike', 'ball', 'k' (strikeout) or 'walk'
  react(kind) { if (this.mode === 'leave') return; this.mode = 'react'; this.kind = kind; this.t = 0; }
  // clear the box for the next hitter
  hurry() { if (this.mode === 'react' && this.kind === 'walk') this.setGrip('none'); if (this.mode !== 'leave') this.leave(); }
  leave() {
    const walk = this.kind === 'walk', f = this.f, b = 90 * 0.3048 * Math.SQRT1_2;
    this.mode = 'leave'; this.t = 0; this.shift(0.35); this.phase = 0;
    this.setGrip(walk ? 'none' : 'one');
    // first base in his own (possibly mirrored) space, or off toward the dugout
    this.path = walk ? (f > 0 ? [V(0.1, 0, -1.25), V(3.2, 0, -3.6), V(b, 0, -b)] : [V(-1.6, 0, -1.3), V(-b, 0, -b)]) : [V(-2.2, 0, -1.3), V(-14, 0, -6)];
    this.want = walk ? 4.6 : 1.55;
  }
  update(dt, clock = 0) {
    if (this.gone) return;
    if (this.t >= 0) this.t += dt;
    const t = this.t, T = this.tgt || (this.tgt = { P: B_STANCE, H: new THREE.Vector3(), D: new THREE.Vector3() });
    const w = Math.sin(clock * 2.1 * this.waggle) * 0.06;
    T.P = B_STANCE; T.H.copy(H_STANCE); T.D.copy(D_STANCE); T.D.x += w; T.D.z += w * 0.5;
    if (this.mode === 'enter') {
      const k = Math.min(1, t / 0.95), from = V(-2.73, 0, 0.28);
      const u = k < 0.8 ? k * 1.12 : 1 - (1 - k) * (1 - k) * 2.6;
      this.pos.lerpVectors(from, HOME_SPOT, Math.min(1, u)); this.yaw = lerp(1.86, Math.PI / 2, k);
      this.phase += dt * stepRate(1.9);
      const settle = ease((t - 0.7) / 0.5);
      T.P = Figure.blend(gait(this.phase, 0), B_STANCE, settle);
      T.H.lerpVectors(V(-0.02, 0.3, 0.3), H_STANCE, settle); T.D.copy(V(-0.35, 0.93, 0.1)).lerp(D_STANCE, settle);
      if (t > 1.25) { this.mode = 'stance'; this.t = -1; this.pos.copy(HOME_SPOT); this.yaw = Math.PI / 2; }
    } else if (this.mode === 'pitch') {
      const k = ease((t - 0.55) / 0.4), back = ease((t - 2.6) / 0.7);
      T.P = play(B_WATCH, t); if (back > 0) T.P = Figure.blend(T.P, B_STANCE, back);
      T.H.lerpVectors(H_STANCE, H_LOAD, k * (1 - back)); T.D.copy(D_STANCE).lerp(D_LOAD, k * (1 - back));
    } else if (this.mode === 'react') this.reacting(t, T);
    else if (this.mode === 'leave') this.leaving(dt, T);
    T.D.normalize();
    // ease from the last movement into this one
    const N = this.now;
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / this.fadeT); const k = ease(this.fade);
      N.P = Figure.blend(this.was.P, T.P, k); N.H.lerpVectors(this.was.H, T.H, k); N.D.copy(this.was.D).lerp(T.D, k).normalize();
    } else { N.P = T.P; N.H.copy(T.H); N.D.copy(T.D); }
    this.fig.root.rotation.y = this.yaw;
    this.fig.apply(N.P);
    if (this.grip === 'two') this.pose(N.H, N.D); else this.freeArms(dt);
    if (this.grip === 'none') this.dropBat(dt);
  }
  reacting(t, T) {
    const hold = (a, b) => { T.P = a; T.H.copy(H_LOAD); T.D.copy(D_LOAD); return b; };
    hold(B_TAKE);
    const to = (pose, H, D, k) => { T.P = Figure.blend(T.P, pose, k); T.H.lerp(H, k); T.D.lerp(D, k); };
    if (this.kind === 'k') {
      if (this.temper === 'glare') {
        to(B_GLARE, H_SHOULDER, D_SHOULDER, ease((t - 0.18) / 0.45));
        const shake = ease((t - 0.8) / 0.2) * (1 - ease((t - 1.7) / 0.2)); T.P.neck = [T.P.neck[0], T.P.neck[1] + Math.sin(t * 9) * 0.12 * shake, 0];
        to(B_SLUMP, H_LOW, D_LOW, ease((t - 2.0) / 0.5)); if (t > 2.6) this.leave();
      } else if (this.temper === 'sky') {
        to(B_SKY, H_SHOULDER, D_SHOULDER, ease((t - 0.2) / 0.5)); to(B_SLUMP, H_LOW, D_LOW, ease((t - 1.5) / 0.5)); if (t > 2.2) this.leave();
      } else { to(B_SLUMP, H_LOW, D_LOW, ease((t - 0.25) / 0.6)); if (t > 1.7) this.leave(); }
    } else if (this.kind === 'walk') {
      to(B_UP, V(-0.12, 0.2, 0.3), V(-0.6, 0.5, 0.3), ease((t - 0.15) / 0.5));
      if (t > 0.72) this.leave();
    } else {
      if (this.kind === 'strike' && this.glances) { const k = ease((t - 0.25) / 0.35) * (1 - ease((t - 1.25) / 0.4)); T.P = Figure.blend(T.P, B_GLANCE, k); }
      to(B_STANCE, H_STANCE, D_STANCE, ease((t - 1.4) / 0.7));
      if (t > 2.4) { this.mode = 'stance'; this.t = -1; }
    }
  }
  leaving(dt, T) {
    const run = this.want > 3 ? 1 : 0;
    this.speed += (this.want - this.speed) * (1 - Math.exp(-dt * 2.6));
    const goal = this.path[0], dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.5 && this.path.length > 1) this.path.shift();
    if (d < 0.5 && this.path.length === 1 && this.path[0] === goal) { this.dispose(); return; }
    this.yaw = turnTo(this.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 6));
    const go = this.speed * Math.max(0.15, Math.cos(turnTo(this.yaw, Math.atan2(dx, dz), 1) - this.yaw));
    this.pos.x += Math.sin(this.yaw) * go * dt; this.pos.z += Math.cos(this.yaw) * go * dt;
    this.phase += dt * stepRate(Math.max(0.6, this.speed));
    T.P = gait(this.phase, run * Math.min(1, this.speed / 4));
    if (!run) T.P.neck = [0.42, T.P.neck[1], 0]; // head down on the walk back
  }
  // arms swing on their own; the fists sit at the wrists and the right one may carry the bat
  freeArms(dt) {
    const J = this.fig.j, list = [J.shR, J.elR, J.shL, J.elL];
    this.armK = Math.min(1, (this.armK ?? 1) + dt / 0.32);
    if (this.armK < 1) { const k = ease(this.armK); list.forEach((j, i) => { const q = j.quaternion.clone(); j.quaternion.copy(this.armWas[i]).slerp(q, k); }); this.fig.sync(); }
    const inv = J.torso.matrixWorld.clone().invert(), x = V(0, 0, 0), m = new THREE.Matrix4();
    [[J.elR, J.handR, this.fists[0]], [J.elL, J.handL, this.fists[1]]].forEach(([el, hand, fist], i) => {
      const e = el.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv), h = hand.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
      const n = e.sub(h).normalize(), y = V(0, -0.35, 0.94); y.addScaledVector(n, -y.dot(n)).normalize();
      x.crossVectors(y, n).normalize(); m.makeBasis(x, y, n);
      fist.quaternion.setFromRotationMatrix(m); fist.position.copy(h).addScaledVector(n, -0.045);
      if (!i && this.grip === 'one') { this.bat.quaternion.setFromUnitVectors(UP, y); this.bat.position.copy(fist.position).addScaledVector(y, 0.03); }
    });
  }
  // tossed aside on ball four: tips over and lies on the dirt
  dropBat(dt) {
    const D = this.drop; if (!D || D.t > 1) return;
    D.t = Math.min(1.001, D.t + dt / 0.55); const u = Math.min(1, D.t), end = V(-1.95, 0.036, -0.5);
    this.bat.position.lerpVectors(D.p, end, u); this.bat.position.y = lerp(D.p.y, end.y, u * u) + Math.sin(u * Math.PI) * 0.12;
    const flat = new THREE.Quaternion().setFromUnitVectors(UP, V(-0.72, 0.0, -0.69).normalize());
    this.bat.quaternion.copy(D.q).slerp(flat, ease(u * 1.05));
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
}

// Hard plastic guard some hitters strap on their front elbow
function elbowGuard() {
  const g = new THREE.Group(), m = gloss('#1f2a55'), s = mat('#121418', 0.8);
  for (const [y, w, h] of [[0.055, 0.092, 0.085], [-0.05, 0.088, 0.085]]) { const p = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.03, 4, 0.013), m); p.position.set(0.012, y, -0.047); p.castShadow = true; g.add(p); const b = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.007, 6, 20), s); b.rotation.x = Math.PI / 2; b.position.y = y; g.add(b); }
  return g;
}

// Hitters who walked, standing on (or trotting between) the bases.
export class Runners {
  constructor(scene, bases) {
    this.scene = scene; this.list = [];
    this.spots = [bases.first, bases.second, bases.third, [0, 0]].map(([x, z]) => V(x, 0, z));
  }
  lead(i) { const a = this.spots[i], b = this.spots[i + 1]; return a.clone().lerp(b, 3.1 / a.distanceTo(b)); }
  make(b, i) {
    const s = (b.height + 0.03) / 1.85, fig = new Figure({ ...AWAY, ...lookFor(b), helmet: true, scale: s, number: b.number, name: b.name, gloves: '#f2f2f2' });
    this.scene.add(fig.root);
    const r = { key: b.name, fig, base: i, pos: fig.root.position, yaw: 0, phase: 0, speed: 0, mode: 'lead', k: 1 };
    r.pos.copy(this.lead(i)); this.face(r, true); fig.apply(R_LEAD);
    this.list.push(r); return r;
  }
  face(r, snap) { const y = Math.atan2(-r.pos.x * 0.5, -18 - r.pos.z); r.yaw = snap ? y : r.yaw; return y; }
  // who = [on first, on second, on third] as batters (or null). Anyone already out there trots up to his new base.
  set(who) {
    for (const r of [...this.list]) {
      const i = who.findIndex((b) => b && b.name === r.key);
      if (i < 0) { if (r.base < 2 || !who[2]) this.remove(r); else { r.base = 3; r.mode = 'go'; } } // forced home
      else if (i !== r.base) { r.base = i; r.mode = 'go'; }
    }
    who.forEach((b, i) => { if (b && !this.list.some((r) => r.key === b.name)) this.make(b, i); });
  }
  remove(r) { this.scene.remove(r.fig.root); r.fig.dispose(); this.list = this.list.filter((q) => q !== r); }
  clear() { for (const r of [...this.list]) this.remove(r); }
  update(dt) {
    for (const r of [...this.list]) {
      if (r.mode === 'lead') continue; // standing still costs nothing
      if (r.mode === 'go') {
        const goal = r.base === 3 ? this.spots[3] : this.lead(r.base), via = r.base === 3 ? goal : this.spots[r.base];
        const aim = r.touched ? goal : via, dx = aim.x - r.pos.x, dz = aim.z - r.pos.z, d = Math.hypot(dx, dz);
        r.speed += ((r.touched ? 2 : 4.8) - r.speed) * (1 - Math.exp(-dt * 2.5));
        r.yaw = turnTo(r.yaw, Math.atan2(dx, dz), 1 - Math.exp(-dt * 7));
        const step = Math.min(d, r.speed * dt); if (d > 1e-4) { r.pos.x += (dx / d) * step; r.pos.z += (dz / d) * step; }
        r.phase += dt * stepRate(Math.max(1, r.speed));
        r.last = gait(r.phase, Math.min(1, r.speed / 4)); r.fig.root.rotation.y = r.yaw; r.fig.apply(r.last);
        if (d < 0.25) { if (r.base === 3) { this.remove(r); continue; } if (!r.touched) r.touched = true; else { r.touched = false; r.mode = 'settle'; r.k = 0; } }
      } else { // settle into the lead
        r.k = Math.min(1, r.k + dt / 0.5); r.yaw = turnTo(r.yaw, this.face(r), 1 - Math.exp(-dt * 8));
        r.fig.root.rotation.y = r.yaw; r.fig.apply(Figure.blend(r.last, R_LEAD, ease(r.k))); if (r.k >= 1) r.mode = 'lead';
      }
    }
  }
}
const R_LEAD = { hips: [0.1, 0, 0], torso: [0.5, 0, 0], neck: [-0.45, 0, 0], hipL: [-0.6, 0, 0.34], knL: [0.85, 0, 0], hipR: [-0.6, 0, -0.34], knR: [0.85, 0, 0], shL: [-0.55, 0, -0.35], elL: [-0.8, 0, 0], shR: [-0.55, 0, 0.35], elR: [-0.8, 0, 0], root: [0, -0.17, 0] };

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
    this.fig = new Figure({ ...HOME, ...lookFor({ name: 'home catcher', number: 8 }), sleeves: [0.47, 0.15], bands: [0, 1], bulk: [0.03, 0.014, 0.014], longPants: false, cleats: HOME_SHOES, harness: true, helmet: 'none', scale: 1.0, number: 8 });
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
  // take the ball out of the mitt and throw it; done(position) runs the moment it leaves his hand
  throwBall(done) { this.th = 0; this.onThrow = done; }
  stopThrow() { this.th = -1; this.onThrow = null; }
  get ballInHand() { return this.th > 0.32 && !!this.onThrow; }
  handAt(out) { return this.fig.j.handR.localToWorld(out.set(0, -0.09, 0.02)); }
  throwArm(dt) {
    if (!(this.th >= 0)) return;
    this.th += dt;
    const t = this.th, J = this.fig.j, head = J.headG.getWorldPosition(new THREE.Vector3());
    const at = (x, y, z) => head.clone().add(V(x, y, z));
    const keys = [[0, at(0.3, -0.5, -0.1)], [0.32, this.mitt.position.clone().add(V(0.07, 0.02, -0.03))], [0.66, at(0.4, 0.1, 0.22)], [0.8, at(0.14, 0.24, -0.56)], [1.0, at(-0.06, -0.35, -0.5)], [1.5, at(0.3, -0.5, -0.1)]];
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const w = keys[i][1].lerp(keys[i + 1][1], ease((t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]))), k = ease(t / 0.25) * (1 - ease((t - 1.15) / 0.35));
    const a = J.shR.quaternion.clone(), b = J.elR.quaternion.clone();
    J.torso.worldToLocal(w); armIK(J.shR, J.elR, w, V(-1, -0.35, -0.5), this.fig.armA, this.fig.armB);
    J.shR.quaternion.copy(a.slerp(J.shR.quaternion, k)); J.elR.quaternion.copy(b.slerp(J.elR.quaternion, k));
    if (t >= 0.78 && this.onThrow) { const f = this.onThrow; this.onThrow = null; this.fig.root.updateMatrixWorld(true); f(this.handAt(new THREE.Vector3())); }
    if (t > 1.5) this.th = -1;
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
    const up = this.th >= 0 ? ease(this.th / 0.5) * (1 - ease((this.th - 1.05) / 0.45)) : 0, turn = this.th >= 0 ? -0.5 * ease((this.th - 0.3) / 0.3) * (1 - ease((this.th - 0.66) / 0.14)) + 0.3 * ease((this.th - 0.66) / 0.14) * (1 - ease((this.th - 1.0) / 0.4)) : 0;
    this.fig.body.position.y += up * 0.13; // comes up out of the crouch to throw
    this.fig.j.torso.rotation.y = turn; this.fig.j.neck.rotation.y = -turn * 0.8;
    this.fig.j.shR.rotation.set(...this.crouch.shR); this.fig.j.elR.rotation.set(...this.crouch.elR);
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
    this.throwArm(dt);
    this.fig.sync();
  }
}

// Fielders: relaxed between pitches, down into a ready crouch as each one is thrown
const F_READY = { hips: [0.1, 0, 0], torso: [0.38, 0, 0], neck: [-0.38, 0, 0], hipL: [-0.45, 0, 0.28], knL: [0.65, 0, 0], hipR: [-0.45, 0, -0.28], knR: [0.65, 0, 0], shL: [-0.5, 0, -0.2], elL: [-0.9, 0, 0], shR: [-0.5, 0, 0.2], elR: [-0.9, 0, 0], root: [0, -0.13, 0] };
const F_REST = [
  { torso: [0.08, 0, 0], neck: [-0.05, 0, 0], hipL: [-0.08, 0, 0.12], knL: [0.1, 0, 0], hipR: [-0.08, 0, -0.12], knR: [0.1, 0, 0], shL: [-0.1, 0, 0.12], elL: [-0.45, 0, 0], shR: [-0.05, 0, -0.1], elR: [-0.3, 0, 0], root: [0, -0.012, 0] },
  { hips: [0.12, 0, 0], torso: [0.52, 0, 0], neck: [-0.5, 0, 0], hipL: [-0.42, 0, 0.2], knL: [0.42, 0, 0], hipR: [-0.42, 0, -0.2], knR: [0.42, 0, 0], shL: [-0.72, 0, -0.18], elL: [-0.35, 0, 0], shR: [-0.72, 0, 0.18], elR: [-0.35, 0, 0], root: [0, -0.07, 0] }, // hands on knees
];
export class Fielders {
  constructor(scene, bases) {
    const spots = [
      [bases.first[0] - 2.5, bases.first[1] - 4], [7.5, -33], [-7.5, -33], [bases.third[0] + 2.5, bases.third[1] - 4],
      [-30, -78], [0, -95], [30, -80],
    ];
    this.figs = spots.map(([x, z], i) => {
      const number = [3, 4, 6, 5, 7, 8, 9][i], f = new Figure({ ...HOME, ...lookFor({ name: `home fielder ${i}`, number }), number, scale: [1.06, 0.97, 1.0, 1.02, 1.0, 1.0, 1.04][i] });
      f.root.position.set(x, 0, z);
      f.root.lookAt(0, 0, 0);
      f.j.handL.add(fieldGlove());
      f.apply(F_REST[i % 2]);
      scene.add(f.root);
      return f;
    });
    const u = new Figure({ jersey: '#151618', pants: '#5a5e66', trim: '#151618', sleeve: '#151618', sock: '#151618', cap: '#151618', skin: SKIN[2], longPants: true, bulk: [0.05, 0.016, 0.016] });
    u.root.position.set(bases.first[0] + 3, 0, bases.first[1] - 3); u.root.lookAt(0, 0, 0);
    u.apply({ hips: [0.1, 0, 0], torso: [0.3, 0, 0], hipL: [-0.3, 0, 0.2], knL: [0.5, 0, 0], hipR: [-0.3, 0, -0.2], knR: [0.5, 0, 0], shL: [-0.2, 0, -0.1], elL: [-1.2, 0, 0], shR: [-0.2, 0, 0.1], elR: [-1.2, 0, 0], root: [0, -0.1, 0] });
    scene.add(u.root);
    this.k = 0; this.want = 0; this.wait = 0;
  }
  set(on, wait = 0) { this.want = on ? 1 : 0; this.wait = wait; }
  update(dt) {
    if (this.wait > 0) { this.wait -= dt; return; }
    if (this.k === this.want) return; // nobody moving: nothing to work out
    this.k = this.want > this.k ? Math.min(1, this.k + dt / 0.45) : Math.max(0, this.k - dt / 0.8);
    this.figs.forEach((f, i) => f.apply(Figure.blend(F_REST[i % 2], F_READY, ease(this.k))));
  }
}
