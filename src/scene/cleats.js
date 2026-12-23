import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Baseball shoes for the players seen up close: shaped upper with a toe cap and heel tab, laces and tongue,
// a padded collar, and a moulded sole with metal spikes. One mesh per shoe. The origin is the ankle joint; toes point to +z.
const cache = new Map();
const mix = (pts, u) => { let i = 0; while (i < pts.length - 2 && u > pts[i + 1][0]) i++; const [a, x] = pts[i], [b, y] = pts[i + 1], t = Math.min(1, Math.max(0, (u - a) / (b - a))), s = t * t * (3 - 2 * t); return x + (y - x) * s; };
const WIDE = [[0, 0.016], [0.05, 0.029], [0.16, 0.034], [0.4, 0.0345], [0.7, 0.0475], [0.86, 0.043], [0.95, 0.029], [1, 0.006]];
const TALL = [[0, 0.085], [0.08, 0.104], [0.3, 0.107], [0.42, 0.092], [0.58, 0.068], [0.76, 0.051], [0.92, 0.041], [1, 0.027]];
const HEEL = -0.066, LONG = 0.292, FLOOR = -0.0895;

export function cleat({ upper = '#17191d', accent = '#23305f', sole = '#eeece6', side = 1 }) {
  const key = upper + accent + sole + side;
  if (!cache.has(key)) cache.set(key, build(new THREE.Color(upper), new THREE.Color(accent), new THREE.Color(sole), side));
  const m = new THREE.Mesh(cache.get(key), MAT); m.castShadow = true; m.receiveShadow = true; return m;
}
const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: THREE.DoubleSide });

function build(upper, accent, sole, side) {
  const parts = [], white = new THREE.Color('#e9e7e0'), dark = upper.clone().multiplyScalar(0.55), steel = new THREE.Color('#aab0b5');
  const put = (g, col) => { // col: a colour, or a function of the point
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.computeVertexNormals();
    const p = g.attributes.position, a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const c = typeof col === 'function' ? col(p.getX(i), p.getY(i), p.getZ(i)) : col; c.toArray(a, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g);
  };
  const mid = (u) => side * 0.012 * u * u, z = (u) => HEEL + LONG * u;
  const top = (u) => FLOOR + mix(TALL, u);
  // upper: rounded cross-sections from heel to toe
  const NU = 30, NA = 16, pos = [], idx = [];
  for (let i = 0; i <= NU; i++) for (let j = 0; j <= NA; j++) {
    const u = i / NU, a = (j / NA) * Math.PI, w = mix(WIDE, u), c = Math.cos(a), s = Math.sin(a), h = mix(TALL, u) - 0.016;
    pos.push(mid(u) + w * Math.sign(c) * Math.pow(Math.abs(c), 0.72) * (1 - 0.22 * s * s * (h > 0.07 ? 1 : 0.4)), FLOOR + 0.016 + h * Math.pow(s, 0.62), z(u));
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal.clone(), ng = g.toNonIndexed(), nn = ng.attributes.normal.array.slice(); void n;
  put(g, (x, y, zz) => {
    const u = (zz - HEEL) / LONG, h = (y - FLOOR) / mix(TALL, u);
    if (u > 0.86) return dark;                                        // toe cap
    if (u < 0.1 && h > 0.45) return accent;                           // heel tab
    return upper;
  });
  parts[0].setAttribute('normal', new THREE.BufferAttribute(nn, 3)); // keep the smooth shading
  // tongue and laces
  for (let i = 0; i < 6; i++) {
    const u = 0.40 + i * 0.056, y = top(u), w = 0.0115 + i * 0.0008;
    for (const q of [-1, 1]) { const l = new THREE.CylinderGeometry(0.0021, 0.0021, w * 2, 5); l.rotateZ(Math.PI / 2); l.rotateY(q * 0.2); l.translate(mid(u), y + (q > 0 ? 0.0012 : 0), z(u)); put(l, white); }
  }
  for (const q of [-1, 1]) { const l = new THREE.TorusGeometry(0.009, 0.0019, 5, 10); l.rotateX(-0.9); l.rotateY(q * 0.5); l.translate(mid(0.39) + q * 0.0105, top(0.39) + 0.003, z(0.39)); put(l, white); }
  const tongue = new THREE.CapsuleGeometry(0.015, 0.018, 3, 8); tongue.scale(1, 1, 0.42); tongue.rotateX(-0.5); tongue.translate(0, top(0.33) + 0.006, z(0.35)); put(tongue, dark);
  const collar = new THREE.TorusGeometry(0.032, 0.0075, 8, 22); collar.rotateX(Math.PI / 2); collar.scale(0.93, 1, 1.12); collar.rotateX(-0.05); collar.translate(0, FLOOR + 0.104, z(0.205)); put(collar, dark);
  // sole: outline swept straight down, slightly wider than the shoe, with a coloured line round it
  const shape = (o) => { const s = new THREE.Shape(), P = []; for (let i = 0; i <= 40; i++) { const u = i / 40; P.push([mid(u) + mix(WIDE, u) + o, z(u) + (u - 0.5) * o * 2]); } for (let i = 40; i >= 0; i--) { const u = i / 40; P.push([mid(u) - mix(WIDE, u) - o, z(u) + (u - 0.5) * o * 2]); } P.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
  for (const [o, y, h, c] of [[0.0025, 0.009, 0.013, sole], [0.0032, 0.0045, 0.005, accent]]) { const e = new THREE.ExtrudeGeometry(shape(o), { depth: h, bevelEnabled: false }); e.rotateX(Math.PI / 2); e.translate(0, FLOOR + y + h, 0); put(e, c); }
  for (const [x, u] of [[-0.03, 0.66], [0.03, 0.66], [-0.024, 0.8], [0.026, 0.8], [0.001, 0.9], [-0.02, 0.1], [0.02, 0.1], [0, 0.22]]) { const s = new THREE.CylinderGeometry(0.006, 0.0025, 0.009, 6); s.translate(mid(u) + x, FLOOR + 0.0005, z(u)); put(s, steel); }
  return mergeGeometries(parts);
}
