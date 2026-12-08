import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { polar, S2, FT, seeded, strip, offset, pathNormals, resample } from '../park.js?v=20261208a';
import { windowTextures, ScoreboardTexture } from '../textures.js?v=20261208a';

// "Atlanta" park: laid out after the home of Atlanta's MLB club (wall angles and heights, a three-deck grandstand that
// wraps the left-field pole, green seats, a treehouse-style deck in left-center, a three-level brick hall behind the tall
// right-field wall, bullpens behind the outfield walls, a planted batter's eye with evergreens and a waterfall, the big video
// board in center, and mixed-use blocks outside). No names, logos or marks of any team, sponsor or venue.
//
// To add another park: copy this file, change the numbers and structures, and register it in ./index.js.

export const ATLANTA = {
  id: 'atlanta',
  label: 'Atlanta',
  // straight, angled wall segments: [angle from center field (deg, - = left field), distance (ft)]
  wall: [[-45, 335], [-32, 372], [-20, 385], [-8, 402], [0, 400], [8, 402], [20, 375], [32, 350], [45, 325]],
  wallH: [6, 8.7, 8.7, 8.7, 8.7, 8.7, 16, 16], // feet, per segment: low in the left-field corner, tall brick in right
  colors: { seat: '#1d5a3b', pad: '#1b3a33' },
  field: { clay: '#b3613b', track: '#8f5537' },
  build(P) {
    bowl(P);
    rightCenterSeats(P);
    bullpen(P, -21, 'L');
    bullpen(P, 13, 'R');
    buildings(P);
    batterEye(P);
    treehouse(P);
    rightFieldHall(P);
    scoreboard(P);
    leftFieldTower(P);
  },
};

export function bowl(P) {
  // One grandstand: wraps around the left-field foul pole into the left-field corner, behind home, out to the right-field pole.
  // Ordered so the path's left side faces away from the field.
  const path = [];
  for (let d = -24; d >= -44; d -= 4) path.push(polar(d, P.wallFt(d) + 10));
  const off = (s) => THREE.MathUtils.lerp(17, 6, THREE.MathUtils.clamp((s - 20) / 82, 0, 1));
  for (let s = 104; s >= 20; s -= 6) path.push([-s * S2 - off(s) * S2, -s * S2 + off(s) * S2]);
  for (let a = 135; a >= 45; a -= 7.5) { const r = THREE.MathUtils.degToRad(a); path.push([Math.cos(r) * 17, Math.sin(r) * 17]); }
  for (let s = 20; s <= 98; s += 6) path.push([s * S2 + off(s) * S2, -s * S2 + off(s) * S2]);
  const i0 = path.findIndex(([x, z]) => z > -62 && x < 0), i1 = path.length - 1 - [...path].reverse().findIndex(([x, z]) => z > -62 && x > 0);
  P.tieredStand(path, [
    { inset: 0, depth: 15, h0: 1.5, rise: 7.5, fascia: 1.5 },
    { inset: 10, depth: 10, h0: 13.5, rise: 6 },
    { inset: 16, depth: 17, h0: 22, rise: 12.5 },
  ], { canopy: { inset: 18, depth: 24, h: 40, lift: 4, range: [i0, i1] }, seed: 3 });
}

export function rightCenterSeats(P) {
  const path = [];
  for (let d = 20; d >= 7; d -= 2.6) path.push(polar(d, P.wallFt(d) + 30));
  path.reverse();
  // ordered center -> right so the left normal points away from the field
  P.tieredStand(path.reverse(), [{ inset: 0, depth: 13, h0: 3.6, rise: 7, fascia: 3.6 }], { seed: 29, crowd: 0.82 });
}

export function buildings(P) {
  // tall glass office tower beyond left-center, over the mixed-use blocks
  const [x, z] = polar(-27, 780);
  const { map, em } = windowTextures();
  const glass = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.18, metalness: 0.55, color: '#9db7cf' });
  const g = new THREE.BoxGeometry(34, 92, 26);
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const k = f * 4 + v; uv.setXY(k, uv.getX(k) * (f < 2 ? 26 : 34) / 20, uv.getY(k) * 92 / 22); }
  const t = new THREE.Mesh(g, glass); t.position.set(x, 46, z); t.rotation.y = THREE.MathUtils.degToRad(27); P.root.add(t);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(36, 3, 28), P.m.steelLight); crown.position.set(x, 93.5, z); crown.rotation.y = t.rotation.y; P.root.add(crown);
  // mid-rise mixed-use blocks hugging the outfield (shops & apartments beyond the walls)
  const rand = seeded(5);
  for (const [d, f, w, h] of [[-38, 560, 40, 26], [-17, 610, 46, 30], [-8, 660, 36, 22], [14, 700, 44, 26], [26, 640, 40, 24], [52, 470, 30, 20]]) {
    const [bx, bz] = polar(d, f);
    const bg = new THREE.BoxGeometry(w, h, 22);
    const u2 = bg.attributes.uv;
    for (let f2 = 0; f2 < 6; f2++) for (let v = 0; v < 4; v++) { const k = f2 * 4 + v; if (f2 === 2 || f2 === 3) u2.setXY(k, 0.01, 0.01); else u2.setXY(k, u2.getX(k) * (f2 < 2 ? 22 : w) / 28, u2.getY(k) * h / 24); }
    const b = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: '#ffffff', emissiveIntensity: 0.8, roughness: 0.7, color: rand() < 0.5 ? '#d9c6b0' : '#b9a594' }));
    b.position.set(bx, h / 2, bz); b.rotation.y = -THREE.MathUtils.degToRad(d); P.root.add(b);
  }
}

export function batterEye(P) {
  const a = polar(-7, 408), b = polar(6, 408);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const g = new THREE.BoxGeometry(len, 1, 9);
  // sloped planted hill
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) pos.setY(i, pos.getZ(i) < 0 ? 16 : 4);
    else pos.setY(i, 0);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, P.m.foliage);
  m.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
  m.rotation.y = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  m.translateZ(-5);
  P.root.add(m);
  batterEyeGarden(P);
}

export function treehouse(P) {
  const [x, z] = polar(-14, 432);
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = THREE.MathUtils.degToRad(13);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 9), P.m.wood); deck.position.y = 9; grp.add(deck);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(19, 0.4, 10), P.m.steel); roof.position.y = 13.4; grp.add(roof);
  for (const px of [-8.5, -3, 3, 8.5]) for (const pz of [-4, 4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 13.4, 0.5), P.m.wood); post.position.set(px, 6.7, pz); grp.add(post);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(18, 1.0, 0.15), P.m.wood); rail.position.set(0, 9.8, 4.4); grp.add(rail);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(17, 3.2, 0.1), P.m.glass); glow.position.set(0, 11, -4); grp.add(glow);
  // string lights
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd08a' });
  for (let i = 0; i < 24; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), bulbMat);
    b.position.set(-9 + i * 0.78, 12.8 - Math.sin((i / 23) * Math.PI) * 0.6, 4.6); grp.add(b);
  }
  P.root.add(grp);
  // people on the deck
  const ppl = []; const r = seeded(9);
  for (let i = 0; i < 34; i++) {
    const lx = -8 + r() * 16, lz = -3 + r() * 7;
    const v = new THREE.Vector3(lx, 9.3, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), grp.rotation.y).add(grp.position);
    ppl.push([v.x, v.y, v.z, grp.rotation.y - Math.PI / 2, 0]);
  }
  P.addCrowd(ppl, 13);
  // big oaks around it
  const oakMat = new THREE.MeshStandardMaterial({ color: '#3d6b35', roughness: 1, flatShading: true });
  for (const [ox, oz, s] of [[-14, -2, 7], [13, -3, 6.5], [-4, -9, 8], [7, -10, 7.5]]) {
    const v = new THREE.Vector3(ox, 0, oz).applyAxisAngle(new THREE.Vector3(0, 1, 0), grp.rotation.y).add(grp.position);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), oakMat);
    crown.position.set(v.x, 10 + s * 0.6, v.z); crown.scale.y = 0.8; P.root.add(crown);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 10, 6), P.m.wood);
    trunk.position.set(v.x, 5, v.z); P.root.add(trunk);
  }
}

export function rightFieldHall(P) {
  // field-level windows cut into the tall right-field brick wall (seats below the restaurant)
  const win = [];
  for (let d = 22; d <= 44; d += 1) win.push(polar(d, P.wallFt(d) - 0.3));
  const glassMat = new THREE.MeshStandardMaterial({ color: '#1c2a33', roughness: 0.12, metalness: 0.5, emissive: '#ffb878', emissiveIntensity: 0.22, side: THREE.DoubleSide });
  P.root.add(new THREE.Mesh(strip(win, 0.7, win, 3.4), glassMat));
  const mull = [];
  for (const [x, z] of resample(win, 2.4)) { const m = new THREE.BoxGeometry(0.16, 2.8, 0.16); m.translate(x, 2.05, z); mull.push(m); }
  P.root.add(new THREE.Mesh(mergeGeometries(mull), P.m.steel));
  // three-level brick hall behind the tall right-field wall
  const pts = [];
  for (let d = 21; d <= 45; d += 2) pts.push(polar(d, P.wallFt(d) + 1.5));
  const n = pathNormals(pts).map(([x, z]) => [-x, -z]); // ordered left->right, so flip
  const levels = [[0, 5.2], [5.2, 10], [10, 14.8]];
  const geos = [], glassGeos = [], slabGeos = [];
  for (const [y0, y1] of levels) {
    const front = offset(pts, n, y0 === 0 ? 0 : 1.6), back = offset(pts, n, 20);
    if (y0 > 0) {
      slabGeos.push(strip(front, y0, back, y0));
      glassGeos.push(strip(offset(pts, n, 5), y0 + 0.2, offset(pts, n, 5), y1 - 0.4));
    }
  }
  geos.push(strip(offset(pts, n, 20), 0, offset(pts, n, 20), 18, 1 / 2.2, 1 / 2.2));
  const ends = [0, pts.length - 1].map((i) => strip([pts[i], offset([pts[i]], [n[i]], 20)[0]], 0, [pts[i], offset([pts[i]], [n[i]], 20)[0]], 18, 1 / 2.2, 1 / 2.2));
  geos.push(...ends);
  const hall = new THREE.Mesh(mergeGeometries(geos), P.m.brick); hall.material.side = THREE.DoubleSide;
  const slabs = new THREE.Mesh(mergeGeometries(slabGeos), P.m.concrete); slabs.material.side = THREE.DoubleSide;
  const glass = new THREE.Mesh(mergeGeometries(glassGeos), P.m.glass); glass.material.side = THREE.DoubleSide;
  const roof = new THREE.Mesh(strip(offset(pts, n, -0.5), 18, offset(pts, n, 21), 18), P.m.steel); roof.material.side = THREE.DoubleSide;
  for (const m of [hall, slabs, glass, roof]) P.root.add(m);
  // rails & people on each deck
  const ppl = []; const r = seeded(21);
  for (const [y0] of levels.slice(1)) {
    for (const [x, z, yaw] of resample(offset(pts, n, 2.4), 0.8)) if (r() < 0.75) ppl.push([x, y0, z, yaw + Math.PI, 0]);
    const railPts = offset(pts, n, 1.7);
    const rail = new THREE.Mesh(strip(railPts, y0 + 0.2, railPts, y0 + 1.1), new THREE.MeshStandardMaterial({ color: '#1b1f22', transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
    P.root.add(rail);
  }
  for (const [x, z, yaw] of resample(offset(pts, n, 4), 1.2)) if (r() < 0.6) ppl.push([x, 18, z, yaw + Math.PI, 0]);
  P.addCrowd(ppl, 17);
  // umbrellas on the roof deck
  const umb = new THREE.MeshStandardMaterial({ color: '#fdb913', roughness: 0.7 });
  for (const [x, z] of resample(offset(pts, n, 9), 7)) {
    const u = new THREE.Mesh(new THREE.ConeGeometry(2.0, 0.9, 8), umb); u.position.set(x, 20.6, z); P.root.add(u);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6), P.m.steel); pole.position.set(x, 19.3, z); P.root.add(pole);
  }
}

export function scoreboard(P) {
  // big video board centered over the batter's eye
  P.scoreboard = new ScoreboardTexture();
  const [x, z] = polar(0, 470);
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.lookAt(0, 0, 0);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(40, 18.75), new THREE.MeshBasicMaterial({ map: P.scoreboard.texture, toneMapped: false }));
  face.position.y = 33; grp.add(face);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(42.5, 21, 2), P.m.steel); frame.position.set(0, 33, -1.1); grp.add(frame);
  for (const px of [-14, 14]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 24, 1.6), P.m.steel); leg.position.set(px, 12, -1.6); grp.add(leg); }
  P.root.add(grp);
}

// Bullpen behind the outfield wall: two mounds and plates on clay, a back fence, a covered bench and a small LED board above.
export function bullpen(P, deg, side) {
  const g = new THREE.Group();
  const [x, z] = polar(deg, P.wallFt(deg));
  g.position.set(x, 0, z);
  g.rotation.y = -THREE.MathUtils.degToRad(deg); // local -z points away from home plate
  const clay = new THREE.MeshStandardMaterial({ color: '#a85a37', roughness: 0.95 });
  const white = new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: 0.6 });
  const W = 17, D = 8.5;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#467a33', roughness: 1 }));
  floor.position.set(0, 0.015, -D / 2 - 0.6); floor.receiveShadow = true; g.add(floor);
  for (const px of [-4, 4]) {
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, D - 0.6).rotateX(-Math.PI / 2), clay); lane.position.set(px, 0.025, -D / 2 - 0.6); g.add(lane);
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 0.25, 24), clay); mound.position.set(px, 0.13, -D + 1.6); g.add(mound);
    const rubber = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 0.15), white); rubber.position.set(px, 0.27, -D + 1.6); g.add(rubber);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.02, 0.43), white); plate.position.set(px, 0.035, -1.4); g.add(plate);
  }
  // chain-link back fence (semi-transparent) and a covered bench
  const fence = new THREE.Mesh(new THREE.PlaneGeometry(W, 3.2), new THREE.MeshStandardMaterial({ color: '#2d3539', transparent: true, opacity: 0.45, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }));
  fence.position.set(0, 1.6, -D - 0.6); g.add(fence);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(6, 0.5, 0.6), P.m.steel); bench.position.set(side === 'L' ? -5.5 : 5.5, 0.25, -D + 0.1); g.add(bench);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7, 0.15, 2), P.m.steel); roof.position.set(side === 'L' ? -5.5 : 5.5, 2.6, -D + 0.3); g.add(roof);
  for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), P.m.steel); post.position.set((side === 'L' ? -5.5 : 5.5) + sx * 3.3, 1.3, -D + 1.2); g.add(post); }
  // small LED board on posts above the back of the pen
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const k = c.getContext('2d'); k.fillStyle = '#0d1418'; k.fillRect(0, 0, 256, 96);
  k.fillStyle = '#fdb913'; k.font = '900 40px Impact, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.fillText(side === 'L' ? 'VISITORS' : 'HOME', 128, 30); k.fillStyle = '#e9e4d6'; k.font = '700 30px Arial, sans-serif'; k.fillText('BULLPEN', 128, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.25), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  board.position.set(0, 6.2, -D - 0.4); g.add(board);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.7, 0.3), P.m.steel); frame.position.set(0, 6.2, -D - 0.6); g.add(frame);
  for (const sx of [-2, 2]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5, 0.25), P.m.steel); leg.position.set(sx, 2.5, -D - 0.7); g.add(leg); }
  P.root.add(g);
  P.bullpens = P.bullpens || [];
  g.updateMatrixWorld(true);
  P.bullpens.push({ group: g, deg, side, mounds: [-4, 4].map((px) => g.localToWorld(new THREE.Vector3(px, 0.25, -D + 1.6))) });
}

// Three tall evergreens, boulders and a small waterfall on the left side of the batter's eye (kept away from the pitcher's
// release point so it never sits behind the ball).
function batterEyeGarden(P) {
  const needle = new THREE.MeshStandardMaterial({ color: '#203a26', roughness: 1, flatShading: true });
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3524', roughness: 1 });
  for (const [deg, ft, h] of [[-5.4, 428, 11], [4.4, 429, 10], [-1.6, 431, 9.5]]) {
    const [x, z] = polar(deg, ft);
    const base = 4 + Math.max(0, (ft - 408) * FT - 0.5) * (12 / 9); // sits on the sloped planting
    const tiers = [];
    for (let i = 0; i < 4; i++) { const c = new THREE.ConeGeometry(h * (0.3 - i * 0.055), h * 0.42, 9); c.translate(0, h * (0.32 + i * 0.17), 0); tiers.push(c); }
    const tree = new THREE.Mesh(mergeGeometries(tiers), needle); tree.position.set(x, base, z); P.root.add(tree);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, h * 0.4, 6), bark); trunk.position.set(x, base + h * 0.2, z); P.root.add(trunk);
  }
  const rock = new THREE.MeshStandardMaterial({ color: '#7b766d', roughness: 0.95, flatShading: true });
  const rand = seeded(61);
  for (let i = 0; i < 14; i++) {
    const deg = -9.5 + rand() * 4.2, ft = 410 + rand() * 22;
    const [x, z] = polar(deg, ft);
    const r = 0.8 + rand() * 1.6;
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rock);
    b.position.set(x, 0.3 + (ft - 410) * 0.12 + r * 0.4, z); b.rotation.set(rand() * 3, rand() * 3, rand() * 3); b.scale.y = 0.7; P.root.add(b);
  }
  // waterfall: scrolling streaks on a tilted sheet, with a pool of foam at the bottom
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const k = c.getContext('2d'); k.fillStyle = 'rgba(190,220,235,0.55)'; k.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 140; i++) { k.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.6})`; k.fillRect(rand() * 64, rand() * 256, 1 + rand() * 2, 10 + rand() * 40); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(2, 1);
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 8), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.2, emissive: '#9fc6d6', emissiveIntensity: 0.25, depthWrite: false }));
  const [fx, fz] = polar(-8.2, 420);
  fall.position.set(fx, 4.6, fz); fall.lookAt(0, 4.6, 0); fall.rotateX(-0.35); P.root.add(fall);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.4, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#cfe5ee', roughness: 0.15, metalness: 0.1 }));
  const [px, pz] = polar(-8.2, 411); pool.position.set(px, 0.35, pz); P.root.add(pool);
  P.updaters.push((time) => { t.offset.y = time * 1.4; });
}

// Tower in the left-field corner with a square LED board facing the infield.
function leftFieldTower(P) {
  const [x, z] = polar(-41, 520);
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.lookAt(0, 0, 0); P.root.add(grp);
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(9, 52, 9), P.m.brick); shaft.position.y = 26; grp.add(shaft);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(15, 15, 1.6), P.m.steel); frame.position.set(0, 50, 4.6); grp.add(frame);
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const k = c.getContext('2d'); k.fillStyle = '#0d1418'; k.fillRect(0, 0, 256, 256);
  k.fillStyle = '#fdb913'; k.fillRect(10, 10, 236, 236); k.fillStyle = '#10181c'; k.fillRect(22, 22, 212, 212);
  k.fillStyle = '#fdb913'; k.font = '900 120px Impact, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('CL', 128, 112);
  k.fillStyle = '#e9e4d6'; k.font = '700 30px Arial, sans-serif'; k.fillText('PLAY BALL', 128, 196);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 13.5), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  face.position.set(0, 50, 5.45); grp.add(face);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(11, 1.2, 11), P.m.steelLight); cap.position.y = 58.2; grp.add(cap);
}
