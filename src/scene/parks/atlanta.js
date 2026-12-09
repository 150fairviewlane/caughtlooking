import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { polar, S2, FT, seeded, strip, offset, pathNormals, resample } from '../park.js?v=20261209a';
import { ScoreboardTexture } from '../textures.js?v=20261209a';

// "Atlanta" park, matched to a photo of the real park from behind home plate: a three-deck grandstand with a big roof that
// wraps from behind home into right field (with a glass club under the outfield seats), low bleachers in left field backed by
// a brick arcade, an upper deck in the left-field corner, the big video board in left-center between lattice light towers, and
// a dark-green batter's-eye building with a brick building behind it in center field. No names, logos or marks of any team,
// sponsor or venue.
//
// To add another park: copy this file, change the numbers and structures, and register it in ./index.js.

export const ATLANTA = {
  id: 'atlanta',
  label: 'Atlanta',
  // straight, angled wall segments: [angle from center field (deg, - = left field), distance (ft)]
  wall: [[-45, 335], [-32, 372], [-20, 385], [-8, 402], [0, 400], [8, 402], [20, 375], [32, 350], [45, 325]],
  wallH: [8, 8, 8, 8, 8, 8, 8, 8], // feet, per segment: one dark-green padded wall all the way around
  colors: { seat: '#1d5a3b', pad: '#1b3a33' },
  field: { clay: '#b3613b', track: '#8f5537' },
  skyline: false,
  trees: false, // open sky beyond center field, as in the reference photo
  build(P) {
    bowl(P);
    rightFieldStand(P);
    leftFieldBleachers(P);
    leftCornerUpper(P);
    centerField(P);
    scoreboard(P);
    for (const [d, f] of [[-40, 500], [-25, 505], [-13, 500]]) lightTower(P, d, f);
    wallPanels(P);
  },
};

const deg = THREE.MathUtils.degToRad;
const at = (P, d, extraM = 0) => { const r = P.wallFt(d) * FT + extraM, a = deg(d); return [Math.sin(a) * r, -Math.cos(a) * r]; };
const add = (P, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); P.root.add(m); return m; };
const faceHome = (o) => { o.rotation.y = Math.atan2(-o.position.x, -o.position.z); return o; };

export function bowl(P) {
  // Main grandstand: from the left-field line, behind home, out to the right-field line. Roof over the part behind home.
  // Ordered so the path's left side faces away from the field.
  const path = [];
  const off = (s) => THREE.MathUtils.lerp(17, 6, THREE.MathUtils.clamp((s - 20) / 82, 0, 1));
  for (let s = 98; s >= 20; s -= 6) path.push([-s * S2 - off(s) * S2, -s * S2 + off(s) * S2]);
  for (let a = 135; a >= 45; a -= 7.5) { const r = deg(a); path.push([Math.cos(r) * 17, Math.sin(r) * 17]); }
  for (let s = 20; s <= 98; s += 6) path.push([s * S2 + off(s) * S2, -s * S2 + off(s) * S2]);
  const i0 = path.findIndex(([x, z]) => z > -62 && x < 0), i1 = path.length - 1 - [...path].reverse().findIndex(([x, z]) => z > -62 && x > 0);
  P.tieredStand(path, [
    { inset: 0, depth: 15, h0: 1.5, rise: 7.5, fascia: 1.5 },
    { inset: 10, depth: 10, h0: 13.5, rise: 6 },
    { inset: 16, depth: 17, h0: 22, rise: 12.5 },
  ], { canopy: { inset: 13, depth: 24, h: 42, lift: -3.5, band: 3.4, range: [i0, i1] }, seed: 3 });
}

// Three decks wrapping the right-field pole out to right-center under one big roof, with a glass club at field level.
export function rightFieldStand(P) {
  const path = [];
  for (let d = 46; d >= 9; d -= 2.5) path.push(at(P, d, 1.8));
  P.tieredStand(path, [
    { inset: 0, depth: 13, h0: 5.4, rise: 6.5, fascia: 5.4 },
    { inset: 9, depth: 10, h0: 15.5, rise: 6 },
    { inset: 15, depth: 17, h0: 24, rise: 12.5 },
  ], { canopy: { inset: 10, depth: 26, h: 44, lift: -4, band: 3.4 }, seed: 11 });
  // the club under the outfield seats: a long glass front with a red band above it
  const club = [];
  for (let d = 22; d >= 9; d -= 1) club.push(at(P, d, 1.55));
  P.root.add(new THREE.Mesh(strip(club, 0.2, club, 3.9), P.m.glass));
  const red = new THREE.MeshStandardMaterial({ color: '#b3302a', roughness: 0.55, emissive: '#5a0d08', emissiveIntensity: 0.4, side: THREE.DoubleSide });
  P.root.add(new THREE.Mesh(strip(club, 3.9, club, 5.0), red));
  const mull = [];
  for (const [x, z] of resample(club, 2.2)) { const m = new THREE.BoxGeometry(0.14, 3.7, 0.14); m.translate(x, 2.05, z); mull.push(m); }
  P.root.add(new THREE.Mesh(mergeGeometries(mull), P.m.steel));
}

// Low bleachers from the left-field corner to left-center, backed by a brick arcade with a covered terrace on top.
export function leftFieldBleachers(P) {
  const path = [];
  for (let d = -9; d >= -45; d -= 2) path.push(at(P, d, 0.9));
  const D = 20, F = 21, TOP = 24;
  P.tieredStand(path, [{ inset: 0, depth: D, h0: 2.6, rise: 9.5, fascia: 2.6 }], { seed: 17, crowd: 0.9 });
  const n = pathNormals(path);
  const front = offset(path, n, F), back = offset(path, n, F + 10);
  const brick = P.m.brick.clone(); brick.side = THREE.DoubleSide; brick.emissiveMap = brick.map; brick.emissive.set('#ffffff'); brick.emissiveIntensity = 0.28; // sunlit look even when facing away from the sun
  const geos = [strip(front, 0, front, TOP, 1 / 2.2, 1 / 2.2)];
  for (const i of [0, path.length - 1]) geos.push(strip([path[i], back[i]], 0, [path[i], back[i]], i ? TOP : 15, 1 / 2.2, 1 / 2.2));
  P.root.add(new THREE.Mesh(mergeGeometries(geos), brick));
  add(P, strip(offset(path, n, F - 0.6), TOP, back, TOP), P.m.concrete).material.side = THREE.DoubleSide;
  const corn = offset(path, n, F - 0.35);
  add(P, strip(corn, TOP - 0.6, corn, TOP + 0.5), P.m.cap).material.side = THREE.DoubleSide;
  // arches: dark openings into the concourse, all along the facade
  const arch = new THREE.Shape(); const w = 6.4, h = 6.0;
  arch.moveTo(-w / 2, 0); arch.lineTo(-w / 2, h - w / 2); arch.absarc(0, h - w / 2, w / 2, Math.PI, 0, true); arch.lineTo(w / 2, 0); arch.lineTo(-w / 2, 0);
  const dark = new THREE.MeshBasicMaterial({ color: '#1c1714' });
  const ag = [];
  for (const [x, z] of resample(offset(path, n, F - 0.06), 8.6).slice(1)) {
    const g = new THREE.ShapeGeometry(arch, 8);
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(-x, -z))); g.translate(x, 15.35, z); ag.push(g);
  }
  P.root.add(new THREE.Mesh(mergeGeometries(ag), dark));
  // covered pavilion on the arcade roof, between the left-corner upper deck and the video board, with fans under it
  const tp = path.filter((_, i) => { const d = -9 - i * 2; return d <= -29 && d >= -37; });
  const tn = pathNormals(tp);
  const shingle = new THREE.MeshStandardMaterial({ color: '#6e5c4a', roughness: 0.9, side: THREE.DoubleSide });
  const E = TOP + 4.6, R = TOP + 7.2;
  add(P, strip(offset(tp, tn, F - 1), E, offset(tp, tn, F + 5), R), shingle);
  add(P, strip(offset(tp, tn, F + 5), R, offset(tp, tn, F + 11), E), shingle);
  const eave = offset(tp, tn, F - 1.05);
  add(P, strip(eave, E - 0.7, eave, E), P.m.wood).material.side = THREE.DoubleSide;
  for (const i of [0, tp.length - 1]) { // gable ends
    const a = offset([tp[i]], [tn[i]], F - 1)[0], m = offset([tp[i]], [tn[i]], F + 5)[0], c = offset([tp[i]], [tn[i]], F + 11)[0];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([a[0], E, a[1], m[0], R, m[1], c[0], E, c[1]], 3)); g.computeVertexNormals();
    add(P, g, shingle);
  }
  const posts = [];
  for (const k of [0, 10]) for (const [x, z] of resample(offset(tp, tn, F + k), 4.5)) { const g = new THREE.BoxGeometry(0.4, E - TOP, 0.4); g.translate(x, TOP + (E - TOP) / 2, z); posts.push(g); }
  P.root.add(new THREE.Mesh(mergeGeometries(posts), P.m.wood));
  const railPts = offset(path, n, F - 0.5);
  add(P, strip(railPts, TOP + 0.5, railPts, TOP + 1.3), new THREE.MeshStandardMaterial({ color: '#1b1f22', transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  const ppl = []; const r = seeded(23);
  for (const k of [0.6, 1.6, 2.6, 3.6]) for (const [x, z, yaw] of resample(offset(tp, tn, F + k), 0.75)) if (r() < 0.75) ppl.push([x, TOP, z, yaw, 0]);
  for (const [x, z, yaw] of resample(offset(path, n, F + 0.4), 1.1)) if (r() < 0.45) ppl.push([x, TOP, z, yaw, 0]);
  P.addCrowd(ppl, 23);
  flagpole(P, ...at(P, -33, F + 12), TOP, 12);
}

// Upper deck tucked into the left-field corner, above and behind the arcade.
export function leftCornerUpper(P) {
  const path = [];
  for (let d = -39; d >= -51; d -= 2) path.push(at(P, d, 22.5));
  P.tieredStand(path, [{ inset: 0, depth: 15, h0: 25, rise: 11, fascia: 4 }], { seed: 31 });
}

// Center field: the dark-green batter's-eye building, a brick building with a flag behind it, and a covered deck to its right.
export function centerField(P) {
  const green = new THREE.MeshStandardMaterial({ color: '#244a3d', roughness: 0.8 });
  const glassDark = new THREE.MeshStandardMaterial({ color: '#10181b', roughness: 0.2, metalness: 0.4 });
  // batter's eye: kept tall enough that the pitcher is always seen against it from the plate
  const be = new THREE.Group(); be.position.set(...(() => { const [x, z] = at(P, 2, 9); return [x, 0, z]; })()); faceHome(be); P.root.add(be);
  const W = 34, H = 11.5;
  const box = new THREE.Mesh(new THREE.BoxGeometry(W, H, 10), green); box.position.set(0, H / 2, -5); be.add(box);
  for (let i = 0; i < 6; i++) { const w = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.1, 0.1), glassDark); w.position.set(-W / 2 + 4 + i * 5.2, H - 2.2, 0.03); be.add(w); }
  const lip = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 0.5, 10.4), P.m.steel); lip.position.set(0, H + 0.25, -5); be.add(lip);
  // one small tree in front, off to the side of the pitcher
  const [tx, tz] = at(P, 7.5, 5);
  add(P, new THREE.IcosahedronGeometry(3.2, 1), new THREE.MeshStandardMaterial({ color: '#36602f', roughness: 1, flatShading: true }), tx, 4.6, tz).scale.y = 0.85;
  add(P, new THREE.CylinderGeometry(0.25, 0.35, 3.2, 6), P.m.wood, tx, 1.6, tz);
  // brick building behind, left of center
  const bb = new THREE.Group(); { const [x, z] = at(P, -4.5, 31); bb.position.set(x, 0, z); } faceHome(bb); P.root.add(bb);
  const bw = 26, bh = 21;
  const bg = new THREE.BoxGeometry(bw, bh, 14); bg.translate(0, bh / 2, -7);
  const uv = bg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * bw / 2.2, uv.getY(i) * bh / 2.2);
  const brick = new THREE.Mesh(bg, P.m.brick); bb.add(brick);
  for (let fl = 0; fl < 3; fl++) for (let c = 0; c < 6; c++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 0.1), P.m.glass); w.position.set(-bw / 2 + 3 + c * 4, 9.5 + fl * 4, 0.04); bb.add(w);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.6, 1, 14.6), P.m.cap); top.position.set(0, bh + 0.5, -7); bb.add(top);
  bb.updateMatrixWorld(true);
  const fp = new THREE.Vector3(-bw / 2 + 2, 0, -3).applyMatrix4(bb.matrixWorld);
  flagpole(P, fp.x, fp.z, bh + 1, 10);
  // two-tier covered deck on top of the batter's-eye building (right half), with a small light array beside it
  const roofMat = P.m.steel, postMat = P.m.steelLight;
  const box3 = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); be.add(o); return o; };
  const tiers = [{ x0: -1, x1: 20, z0: -0.6, z1: -10, y: H, top: H + 4.4 }, { x0: 3.5, x1: 17, z0: -3.2, z1: -10, y: H + 4.9, top: H + 8.9 }];
  tiers.forEach((t, k) => {
    const w = t.x1 - t.x0, cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2, d = t.z0 - t.z1;
    if (k) box3(w, 0.5, d, cx, t.y - 0.25, cz, P.m.concrete); // floor of the upper tier
    else if (t.x1 > W / 2) box3(t.x1 - W / 2, H, 10, (W / 2 + t.x1) / 2, H / 2, -5, green); // the part that overhangs the building
    box3(w + 1.2, 0.35, d + 1.2, cx, t.top, cz, roofMat);
    box3(w + 1.4, 0.8, 0.25, cx, t.top - 0.25, t.z0 + 0.65, roofMat); // fascia
    for (let px = t.x0; px <= t.x1 + 0.01; px += w / Math.max(1, Math.round(w / 5))) for (const pz of [t.z0, t.z1]) box3(0.22, t.top - t.y, 0.22, px, (t.y + t.top) / 2, pz, postMat);
    const rail = box3(w, 1.0, 0.08, cx, t.y + 0.55, t.z0, new THREE.MeshStandardMaterial({ color: '#1b1f22', transparent: true, opacity: 0.55 }));
    void rail;
  });
  // small light pole with a flood array, just right of the decks
  box3(0.5, 27, 0.5, 22.5, 13.5, -7, postMat);
  box3(5.2, 3.0, 0.4, 22.5, 27.6, -6.6, roofMat);
  be.updateMatrixWorld(true);
  for (const lx of [-1.3, 1.3]) { const v = new THREE.Vector3(22.5 + lx, 27.6, -6.25).applyMatrix4(be.matrixWorld); P.lightBank(v.x, v.y, v.z); }
  const ppl = []; const r = seeded(37);
  tiers.forEach((t, k) => {
    for (let i = 0; i < (k ? 26 : 40); i++) {
      const v = new THREE.Vector3(t.x0 + 0.6 + r() * (t.x1 - t.x0 - 1.2), t.y, t.z0 - 0.7 - r() * 2.4).applyMatrix4(be.matrixWorld);
      ppl.push([v.x, v.y, v.z, be.rotation.y - Math.PI / 2, 0]);
    }
  });
  P.addCrowd(ppl, 37);
}

function flagpole(P, x, z, base, h) {
  add(P, new THREE.CylinderGeometry(0.09, 0.12, h, 8), P.m.steelLight, x, base + h / 2, z);
  const c = document.createElement('canvas'); c.width = 96; c.height = 64;
  const k = c.getContext('2d');
  for (let i = 0; i < 7; i++) { k.fillStyle = i % 2 ? '#f2f0ea' : '#b8312b'; k.fillRect(0, i * 64 / 7, 96, 64 / 7 + 1); }
  k.fillStyle = '#2b3a67'; k.fillRect(0, 0, 40, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const f = add(P, new THREE.PlaneGeometry(3, 2).translate(1.5, 0, 0), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.8 }), x, base + h - 1.1, z);
  f.rotation.y = 0.9;
}

// The big video board in left-center, raised above the arcade on two legs, with stat columns on each side and panels below.
export function scoreboard(P) {
  P.scoreboard = new ScoreboardTexture();
  const [x, z] = at(P, -19, 26);
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.lookAt(0, 0, 0); P.root.add(grp);
  const Y = 35;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(34, 15.9), new THREE.MeshBasicMaterial({ map: P.scoreboard.texture, toneMapped: false }));
  face.position.y = Y; grp.add(face);
  const col = (seed) => {
    const c = document.createElement('canvas'); c.width = 96; c.height = 352; const k = c.getContext('2d'); const r = seeded(seed);
    k.fillStyle = '#0c1216'; k.fillRect(0, 0, 96, 352);
    for (let i = 0; i < 9; i++) {
      k.fillStyle = '#1c2a33'; k.fillRect(6, 8 + i * 38, 84, 32);
      k.fillStyle = i === 0 ? '#fdb913' : '#e9e4d6'; k.fillRect(12, 16 + i * 38, 22 + r() * 18, 16);
      k.fillStyle = '#fdb913'; k.fillRect(62, 16 + i * 38, 20, 16);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  };
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 15.9), col(s > 0 ? 5 : 6)); m.position.set(s * 19.6, Y, 0); grp.add(m); }
  // panels under the board (plain colours, no names)
  const panelCols = ['#e9e6dd', '#2b3f6e', '#e9e6dd', '#2b3f6e'];
  panelCols.forEach((cc, i) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 3.2), new THREE.MeshStandardMaterial({ color: cc, roughness: 0.6, emissive: cc, emissiveIntensity: 0.25 })); p.position.set(-16.5 + i * 11, Y - 10.2, 0.02); grp.add(p); });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(45, 22, 2), P.m.steel); frame.position.set(0, Y - 1.6, -1.1); grp.add(frame);
  const band = new THREE.Mesh(new THREE.BoxGeometry(45.4, 1.4, 2.4), P.m.steelLight); band.position.set(0, Y + 9.6, -1.1); grp.add(band);
  for (const px of [-13, 13]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(2, Y - 12, 2), P.m.steel); leg.position.set(px, (Y - 12) / 2, -1.8); grp.add(leg); }
}

// Tall steel lattice light tower with a bank of lamps on top, facing home plate.
export function lightTower(P, d, ft) {
  const [x, z] = polar(d, ft);
  const H = 60, w = 2.4, step = 3.4;
  const geos = [];
  const bar = (x0, y0, z0, x1, y1, z1, t = 0.16) => {
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), len = a.distanceTo(b);
    const g = new THREE.BoxGeometry(t, len, t);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); geos.push(g);
  };
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * w / 2, b * w / 2]);
  for (const [cx, cz] of c) bar(cx, 0, cz, cx, H, cz, 0.3);
  for (let y = 0; y < H - 0.1; y += step) for (let i = 0; i < 4; i++) {
    const [ax, az] = c[i], [bx, bz] = c[(i + 1) % 4];
    bar(ax, y, az, bx, y + step, bz); bar(bx, y, bz, ax, y + step, az); bar(ax, y + step, az, bx, y + step, bz, 0.12);
  }
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.lookAt(0, 0, 0); P.root.add(grp);
  grp.add(new THREE.Mesh(mergeGeometries(geos), P.m.steelLight));
  const head = new THREE.Mesh(new THREE.BoxGeometry(11, 7, 0.8), P.m.steel); head.position.set(0, H + 3, 0.8); head.rotation.x = -0.18; grp.add(head);
  grp.updateMatrixWorld(true);
  for (const [lx, ly] of [[-3.4, H + 4.6], [0, H + 4.6], [3.4, H + 4.6], [-3.4, H + 1.6], [0, H + 1.6], [3.4, H + 1.6]]) {
    const v = new THREE.Vector3(lx, ly, 1.35).applyMatrix4(grp.matrixWorld); P.lightBank(v.x, v.y, v.z);
  }
}

// Plain padded panels along the outfield wall (no names or ads), so it reads like a real wall.
export function wallPanels(P) {
  const geos = []; const r = seeded(43);
  const cols = ['#21443a', '#294d42', '#21443a', '#2f5548', '#3a5d80', '#21443a', '#7d2b25'];
  for (let i = 0; i < P.wallPts.length - 1; i++) {
    const [ax, az] = P.wallPts[i], [bx, bz] = P.wallPts[i + 1];
    const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len, th = Math.atan2(nx, nz);
    const k = Math.max(1, Math.round(len / 6.2)), seg = len / k;
    for (let j = 0; j < k; j++) {
      const u = (j + 0.5) / k, x = ax + (bx - ax) * u + nx * 0.03, z = az + (bz - az) * u + nz * 0.03;
      const g = new THREE.PlaneGeometry(seg - 0.35, 1.5); g.rotateY(th); g.translate(x, 1.2, z);
      const c = new THREE.Color(cols[Math.floor(r() * cols.length)]); const cc = [];
      for (let v = 0; v < 4; v++) cc.push(c.r, c.g, c.b);
      g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); geos.push(g);
    }
  }
  P.root.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })));
}
