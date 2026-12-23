import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { polar, S2, FT, seeded, strip } from '../park.js?v=20261223d';
import { ScoreboardTexture } from '../textures.js?v=20261223d';
import { dugouts, bullpen } from '../extras.js?v=20261223d';
import { lightTower } from './atlanta.js?v=20261223d';

// "Boston" park: a small, old, odd-shaped city ballpark. Very short left field with a towering green wall that has a
// hand-turned scoreboard in it and seats on top; a deep corner right of center; bleachers across center and right with the
// bullpens in front of them behind a low fence; one roofed grandstand close to the lines. No names, logos or marks.

const deg = THREE.MathUtils.degToRad;
const TALL = 37; // feet

export const BOSTON = {
  id: 'boston',
  label: 'Boston',
  wall: [[-45, 310], [-13, 384], [-4, 391], [6, 418], [13, 402], [22, 380], [34, 368], [41, 335], [45, 302]],
  wallH: [TALL, 9, 9, 9, 5, 5, 5, 4],
  tallWall: 'pad',
  colors: { seat: '#7c2a27', pad: '#1f5138', brickTint: '#f0d8c8' },
  field: { grassA: '#5c9140', grassB: '#3d7031', clay: '#9a5c3a', track: '#8f5638' },
  trees: false,
  build(P) {
    grandstand(P); greenWall(P); bleachers(P); pens(P); videoBoard(P); street(P);
    for (const [d, f] of [[-38, 420], [-20, 480], [33, 520], [15, 530]]) lightTower(P, d, f);
    dugouts(P, { from: 11, to: 27, off: 9.4 });
  },
};

const at = (P, d, extraM = 0) => { const r = P.wallFt(d) * FT + extraM, a = deg(d); return [Math.sin(a) * r, -Math.cos(a) * r]; };
const add = (P, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); P.root.add(m); return m; };
const flat = (P, d, extra = 0) => { // a point on the straight line of the tall wall (its corners are the first two wall points)
  const [a, b] = [polar(...P.wall[0]), polar(...P.wall[1])], r = Math.tan(deg(d)), t = (a[0] + a[1] * r) / (a[0] - b[0] + (a[1] - b[1]) * r), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [a[0] + (b[0] - a[0]) * t + ((b[1] - a[1]) / l) * extra, a[1] + (b[1] - a[1]) * t - ((b[0] - a[0]) / l) * extra];
};

// One deck close to the field, a small upper level, and a roof on posts.
function grandstand(P) {
  const path = [], off = (s) => THREE.MathUtils.lerp(12.5, 3.2, THREE.MathUtils.clamp((s - 14) / 74, 0, 1));
  for (let s = 90; s >= 14; s -= 6) path.push([-s * S2 - off(s) * S2, -s * S2 + off(s) * S2]);
  for (let a = 135; a >= 45; a -= 7.5) { const r = deg(a); path.push([Math.cos(r) * 15.5, Math.sin(r) * 15.5]); }
  for (let s = 14; s <= 90; s += 6) path.push([s * S2 + off(s) * S2, -s * S2 + off(s) * S2]);
  P.tieredStand(path, [{ inset: 0, depth: 19, h0: 1.4, rise: 7.8, fascia: 1.4 }, { inset: 15, depth: 9, h0: 13.2, rise: 5 }], { canopy: { inset: 11, depth: 17, h: 21.5, lift: -2 }, seed: 7, crowd: 0.92 });
}

// The big wall in left: green panels, a hand-turned scoreboard at the bottom, a painted line and seats along the top.
function greenWall(P) {
  const H = TALL * FT, a = polar(...P.wall[0]), b = polar(...P.wall[1]), len = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  const wall = new THREE.Group(); wall.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2); wall.rotation.y = yaw; P.root.add(wall); // local +x to center field, +z toward home
  // sheet-metal seams and dents
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = seeded(91);
  g.fillStyle = '#3d8560'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '190,230,200'},${0.02 + r() * 0.035})`; g.fillRect(x * 128, y * 128, 128, 128); }
  g.strokeStyle = 'rgba(8,26,17,.6)'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke(); }
  for (let i = 0; i < 90; i++) { const x = r() * 512, y = r() * 512, q = 3 + r() * 6, k = g.createRadialGradient(x - 1, y - 1, 0, x, y, q); k.addColorStop(0, 'rgba(255,255,255,.16)'); k.addColorStop(0.6, 'rgba(0,0,0,.16)'); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(x - q, y - q, q * 2, q * 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(len / 9.6, H / 9.6);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(len, H), new THREE.MeshStandardMaterial({ map: t, roughness: 0.62, metalness: 0.08 })); face.position.set(0, H / 2, 0.06); face.receiveShadow = true; wall.add(face);
  const put = (w, h, x, y, z, m) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); wall.add(o); return o; };
  const paint = new THREE.MeshStandardMaterial({ color: '#e9e4d2', roughness: 0.8 }), yellow = new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.7 });
  put(len, 0.13, 0, 2.6, 0.075, paint); put(0.12, H, -len / 2 + 0.3, H / 2, 0.08, yellow);
  // ladder, for no good reason
  const rungs = []; const bx = (w, h, d, x, y, z) => { const q = new THREE.BoxGeometry(w, h, d); q.translate(x, y, z); rungs.push(q); };
  for (const s of [-0.25, 0.25]) bx(0.06, H - 4.2, 0.06, len * 0.06 + s, H / 2 + 2.1, 0.22); for (let y = 4.4; y < H; y += 0.45) bx(0.5, 0.045, 0.045, len * 0.06, y, 0.22);
  wall.add(new THREE.Mesh(mergeGeometries(rungs), P.m.steelLight));
  const manual = new ManualBoard(), bw = 31, bh = 6.7;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.7, bh + 0.7, 0.16), new THREE.MeshStandardMaterial({ color: '#17402c', roughness: 0.7 })); frame.position.set(-len * 0.17, 0.6 + bh / 2, 0.1); wall.add(frame);
  put(bw, bh, -len * 0.17, 0.6 + bh / 2, 0.2, new THREE.MeshStandardMaterial({ map: manual.texture, roughness: 0.75, emissive: '#ffffff', emissiveMap: manual.texture, emissiveIntensity: 0.25 }));
  P.manual = manual;
  // seats on top: three rows of stools with a rail
  const path = []; for (let d = -14; d >= -44.5; d -= 3) path.push(flat(P, d, 0.35));
  P.tieredStand(path, [{ inset: 0, depth: 4.2, h0: H + 0.35, rise: 2.7, fascia: 0.9, hall: false }], { seed: 29, crowd: 1.0 });
}

// Hand-turned scoreboard: white numbers on green plates, kept up to date with the game being called.
class ManualBoard {
  constructor() { this.c = document.createElement('canvas'); this.c.width = 1280; this.c.height = 276; this.g = this.c.getContext('2d'); this.texture = new THREE.CanvasTexture(this.c); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8; this.draw({ balls: 0, strikes: 0, outs: 0, runs: 0 }); }
  draw(s) {
    const g = this.g; g.fillStyle = '#24583d'; g.fillRect(0, 0, 1280, 276); g.textAlign = 'center'; g.textBaseline = 'middle';
    const plate = (t, x, y, w = 58, on = true, col = '#f3efe2') => { g.fillStyle = on ? '#133524' : '#1c4a32'; g.fillRect(x - w / 2, y - 32, w, 64); g.strokeStyle = '#0c2418'; g.lineWidth = 3; g.strokeRect(x - w / 2, y - 32, w, 64); if (t !== '') { g.fillStyle = col; g.font = '700 50px "Arial Narrow", Arial, sans-serif'; g.fillText(t, x, y + 3); } };
    const word = (t, x, y, px = 34, al = 'center') => { g.fillStyle = '#f3efe2'; g.font = `700 ${px}px "Arial Narrow", Arial, sans-serif`; g.textAlign = al; g.fillText(t, x, y); g.textAlign = 'center'; };
    for (let i = 1; i <= 9; i++) word(String(i), 262 + i * 68, 34, 30); word('R', 950, 34, 30);
    word('VISITORS', 24, 102, 42, 'left'); word('HOME', 24, 178, 42, 'left');
    for (let i = 1; i <= 9; i++) { plate(i === 1 ? String(s.runs) : '', 262 + i * 68, 100, 58, i === 1, '#ffd34d'); plate('', 262 + i * 68, 176, 58, false); }
    plate(String(s.runs), 950, 100, 66, true, '#ffd34d'); plate('0', 950, 176, 66);
    [['BALL', s.balls, 3, '#58e08f'], ['STRIKE', s.strikes, 2, '#ffc23a'], ['OUT', s.outs, 2, '#ff5b45']].forEach(([t, n, max, col], i) => { const y = 62 + i * 70; word(t, 1138, y, 34, 'right'); for (let k = 0; k < max; k++) { g.beginPath(); g.arc(1172 + k * 40, y - 2, 15, 0, 7); g.fillStyle = k < n ? col : '#0f2c1e'; g.fill(); } });
    this.texture.needsUpdate = true;
  }
}

// Bleachers from left-center round to the right-field corner; the middle section is covered in dark green so hitters
// (and umpires) can always pick up the ball.
function bleachers(P) {
  const stand = (d0, d1, inset, o) => { const path = []; for (let d = d0; d >= d1; d -= 2) path.push(at(P, d, inset)); P.tieredStand(path, [{ inset: 0, depth: o.depth, h0: o.h0, rise: o.rise, fascia: o.fascia, hall: false }], { seed: o.seed, crowd: 0.92 }); return path; };
  stand(-6, -12.4, 1.2, { depth: 20, h0: 3.6, rise: 10.5, fascia: 3.6, seed: 41 });
  stand(16.5, 7.5, 1.2, { depth: 22, h0: 3.6, rise: 11.5, fascia: 3.6, seed: 43 });
  stand(45, 17, 13, { depth: 21, h0: 4.4, rise: 10.5, fascia: 4.4, seed: 47 });
  const tarp = new THREE.MeshStandardMaterial({ color: '#15332a', roughness: 0.95, side: THREE.DoubleSide }), mid = []; for (let d = 7.5; d >= -6; d -= 1.5) mid.push(at(P, d, 1.2));
  const back = mid.map(([x, z]) => { const l = Math.hypot(x, z), k = (l + 21) / l; return [x * k, z * k]; });
  add(P, strip(mid, 0, mid, 4.2), tarp); add(P, strip(mid, 4.2, back, 15.5), tarp);
  // back wall of the bleachers, and a rail of pennant-coloured panels along its top
  const rim = []; for (let d = 46; d >= -13; d -= 2) { const [x, z] = at(P, d, d > 17 ? 34.4 : 23.6); rim.push([x, z]); }
  const brick = P.m.brick2; add(P, strip(rim, 0, rim, 16.2, 1 / 2.2, 1 / 2.2), brick);
  add(P, strip(rim, 16.2, rim, 17.2), P.m.pad).material.side = THREE.DoubleSide;
}

// Both bullpens sit side by side in right field behind the low fence.
function pens(P) {
  bullpen(P, at(P, 19.5, 2.9), at(P, 27.6, 2.9), { deep: 8.5, y: 0.75, team: 0, fence: 1.1 });
  bullpen(P, at(P, 28.6, 2.9), at(P, 36.5, 2.9), { deep: 8.5, y: 0.75, team: 1, fence: 1.1 });
}

function videoBoard(P) {
  const board = new ScoreboardTexture(), [x, z] = at(P, 11.5, 27), grp = new THREE.Group(); grp.position.set(x, 0, z); grp.lookAt(0, 0, 0); P.root.add(grp);
  const W = 27, H = 12.65, Y = 26.5;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: board.texture, toneMapped: false })); face.position.y = Y; grp.add(face);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 1.6, H + 1.6, 1.6), P.m.steel); frame.position.set(0, Y, -0.9); grp.add(frame);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(W + 2.2, 0.8, 2), P.m.pad); cap.position.set(0, Y + H / 2 + 1.1, -0.9); grp.add(cap);
  const legs = []; for (const px of [-10, -3.4, 3.4, 10]) { const l = new THREE.BoxGeometry(0.7, Y - H / 2, 0.7); l.translate(px, (Y - H / 2) / 2, -1.2); legs.push(l); }
  grp.add(new THREE.Mesh(mergeGeometries(legs), P.m.steel));
  P.scoreboard = { texture: board.texture, draw(s) { board.draw(s); P.manual.draw(s); } };
}

// The neighbourhood: brick row houses and shops just over the walls.
function street(P) {
  const r = seeded(101), brick = [], roof = [], glass = [], stone = [];
  for (let d = -58; d <= 58; d += 5.2) {
    if (d > -8 && d < 30) continue; // hidden behind the bleachers
    const f = (d < -8 ? 118 : 158) + r() * 16, a = deg(d + r()), x = Math.sin(a) * f, z = -Math.cos(a) * f, w = 11 + r() * 6, h = 14 + r() * 11, m = new THREE.Matrix4().makeRotationY(-a).setPosition(x, 0, z);
    const b = new THREE.BoxGeometry(w, h, 12); b.translate(0, h / 2, 0); const uv = b.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 2.2, uv.getY(i) * h / 2.2); b.applyMatrix4(m); brick.push(b);
    const c = new THREE.BoxGeometry(w + 0.7, 0.9, 12.7); c.translate(0, h + 0.3, 0); c.applyMatrix4(m); stone.push(c);
    if (r() < 0.6) { const q = new THREE.BoxGeometry(1.6, 3 + r() * 2, 1.6); q.translate((r() - 0.5) * w * 0.7, h + 1.8, -2); q.applyMatrix4(m); roof.push(q); }
    const nx = Math.max(3, Math.round(w / 2.9)); for (let fl = 0; fl * 3.4 + 3 < h - 1.4; fl++) for (let i = 0; i < nx; i++) { const q = new THREE.PlaneGeometry(1.25, 1.95); q.translate((i + 0.5 - nx / 2) * (w / nx), 3 + fl * 3.4, 6.06); q.applyMatrix4(m); glass.push(q); const s = new THREE.BoxGeometry(1.6, 0.2, 0.2); s.translate((i + 0.5 - nx / 2) * (w / nx), 1.95 + fl * 3.4, 6.1); s.applyMatrix4(m); stone.push(s); }
  }
  add(P, mergeGeometries(brick), P.m.brick); add(P, mergeGeometries(stone), P.m.cap); add(P, mergeGeometries(roof), P.m.brick); add(P, mergeGeometries(glass), P.m.glass);
}
