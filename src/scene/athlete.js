import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// Real rigged human (CC0 "Universal Base Characters" by Quaternius, see CREDITS.md) dressed in a painted-on uniform.
// The game's own jointed Figure stays as the animation rig: every frame the model's bones copy the Figure's joints,
// so all existing motions (windup, stance, catcher crouch and mitt reach) drive the real body.

let proto = null;
let loading = null;

// Figure joint that drives each model bone (rotation copied in body space)
const DRIVE = {
  pelvis: 'hips', spine_01: 'torso', spine_02: 'torso', spine_03: 'torso', clavicle_l: 'torso', clavicle_r: 'torso',
  neck_01: 'neck', Head: 'neck',
  upperarm_l: 'shL', lowerarm_l: 'elL', hand_l: 'elL', upperarm_r: 'shR', lowerarm_r: 'elR', hand_r: 'elR',
  thigh_l: 'hipL', calf_l: 'knL', foot_l: 'knL', thigh_r: 'hipR', calf_r: 'knR', foot_r: 'knR',
};

export function loadAthlete(url) {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loading = loader.loadAsync(url).then((gltf) => { proto = prepare(gltf.scene); return proto; });
  return loading;
}
export const athleteReady = () => !!proto;

function prepare(scene) {
  scene.updateMatrixWorld(true);
  const bones = {};
  scene.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const wp = (n) => bones[n].getWorldPosition(new THREE.Vector3());
  // joint layout of the model in its rest pose (used to re-shape the Figure rig to match)
  const P = Object.fromEntries(Object.keys(bones).map((n) => [n, wp(n)]));
  const fit = {
    hips: P.pelvis, torso: P.spine_01.clone().sub(P.pelvis), neck: P.neck_01.clone().sub(P.spine_01), headG: P.Head.clone().sub(P.neck_01),
    shL: P.upperarm_l.clone().sub(P.spine_01), shR: P.upperarm_r.clone().sub(P.spine_01),
    upper: P.lowerarm_l.distanceTo(P.upperarm_l), lower: P.hand_l.distanceTo(P.lowerarm_l),
    hipL: P.thigh_l.clone().sub(P.pelvis), hipR: P.thigh_r.clone().sub(P.pelvis),
    ankle: P.foot_l.clone(), thigh: P.calf_l.distanceTo(P.thigh_l), shin: P.foot_l.distanceTo(P.calf_l),
  };
  // Pose the model like the Figure's rest pose (arms hanging straight down) and remember each bone's orientation there.
  const down = new THREE.Vector3(0, -1, 0);
  const aim = (name, child) => {
    const b = bones[name];
    const d = wp(child).sub(wp(name)).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(d, down);
    const w = b.getWorldQuaternion(new THREE.Quaternion()).premultiply(q);
    const pw = b.parent.getWorldQuaternion(new THREE.Quaternion());
    b.quaternion.copy(pw.invert().multiply(w));
    scene.updateMatrixWorld(true);
  };
  const bind = Object.fromEntries(Object.entries(bones).map(([n, b]) => [n, b.quaternion.clone()]));
  for (const s of ['l', 'r']) { aim('upperarm_' + s, 'lowerarm_' + s); aim('lowerarm_' + s, 'hand_' + s); aim('thigh_' + s, 'calf_' + s); aim('calf_' + s, 'foot_' + s); }
  const O = {};
  for (const n of Object.keys(DRIVE)) O[n] = bones[n].getWorldQuaternion(new THREE.Quaternion());
  for (const [n, q] of Object.entries(bind)) bones[n].quaternion.copy(q);
  scene.updateMatrixWorld(true);
  // bind-pose transform for the (quantized) vertex positions -> metres in model space
  let body = null;
  scene.traverse((o) => { if (o.isSkinnedMesh && o.name === 'SuperHero_Male') body = o; });
  const sk = body.skeleton;
  const rest = new THREE.Matrix4().multiplyMatrices(sk.bones[0].matrixWorld, sk.boneInverses[0]);
  tailor(body, rest);
  // metres -> the model's own stored units, for growing the body a little in the shader
  const unit = 1 / rest.getMaxScaleOnAxis();
  return { scene, fit, O, unit, bodyMat: body.material };
}

// ---- Tailoring: turns the bare body into someone wearing a baseball uniform. ----
// Adds detail where cloth will be, smooths the muscles away, then re-cuts the shape: a jersey that hangs from the chest and
// blouses over the belt, short sleeves with an open cuff, knee-length pants that gather above the socks, and cleats.
const ss = THREE.MathUtils.smoothstep;
const table = (t, y) => { if (y <= t[0][0]) return t[0]; for (let i = 1; i < t.length; i++) if (y <= t[i][0]) { const a = t[i - 1], b = t[i], u = (y - a[0]) / (b[0] - a[0]); return a.map((v, k) => v + (b[k] - v) * u); } return t[t.length - 1]; };
// height, half width, half depth of the garment around the trunk (metres, rest pose)
const TRUNK = [[0.86, 0.178, 0.130], [0.90, 0.176, 0.130], [0.945, 0.168, 0.126], [0.951, 0.174, 0.133], [0.989, 0.173, 0.132], [0.994, 0.180, 0.139], [1.02, 0.193, 0.150], [1.06, 0.194, 0.150], [1.14, 0.186, 0.141], [1.24, 0.187, 0.142], [1.32, 0.192, 0.150], [1.42, 0.17, 0.135]];
const SLEEVE = 0.15; // sleeve length past the shoulder seam

function tailor(mesh, rest) {
  const src = mesh.geometry, M = src.attributes;
  const inv = rest.clone().invert(), v = new THREE.Vector3();
  let n = M.position.count;
  const P = [], UV = [], SI = [], SW = [];
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(M.position, i).applyMatrix4(rest); P.push([v.x, v.y, v.z]);
    UV.push([M.uv.getX(i), M.uv.getY(i)]);
    SI.push([M.skinIndex.getX(i), M.skinIndex.getY(i), M.skinIndex.getZ(i), M.skinIndex.getW(i)]);
    SW.push([M.skinWeight.getX(i), M.skinWeight.getY(i), M.skinWeight.getZ(i), M.skinWeight.getW(i)]);
  }
  const isArm = (p) => Math.abs(p[0]) > 0.2 && p[1] > 1.28;
  const cloth = (p) => { const ax = Math.abs(p[0]), y = p[1]; return isArm(p) ? ax < 0.46 : y > 0.42 && y < 1.6; };
  let tri = Array.from(src.index.array);
  // split triangles under the cloth (matching splits on shared edges, so no cracks)
  const mids = new Map();
  const HEM = [[1, 0.456], [1, 0.952], [1, 0.9895], [0, 0.212 + SLEEVE - 0.0004]]; // where one garment ends: [axis, value]
  const mid = (a, b, t = 0.5) => {
    if (a > b) { [a, b] = [b, a]; t = 1 - t; }
    const k = a * 1e6 + b;
    if (mids.has(k)) return mids.get(k);
    const h = (x, y) => x.map((q, i) => q + (y[i] - q) * t);
    P.push(h(P[a], P[b])); UV.push(h(UV[a], UV[b]));
    const w = new Map(); for (const [q, f] of [[a, 1 - t], [b, t]]) SI[q].forEach((j, i) => w.set(j, (w.get(j) || 0) + SW[q][i] * f));
    const top = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4); while (top.length < 4) top.push([0, 0]);
    const sum = top.reduce((x, y) => x + y[1], 0) || 1; SI.push(top.map((x) => x[0])); SW.push(top.map((x) => x[1] / sum));
    mids.set(k, n); return n++;
  };
  const cut = (a, b) => { const A = P[a], B = P[b]; return (cloth(A) || cloth(B)) && Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) > 0.0135; };
  const split = (cut, at) => {
    const out = [];
    for (let t = 0; t < tri.length; t += 3) {
      let [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]];
      let e = [cut(a, b), cut(b, c), cut(c, a)]; const k = e.filter(Boolean).length;
      if (!k) { out.push(a, b, c); continue; }
      const m = (p, q) => mid(p, q, at(p, q));
      if (k === 3) { const x = m(a, b), y = m(b, c), z = m(c, a); out.push(a, x, z, x, b, y, z, y, c, x, y, z); continue; }
      // turn it so the odd edge comes first
      while (!(k === 1 ? e[0] : !e[2])) { [a, b, c] = [b, c, a]; e = [e[1], e[2], e[0]]; }
      const x = m(a, b);
      if (k === 1) out.push(a, x, c, x, b, c); else { const y = m(b, c); out.push(a, x, y, a, y, c, x, b, y); }
    }
    tri = out; mids.clear();
  };
  split(cut, () => 0.5);
  // put a ring of points exactly on each hem so the cuffs come out clean, not zig-zagged
  for (const [axis, h] of HEM) {
    const val = (i) => { const p = P[i]; return axis ? (isArm(p) ? 9 : p[1]) : (isArm(p) ? Math.abs(p[0]) : -9); };
    for (const p of P) { const arm = isArm(p); if (axis ? !arm && Math.abs(p[1] - h) < 0.003 : arm && Math.abs(Math.abs(p[0]) - h) < 0.003) { if (axis) p[1] = h; else p[0] = Math.sign(p[0]) * h; } }
    const lo = (x) => x > -5 && x < h - 1e-6, hi = (x) => x < 5 && x > h + 1e-6;
    split((a, b) => { const x = val(a), y = val(b); return (lo(x) && hi(y)) || (lo(y) && hi(x)); }, (a, b) => (h - val(a)) / (val(b) - val(a)));
  }
  // weld seams so smoothing never opens cracks
  const key = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = P[i].map((q) => Math.round(q * 2e4)).join(); if (!key.has(k)) key.set(k, i); rep[i] = key.get(k); }
  const nb = new Map(), link = (a, b) => { a = rep[a]; b = rep[b]; if (a === b) return; if (!nb.has(a)) nb.set(a, new Set()); if (!nb.has(b)) nb.set(b, new Set()); nb.get(a).add(b); nb.get(b).add(a); };
  for (let t = 0; t < tri.length; t += 3) { link(tri[t], tri[t + 1]); link(tri[t + 1], tri[t + 2]); link(tri[t + 2], tri[t]); }
  const smooth = (wt, f, times) => {
    const w = new Map(); for (const i of nb.keys()) { const q = wt(P[i]); if (q > 0) w.set(i, q); }
    for (let it = 0; it < times; it++) for (const g of f) {
      const next = [];
      for (const [i, q] of w) { let x = 0, y = 0, z = 0; const s = nb.get(i); for (const j of s) { x += P[j][0]; y += P[j][1]; z += P[j][2]; } const k = g * q, c = s.size; next.push([i, [P[i][0] + k * (x / c - P[i][0]), P[i][1] + k * (y / c - P[i][1]), P[i][2] + k * (z / c - P[i][2])]]); }
      for (const [i, q] of next) P[i] = q;
    }
  };
  const restP = P.map((p) => p.slice()); // garments are painted, and hems cut, by where each point sat on the bare body
  // muscles out, cloth in; toes merge into a shoe
  smooth((p) => (isArm(p) ? 1 - ss(Math.abs(p[0]), 0.42, 0.47) : p[1] > 0.5 ? 1 - ss(p[1], 1.46, 1.52) : ss(p[1], 0.44, 0.5)), [0.55, -0.57], 14);
  smooth((p) => (p[1] < 0.13 && p[2] > -0.06 ? 1 - ss(p[1], 0.1, 0.13) : 0), [0.6], 16);
  // paint follows the smoothed body (so stripes and numbers run true) but stays locked to the cut line near each hem
  const paint = P.map((p, i) => {
    const q = restP[rep[i]], r = P[rep[i]].slice(), near = (d) => 1 - ss(Math.abs(d), 0.012, 0.035);
    if (isArm(q)) { const k = near(Math.abs(q[0]) - 0.212 - SLEEVE); r[0] += (q[0] - r[0]) * k; } else for (const [axis, h] of HEM) if (axis) r[1] += (q[1] - r[1]) * near(q[1] - h);
    return r;
  });
  // the hems themselves are kept level
  for (const i of nb.keys()) { const q = restP[i], p = P[i]; if (isArm(q)) { const k = 1 - ss(Math.abs(Math.abs(q[0]) - 0.212 - SLEEVE), 0.012, 0.035); p[0] += (q[0] - p[0]) * k; } else for (const [axis, h] of HEM) if (axis) p[1] += (q[1] - p[1]) * (1 - ss(Math.abs(q[1] - h), 0.012, 0.035)); }
  // leg centre lines
  const legC = (y) => { const c = table([[0, 0.115, -0.06], [0.1, 0.115, -0.075], [0.47, 0.113, -0.072], [0.65, 0.108, -0.04], [0.86, 0.095, -0.025]], y); return [c[1], c[2]]; };
  for (const i of nb.keys()) {
    const p = P[i], o = p.slice(), ax = Math.abs(p[0]), sx = Math.sign(p[0]) || 1, q = restP[i], y = isArm(q) ? p[1] : q[1];
    if (y > 1.28 && ax > 0.17) { // shoulders and arms: around the arm's own axis
      const k = ss(ax, 0.17, 0.23), cy = 1.452 - (ax - 0.2) * 0.02, cz = -0.045, dy = o[1] - cy, dz = o[2] - cz, s = Math.abs(q[0]) - 0.212;
      const slim = 1 - 0.13 * (1 - ss(ax, 0.33, 0.5)) - 0.05;
      const r = Math.hypot(dy, dz) || 1e-4;
      let rr = r * slim;
      if (s < SLEEVE) { const cuff = ss(s, 0.0, SLEEVE); rr = Math.max(rr + 0.008, (0.062 + 0.006 * cuff)) + 0.013 * cuff; }
      const f = 1 + (rr / r - 1) * k;
      p[1] = cy + dy * f; p[2] = cz + dz * f;
    }
    if (y > 0.86 && y < 1.44 && !isArm(q)) { // trunk
      const [, a, b] = table(TRUNK, y), zc = -0.018, th = Math.atan2(p[2] - zc, p[0]), r = Math.hypot(p[0], p[2] - zc) || 1e-4;
      const c = Math.abs(Math.cos(th)) / a, d = Math.abs(Math.sin(th)) / b, e = Math.pow(Math.pow(c, 2.35) + Math.pow(d, 2.35), -1 / 2.35);
      const blouse = y > 0.99 ? 0.006 * Math.sin(th * 9 + 1) * (1 - ss(y, 1.02, 1.14)) : 0; // soft gathers above the belt
      const k = ss(y, 0.86, 0.9) * (1 - ss(y, 1.32, 1.44)), body = r + 0.004;
      const target = y > 0.99 ? Math.max(body * 0.97, e) + blouse : Math.min(Math.max(body, e), e * 1.1);
      const f = 1 + (target / r - 1) * k; p[0] *= f; p[2] = zc + (p[2] - zc) * f;
    }
    if (y <= 0.9 && y > 0.1) { // pants and socks, around each leg
      const [cx, cz] = legC(y), dx = ax - cx, dz = p[2] - cz, r = Math.hypot(dx, dz) || 1e-4;
      const pants = y > 0.455 ? 1 : 0;
      let rr = r * (pants ? 0.95 : 0.93);
      if (pants) rr += 0.010 + 0.020 * Math.exp(-(((y - 0.53) / 0.055) ** 2)) + 0.004 * Math.sin(Math.atan2(dz, dx) * 7 + 2) * Math.exp(-(((y - 0.52) / 0.05) ** 2)); else rr += 0.004;
      const k = 1 - ss(y, 0.8, 0.9), f = 1 + (rr / r - 1) * k;
      p[0] = sx * Math.max(cx + dx * f, 0.002); p[2] = cz + dz * f;
    }
    if (y <= 0.13) { // cleats: rounder, a flat sole, a little longer
      const [cx] = legC(0.05), k = 1 - ss(y, 0.1, 0.13);
      p[0] = sx * (cx + (ax - cx) * (1 + 0.16 * k)); p[2] += k * (p[2] > 0 ? 0.022 : 0.0); p[1] = Math.max(p[1] + 0.006 * k, -0.004);
    }
  }
  smooth((p) => (isArm(p) ? 0 : p[1] > 1.02 && p[1] < 1.44 ? 0.8 : p[1] > 0.56 && p[1] < 0.93 ? 0.8 : 0), [0.5], 3);
  const F = new Float32Array(n * 3), R = new Float32Array(n * 3), U = new Float32Array(n * 2), I4 = new Uint16Array(n * 4), W4 = new Float32Array(n * 4), N = new Float32Array(n * 3);
  // normals across the welded seams
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let t = 0; t < tri.length; t += 3) {
    const a = rep[tri[t]], b = rep[tri[t + 1]], c = rep[tri[t + 2]];
    A.fromArray(P[a]); B.fromArray(P[b]).sub(A); C.fromArray(P[c]).sub(A); B.cross(C);
    for (const q of [a, b, c]) { N[q * 3] += B.x; N[q * 3 + 1] += B.y; N[q * 3 + 2] += B.z; }
  }
  const nm = new THREE.Matrix3().getNormalMatrix(inv), NN = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = rep[i]; v.fromArray(P[r]).applyMatrix4(inv).toArray(F, i * 3); R.set(paint[r], i * 3); U.set(UV[i], i * 2); I4.set(SI[i], i * 4); W4.set(SW[i], i * 4);
    v.set(N[r * 3], N[r * 3 + 1], N[r * 3 + 2]).applyMatrix3(nm).normalize().toArray(NN, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(F, 3)); g.setAttribute('normal', new THREE.BufferAttribute(NN, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('aRest', new THREE.BufferAttribute(R, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(I4, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W4, 4));
  g.setIndex(tri); mesh.geometry = g;
}

// Tileable cloth creases (heights), used to bend the light across jerseys and pants.
let _folds = null;
function foldTexture() {
  if (_folds) return _folds;
  const S = 256, d = new Uint16Array(S * S), T = Math.PI * 2;
  const crease = (x, sharp) => Math.pow(0.5 + 0.5 * Math.sin(x), sharp);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S, w = j / S;
    const q = 0.75 * Math.sin(T * (u + 2 * w)) + 0.55 * Math.sin(T * (2 * u - w) + 1.3), q2 = 0.6 * Math.sin(T * (3 * u + w) + 0.7) + 0.5 * Math.sin(T * (u - 3 * w) + 2.1);
    const mask = 0.5 + 0.5 * Math.sin(T * (u - w) + q), mask2 = 0.5 + 0.5 * Math.sin(T * (2 * u + w) + 2 + q2);
    const h = 0.5 * crease(T * (2 * u + 3 * w) + 1.9 * q, 2.6) * mask + 0.42 * crease(T * (3 * u - 4 * w) + 1.7 * q2, 3) * mask2 + 0.2 * crease(T * (7 * u + 2 * w) + 2.2 * q, 2) * (1 - mask) + 0.1 * crease(T * (6 * w - 5 * u) + 2 * q2, 2);
    d[j * S + i] = THREE.DataUtils.toHalfFloat(h);
  }
  _folds = new THREE.DataTexture(d, S, S, THREE.RedFormat, THREE.HalfFloatType);
  _folds.wrapS = _folds.wrapT = THREE.RepeatWrapping; _folds.minFilter = _folds.magFilter = THREE.LinearFilter; _folds.needsUpdate = true;
  return _folds;
}

// Name and number for the back, plus a small front number: white = number fill, green channel = outline.
export function drawNumber(tex, number, name) {
  const c = tex.image, g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const put = (t, x, y, font, lw, max) => { g.font = font; g.lineWidth = lw; g.strokeStyle = '#00ff00'; g.strokeText(t, x, y, max); g.fillStyle = '#ff0000'; g.fillText(t, x, y, max); };
  if (number !== null && number !== undefined) put(String(number), 256, 330, '900 300px "Arial Black", "Inter", Arial, sans-serif', 30, 430);
  const last = (name || '').trim().split(/\s+/).pop().toUpperCase();
  if (last) {
    // letters set on a gentle arch
    g.font = '800 74px "Inter", "Arial Black", Arial, sans-serif'; const w = Math.min(430, g.measureText(last).width + last.length * 6), rad = 900;
    let x = -w / 2; const k = w / (g.measureText(last).width + last.length * 6);
    for (const ch of last) { const cw = (g.measureText(ch).width + 6) * k, a = (x + cw / 2) / rad; g.setTransform(1, 0, 0, 1, 256, 96 + rad); g.rotate(a); g.fillStyle = '#ff0000'; g.fillText(ch, 0, -rad, cw); x += cw; }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  tex.needsUpdate = true;
}

const SKIN_AVG = new THREE.Vector3(0.382, 0.174, 0.082); // average colour of the model's skin texture (linear)

function outfitMaterial(base, o) {
  const m = base.clone();
  m.side = THREE.FrontSide; m.envMapIntensity = 0.9;
  const col = (c) => ({ value: new THREE.Color(c) });
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const num = new THREE.CanvasTexture(cv); num.colorSpace = THREE.NoColorSpace; num.anisotropy = 4;
  drawNumber(num, o.number, o.name);
  const u = {
    cJersey: col(o.jersey), cPants: col(o.pants), cSleeve: col(o.sleeve || o.trim), cSock: col(o.sock || o.trim), cShoe: col(o.shoe || '#1a1b1e'),
    cBelt: col(o.belt || '#18191b'), cSkin: col(o.skin || '#c58c64'), cHand: col(o.gloves || o.skin || '#c58c64'), cHair: col(o.hair || '#1c1510'),
    cTrim: col(o.trim || '#1d6f72'), cNum: col(o.numColor || o.trim), cNumEdge: col(o.numEdge || '#ffffff'), cStrap: col(o.strap || '#15181b'),
    uSleeve: { value: new THREE.Vector2(...(o.sleeves || [0.47, 0.47])) }, uBand: { value: new THREE.Vector2(...(o.bands || [0, 0])) },
    uPants: { value: o.longPants ? 1 : 0 }, uBeard: { value: new THREE.Vector4(...(o.beard || [0, 0, 0, 0])) }, uMane: { value: o.mane || 0 }, uBareFoot: { value: o.cleats ? 1 : 0 }, uEyeBlack: { value: o.eyeBlack ? 1 : 0 },
    uBulk: { value: new THREE.Vector3(...(o.bulk || [0, 0, 0])) }, uUnit: { value: o.unit || 1 }, harness: { value: o.harness ? 1 : 0 }, numFlip: { value: 1 }, stripes: { value: o.pinstripes ? 1 : 0 },
    skinAvg: { value: SKIN_AVG }, folds: { value: foldTexture() }, numTex: { value: num },
  };
  m.userData.outfit = u;
  m.customProgramCacheKey = () => 'athlete-uniform-v3';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute vec3 aRest;\nvarying vec3 vRest; uniform vec3 uBulk; uniform float uUnit, uPants, uMane; uniform vec4 uBeard;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRest = aRest;
      { // build: x = belly, y = chest and arms, z = legs (metres added all round); long pants hang straight to the shoe
        float ry = aRest.y, rx = abs(aRest.x), limb = step(0.2, rx) * step(1.28, ry), d = 0.0;
        d += (1.0 - limb) * uBulk.x * exp(-pow((ry - 1.08) / 0.115, 2.0)) * (0.35 + 0.65 * smoothstep(-0.06, 0.09, aRest.z));
        d += uBulk.y * mix(smoothstep(1.12, 1.3, ry) * (1.0 - smoothstep(1.45, 1.52, ry)), 1.0 - 0.8 * smoothstep(0.5, 0.66, rx), limb);
        d += (1.0 - limb) * uBulk.z * smoothstep(0.12, 0.3, ry) * (1.0 - smoothstep(0.84, 0.95, ry));
        d += (1.0 - limb) * uPants * (1.0 - smoothstep(0.445, 0.457, ry)) * smoothstep(0.066, 0.078, ry) * (0.013 + 0.012 * (1.0 - smoothstep(0.08, 0.24, ry)));
        d -= (1.0 - limb) * uPants * smoothstep(0.445, 0.457, ry) * 0.019 * exp(-pow((ry - 0.53) / 0.06, 2.0));
        float jaw = step(1.56, ry) * smoothstep(0.0, 0.03, aRest.z) * (1.0 - smoothstep(1.60, 1.63, ry));
        d += uBeard.x * uBeard.w * jaw * 0.007;
        d += uMane * step(1.56, ry) * (1.0 - smoothstep(1.70, 1.74, ry)) * (1.0 - smoothstep(-0.06, -0.02, aRest.z)) * 0.018;
        transformed += normal * d * uUnit;
      }`);
    sh.fragmentShader = `uniform vec3 cJersey, cPants, cSleeve, cSock, cShoe, cBelt, cSkin, cHand, cHair, cTrim, cNum, cNumEdge, cStrap, skinAvg;
      uniform vec2 uSleeve, uBand; uniform vec4 uBeard; uniform float uPants, uMane, uEyeBlack, uBareFoot, harness, numFlip, stripes; uniform sampler2D folds, numTex; varying vec3 vRest;
      vec3 bend(vec3 pos, vec3 nrm, vec2 dH, float face){ // tilt a normal by a height slope measured in screen space
        vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, nrm), r2 = cross(nrm, sx); float det = dot(sx, r1) * face;
        return normalize(abs(det) * nrm - sign(det) * (dH.x * r1 + dH.y * r2)); }
      float foldAt(vec2 q){ return textureLod(folds, q, 0.0).r; }
      float line(float d, float w){ float a = max(fwidth(d), 1e-5); return 1.0 - smoothstep(w - a, w + a, abs(d)); }
      ` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      // zones on the rest (T-pose) body: y up, facing +z, model's left = +x
      vec3 p = vRest;
      float ax = abs(p.x), y = p.y;
      float arm = step(0.2, ax) * step(1.28, y), s = ax - 0.212, body = 1.0 - arm;
      float sleeveLen = p.x > 0.0 ? uSleeve.x : uSleeve.y, band = p.x > 0.0 ? uBand.x : uBand.y, chin = step(1.565, y) * step(0.03, p.z);
      float neckY = 1.535 - 0.02 * smoothstep(0.02, 0.07, p.z) - 0.075 * smoothstep(0.02, 0.09, p.z) * max(0.0, 1.0 - ax / 0.075);
      float ringA = atan(p.x, p.z + 0.018);
      float inShirt = y > 1.59 || chin > 0.5 ? -1.0 : max(neckY - y, length(vec2(p.x, p.z + 0.035)) - 0.098); // >0 below the collar
      bool isBelt = body > 0.5 && y > 0.951 && y < 0.989, isTorso = body > 0.5 && y >= 0.989 && inShirt > 0.0, isPants = body > 0.5 && y > mix(0.455, 0.074, uPants) && y <= 0.951;
      bool isSock = !isPants && body > 0.5 && y > 0.082 && y <= 0.455, isShoe = !isPants && body > 0.5 && y <= 0.082, isShort = arm > 0.5 && s < ${SLEEVE.toFixed(3)}, isSleeve = arm > 0.5 && s >= ${SLEEVE.toFixed(3)} && s < sleeveLen, isHand = arm > 0.5 && s > 0.475;
      // hairline: temples, round the ears, down to the nape (longer hair reaches the collar)
      float ear = 1.0 - smoothstep(0.0, 0.004, length(vec2((p.z + 0.012) * 1.25, (y - 1.675) * 0.8)) - 0.026);
      float line0 = mix(mix(1.655, 1.575, uMane), 1.69, smoothstep(-0.045, 0.0, p.z));
      line0 = mix(line0, 1.768 + 0.006 * cos(ax * 60.0), smoothstep(0.028, 0.05, p.z));
      if (uBareFoot > 0.5 && y < 0.070 && body > 0.5) discard; // a modelled shoe goes here instead
      float hair = smoothstep(line0 - 0.003, line0 + 0.003, y + (dot(diffuseColor.rgb, vec3(1.0)) - 0.6) * 0.01) * body * (1.0 - ear * step(0.066, ax)) * step(1.56, y);
      vec3 skin = diffuseColor.rgb * cSkin / skinAvg;
      float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)) / dot(skinAvg, vec3(0.3, 0.55, 0.15));
      vec3 c = skin; float cloth = 0.0, foldAmp = 0.0, shine = 0.0, ao = 1.0, relief = 0.0; vec2 fuv = vec2(0.0);
      float weave = 0.0;
      if (isTorso || isShort) {
        c = cJersey; cloth = 1.0; weave = 1.0;
        if (isShort) { fuv = vec2(atan(p.y - 1.45, p.z + 0.045) * 0.3183, ax * 3.4); foldAmp = 0.010; }
        else { fuv = vec2(ringA * 0.3183, y * 1.9 + 0.15 * sin(ringA * 2.0)); foldAmp = mix(0.016, 0.009, smoothstep(1.05, 1.35, y)); }
        if (isTorso) {
          float front = step(0.0, p.z);
          // button placket with piping, and buttons
          float pl = front * step(y, neckY - 0.004);
          c = mix(c, cTrim, pl * max(line(ax - 0.021, 0.0028), 0.0));
          relief -= pl * line(ax - 0.0165, 0.001) * 0.0012;
          float by = fract(y / 0.085) - 0.5; float bd = length(vec2(p.x, by * 0.085));
          c = mix(c, cNumEdge * 0.9, pl * (1.0 - smoothstep(0.0055, 0.0068, bd)));
          // collar band
          c = mix(c, cTrim, 1.0 - smoothstep(0.0145, 0.016, inShirt));
          // name + number on the back, small number on the front
          float backA = atan(p.x, -(p.z + 0.018)), arcB = backA * 0.150 * (1.0 + 0.18 * backA * backA), arcF = ringA * 0.150 * (1.0 + 0.18 * ringA * ringA); // distance around the shirt
          vec2 nuv = vec2(0.5 - arcB * numFlip / 0.36, (y - 1.075) / 0.36);
          vec4 nt = vec4(0.0);
          if (front < 0.5 && nuv.x > 0.0 && nuv.x < 1.0 && nuv.y > 0.0 && nuv.y < 1.0) nt = texture2D(numTex, nuv);
          vec2 fv = vec2(0.5 + (arcF * numFlip + 0.10) / 0.17, 0.355 + (y - 1.2) / 0.17);
          if (front > 0.5 && abs(fv.x - 0.5) < 0.42 && fv.y > 0.04 && fv.y < 0.7) nt = texture2D(numTex, fv);
          c = mix(c, cNumEdge, smoothstep(0.35, 0.65, max(nt.g, nt.r))); c = mix(c, cNum, smoothstep(0.35, 0.65, nt.r));
          relief += max(nt.g, nt.r) * 0.0008;
          // pinstripes
          float ps = abs(fract(ringA * 3.8197 + 0.5) - 0.5); c = mix(c, cTrim, stripes * 0.55 * (1.0 - smoothstep(0.03, 0.05, ps)));
          c = mix(skin, c, smoothstep(0.0, max(fwidth(inShirt), 0.0006), inShirt)); // clean collar edge
          // chest-protector harness worn by the catcher: shoulder straps meeting in a back plate, and a waist strap
          if (harness > 0.5 && p.z < 0.02) {
            float hub = length(vec2(p.x, (y - 1.385) * 0.8)) - 0.034;
            float up = abs(ax - (0.012 + (y - 1.385) * 0.85)) * step(1.385, y), low = abs(y - (1.375 - ax * 1.15)) * step(y, 1.385);
            float strap = max(max(line(up, 0.0135) * step(1.385, y), line(low, 0.0165) * step(y, 1.385)), 1.0 - smoothstep(0.0, 0.002, hub));
            c = mix(c, cStrap, strap); relief += strap * 0.004;
            c = mix(c, cTrim, strap * max(line(up, 0.002) * step(1.385, y), line(low, 0.0025) * step(y, 1.385)) * step(0.0, hub));
          }
          ao *= mix(0.6, 1.0, smoothstep(0.989, 1.025, y)) * mix(0.62, 1.0, clamp(max(smoothstep(0.215, 0.13, ax), smoothstep(1.24, 1.42, y)) + smoothstep(1.33, 1.2, y), 0.0, 1.0));
        } else { // cuff
          c = mix(c, cTrim, line(s - ${(SLEEVE - 0.017).toFixed(3)}, 0.005)); relief -= line(s - ${(SLEEVE - 0.028).toFixed(3)}, 0.001) * 0.001;
        }
      }
      else if (isSleeve) { c = cSleeve; cloth = 1.0; fuv = vec2(atan(p.y - 1.45, p.z + 0.045) * 0.3183, ax * 4.2); foldAmp = 0.0035 + 0.006 * exp(-pow((s - 0.27) / 0.05, 2.0)); shine = 0.25; ao *= mix(0.45, 1.0, smoothstep(${SLEEVE.toFixed(3)}, ${(SLEEVE + 0.035).toFixed(3)}, s)); }
      else if (isBelt) {
        c = cBelt; cloth = 1.0; shine = 0.6;
        float lp = abs(fract(ringA * 1.1141 + 0.5) - 0.5); float loop = 1.0 - smoothstep(0.045, 0.055, lp);
        c = mix(c, cPants, loop); relief += loop * 0.002;
        float bk = step(0.0, p.z) * step(ax, 0.03) * step(0.955, y) * step(y, 0.985); c = mix(c, vec3(0.62, 0.6, 0.55), bk * (1.0 - step(ax, 0.02) * step(0.962, y) * step(y, 0.978)));
        ao *= 0.85;
      }
      else if (isPants) {
        float legA = atan(ax - 0.108, p.z + 0.04);
        c = cPants; cloth = 1.0; weave = 1.0; fuv = vec2(legA * 0.3183 + step(0.0, p.x) * 0.37, y * 2.3); foldAmp = 0.009 + (1.0 - uPants) * 0.012 * exp(-pow((y - 0.55) / 0.07, 2.0)) + uPants * 0.004 * exp(-pow((y - 0.13) / 0.06, 2.0)) + 0.010 * exp(-pow((y - 0.84) / 0.05, 2.0));
        c = mix(c, cTrim, line(legA - 1.5708, 0.055) * step(y, 0.95));             // side stripe
        c = mix(c, cPants * 0.96, 0.0);
        float pk = step(p.z, -0.05) * line(max(abs(ax - 0.085) - 0.045, abs(y - 0.878) - 0.001), 0.0015); relief -= pk * 0.0015; ao *= 1.0 - pk * 0.35; // back pockets
        ao *= mix(0.7, 1.0, smoothstep(0.951, 0.925, y)) * mix(0.66, 1.0, smoothstep(0.0, 0.055, ax + step(0.87, y) * 0.03)) * mix(0.75, 1.0, max(uPants, smoothstep(0.455, 0.475, y)));
      }
      else if (isSock) { c = cSock; cloth = 1.0; fuv = vec2(atan(ax - 0.113, p.z + 0.072) * 0.3183, y * 4.0); foldAmp = 0.002; ao *= mix(0.4, 1.0, smoothstep(0.455, 0.42, y)); }
      else if (isShoe) {
        c = cShoe; cloth = 1.0; shine = 0.8;
        float side = smoothstep(0.03, 0.05, abs(ax - 0.115));
        c = mix(c, vec3(0.85), step(y, 0.024));                                      // midsole
        c = mix(c, cTrim, side * step(0.026, y) * step(y, 0.075) * step(abs(p.z + 0.01 - (y - 0.045) * 0.9), 0.02) );  // side flash
        c = mix(c, vec3(0.8), (1.0 - side) * step(0.0, p.z) * step(p.z, 0.075) * step(0.04, y) * step(0.55, fract(p.z * 62.0)) );  // laces
        relief += step(0.024, y) * step(y, 0.028) * -0.001;
      }
      if (arm > 0.5 && band > 0.5 && s > 0.405 && s < 0.452) { c = cTrim; cloth = 1.0; relief += 0.002; ao *= mix(0.8, 1.0, smoothstep(0.405, 0.414, s) * (1.0 - smoothstep(0.444, 0.452, s))); }
      if (isHand) { c = mix(skin, cHand, step(0.001, distance(cHand, cSkin))); }
      if (body > 0.5 && y > 1.565 && y < 1.72) {
        // beards: x = cheeks and jaw, y = chin, z = moustache, w = how thick
        float gr = (lum - 1.0) * 0.012 + 0.0035 * sin(ringA * 160.0) * sin(y * 900.0), fz = smoothstep(0.02, 0.085, p.z), up = mix(1.668, 1.606, fz) + gr;
        float below = (1.0 - smoothstep(up - 0.006, up + 0.006, y)) * smoothstep(-0.012, 0.004, p.z);
        float side = below * smoothstep(0.024, 0.036, ax), chinB = below * (1.0 - smoothstep(0.030, 0.038, ax + gr)) * smoothstep(0.03, 0.05, p.z);
        float lip = (1.0 - smoothstep(0.031, 0.037, ax + gr)) * smoothstep(1.6265, 1.6300, y - ax * 0.12 + gr * 0.4) * (1.0 - smoothstep(1.6385, 1.6425, y + ax * 0.25)) * smoothstep(0.05, 0.07, p.z);
        float corner = smoothstep(0.021, 0.026, ax) * (1.0 - smoothstep(0.031, 0.036, ax)) * smoothstep(1.598, 1.604, y) * (1.0 - smoothstep(1.632, 1.637, y)) * smoothstep(0.05, 0.07, p.z);
        float whisk = max(max(side * uBeard.x, chinB * uBeard.y), max(lip * uBeard.z, corner * min(uBeard.y, uBeard.z)));
        c = mix(c, mix(cHair, skin, 0.10) * (0.75 + 0.35 * lum), whisk * uBeard.w);
        c = mix(c, vec3(0.02), uEyeBlack * smoothstep(0.02, 0.024, ax) * (1.0 - smoothstep(0.048, 0.053, ax)) * smoothstep(1.669, 1.671, y) * (1.0 - smoothstep(1.679, 1.681, y)) * step(0.05, p.z));
      }
      c = mix(c, cHair * (0.7 + 0.3 * lum), hair);
      vec2 dH = vec2(0.0);
      if (foldAmp > 0.0) {
        vec2 dx = dFdx(fuv), dy = dFdy(fuv); dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
        float h0 = foldAt(fuv), ok = step(max(length(dx), length(dy)), 0.12); // 0 where two garment pieces meet
        dH = ok * vec2(foldAt(fuv + dx) - h0, foldAt(fuv + dy) - h0) * foldAmp;
        ao *= 1.0 - (1.0 - smoothstep(0.02, 0.42, h0)) * min(0.24, foldAmp * 16.0);
      }
      vec2 dR = vec2(dFdx(relief), dFdy(relief)); dH += dR * step(max(abs(dR.x), abs(dR.y)), 0.0022);
      diffuseColor.rgb = c * ao;
      if (cloth < 0.5 && body > 0.5 && chin < 0.5 && y > 1.45 && y < 1.6) diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(1.5, 1.6, y)); // neck in the collar's shade
      float vCloth = cloth, vShine = shine;`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, mix(0.88, 0.42, vShine), vCloth);`).replace('#include <normal_fragment_maps>', `
      if (vCloth < 0.5) {
      #ifdef USE_NORMALMAP_TANGENTSPACE
        vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
        mapN.xy *= normalScale;
        normal = normalize( tbn * mapN );
      #endif
      } else normal = bend(-vViewPosition, normal, dH, faceDirection);`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      // cloth catches a soft rim of light at grazing angles
      reflectedLight.directDiffuse += diffuseColor.rgb * vCloth * (1.0 - vShine) * pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0) * 0.22;`);
  };
  return m;
}

// Rig a Figure with a real body. outfit: { jersey, pants, sleeve, sock, trim, skin, gloves, shoe, shortSleeves }
export class AthleteSkin {
  constructor(fig, outfit) {
    const { fit, O } = proto;
    this.fig = fig;
    this.inst = SkeletonUtils.clone(proto.scene);
    fig.body.add(this.inst);
    this.bones = {};
    this.inst.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isSkinnedMesh) {
        o.frustumCulled = false;
        o.castShadow = true;
        if (o.name === 'SuperHero_Male') o.material = (this.mat = outfitMaterial(proto.bodyMat, { ...outfit, unit: proto.unit }));
        else if (/brow/i.test(o.name)) { o.material = o.material.clone(); o.material.map = null; o.material.color.set(outfit.hair || '#1c1510'); }
      }
    });
    // re-shape the Figure rig to the model's proportions
    const J = fig.j;
    J.hips.position.copy(fit.hips);
    J.torso.position.copy(fit.torso);
    J.neck.position.copy(fit.neck);
    J.headG.position.copy(fit.headG);
    J.shL.position.copy(fit.shL); J.shR.position.copy(fit.shR);
    J.elL.position.set(0, -fit.upper, 0); J.elR.position.set(0, -fit.upper, 0);
    J.handL.position.set(0, -fit.lower, 0); J.handR.position.set(0, -fit.lower, 0);
    J.hipL.position.copy(fit.hipL); J.hipR.position.copy(fit.hipR);
    J.knL.position.set(0, -fit.thigh, 0); J.knR.position.set(0, -fit.thigh, 0);
    fig.armA = fit.upper; fig.armB = fit.lower; this.shin = -fit.shin;
    // bones in parent-first order, with the joint that drives each
    this.list = [];
    this.inst.traverse((o) => { if (o.isBone && DRIVE[o.name]) this.list.push({ bone: o, joint: J[DRIVE[o.name]], O: O[o.name] }); });
    this.curl();
  }

  dispose() { const u = this.mat.userData.outfit; u.numTex.value.dispose(); this.mat.dispose(); }

  setNumber(number, name, flip = 1) {
    const u = this.mat.userData.outfit;
    drawNumber(u.numTex.value, number, name); u.numFlip.value = flip;
  }

  // relaxed fingers curled toward a grip
  curl(amount = 0.9) {
    for (const s of ['l', 'r']) {
      for (const f of ['index', 'middle', 'ring', 'pinky']) for (const k of ['01', '02', '03']) {
        const b = this.bones[`${f}_${k}_${s}`]; if (!b) continue;
        b.rotateX(amount * (k === '01' ? 0.7 : 0.9));
      }
      const t = this.bones['thumb_02_' + s]; if (t) t.rotateX(amount * 0.4);
    }
  }

  update() {
    const body = this.fig.body;
    const qJ = new THREE.Quaternion(), qP = new THREE.Quaternion(), tmp = new THREE.Quaternion();
    const jointQ = (j, out) => {
      out.identity();
      for (let o = j; o && o !== body; o = o.parent) out.premultiply(o.quaternion);
      return out;
    };
    const boneQ = (b, out) => {
      out.identity();
      for (let o = b; o && o !== body; o = o.parent) out.premultiply(o.quaternion);
      return out;
    };
    for (const { bone, joint, O } of this.list) {
      jointQ(joint, qJ).multiply(O);
      boneQ(bone.parent, qP);
      tmp.copy(qP).invert().multiply(qJ);
      bone.quaternion.copy(tmp);
    }
  }
}
