import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  detailTexture, fieldLayoutTexture, FIELD_RECT, brickTexture, stoneTexture, windowTextures,
  glowTexture, cloudTexture, foliageTexture, ScoreboardTexture,
} from './textures.js?v=20261207f';

export const FT = 0.3048;
const S2 = Math.SQRT1_2;

// Atlanta-style outfield: straight, angled wall segments. [angle from center (deg, - = left field), distance (ft)]
const WALL = [[-45, 335], [-32, 372], [-20, 385], [-8, 402], [0, 400], [8, 402], [20, 375], [32, 350], [45, 325]];
const WALL_H = [6, 8.7, 8.7, 8.7, 8.7, 8.7, 16, 16]; // feet; low wall in the left-field corner, tall brick in right

export function wallFt(d) {
  let i = WALL.findIndex(([dd]) => dd > d) - 1;
  if (i < 0) i = d <= WALL[0][0] ? 0 : WALL.length - 2;
  i = Math.min(i, WALL.length - 2);
  const [d0, f0] = WALL[i], [d1, f1] = WALL[i + 1];
  return f0 + (f1 - f0) * ((d - d0) / (d1 - d0));
}

export function polar(deg, ft) {
  const a = THREE.MathUtils.degToRad(deg);
  return [Math.sin(a) * ft * FT, -Math.cos(a) * ft * FT];
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Normals pointing to the left of travel; callers order paths so "left" = away from the field.
function pathNormals(path) {
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return [-tz, tx];
  });
}
const offset = (path, normals, d) => path.map((p, i) => [p[0] + normals[i][0] * d, p[1] + normals[i][1] * d]);

function resample(path, step) {
  const out = [];
  let carry = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    let t = carry;
    while (t < len) { const u = t / len; out.push([ax + (bx - ax) * u, az + (bz - az) * u, Math.atan2(bx - ax, bz - az)]); t += step; }
    carry = t - len;
  }
  return out;
}

// Quad strip between two polylines with per-vertex heights. Returns BufferGeometry with length-based UVs.
function strip(a, ya, b, yb, uScale = 1, vScale = 1) {
  const pos = [], uv = [], idx = [];
  let acc = 0;
  for (let i = 0; i < a.length; i++) {
    if (i) acc += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]);
    const yA = typeof ya === 'function' ? ya(i) : ya, yB = typeof yb === 'function' ? yb(i) : yb;
    pos.push(a[i][0], yA, a[i][1], b[i][0], yB, b[i][1]);
    const h = Math.hypot(b[i][0] - a[i][0], yB - yA, b[i][1] - a[i][1]);
    uv.push(acc * uScale, 0, acc * uScale, h * vScale);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Low-poly fan: tapered torso with shoulders and a round head. aHead marks head vertices so each fan
// gets a skin tone of their own instead of a head tinted the same colour as their shirt.
function crowdGeometry() {
  const body = new THREE.CylinderGeometry(0.19, 0.23, 0.6, 6, 1); body.translate(0, 0.4, 0); body.scale(1, 1, 0.75);
  const shoulders = new THREE.SphereGeometry(0.2, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2); shoulders.scale(1.15, 0.45, 0.85); shoulders.translate(0, 0.7, 0);
  const head = new THREE.IcosahedronGeometry(0.12, 0); head.scale(0.95, 1.1, 1); head.translate(0, 0.88, 0.02);
  const parts = [body, shoulders, head].map((g) => (g.index ? g.toNonIndexed() : g));
  parts.forEach((g, k) => {
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3).fill(1), h = new Float32Array(n).fill(k === 2 ? 1 : 0);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aHead', new THREE.BufferAttribute(h, 1));
    g.deleteAttribute('uv');
  });
  const geo = mergeGeometries(parts); geo.computeVertexNormals();
  return geo;
}
const FAN_SKIN = ['#8d5a3b', '#c58c64', '#e0ac85', '#6b4430', '#b37a55', '#f0c4a0', '#9c6644', '#d9a27c'];

const SHIRTS = ['#f2efe8', '#f2efe8', '#e7542b', '#ff6a1f', '#1d6f72', '#2d4f8a', '#c9312c', '#f1c232', '#3e3e44', '#7d9c4a', '#ffffff', '#dfe7ee', '#b44a7a', '#25262b'];

export class Park {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.crowdMats = [];
    this.wallPts = WALL.map(([d, f]) => polar(d, f));
    this.mound = -60.5 * FT;
    const b = 90 * FT;
    this.bases = { first: [b * S2, -b * S2], second: [0, -b * S2 * 2], third: [-b * S2, -b * S2] };
    this.mats();
    this.ground();
    this.infieldDetails();
    this.outfieldWall();
    this.foulPoles();
    this.bowl();
    this.rightCenterSeats();
    this.tower();
    this.batterEye();
    this.treehouse();
    this.rightFieldHall();
    this.scoreboardBuild();
    this.skyline();
    this.trees();
    this.hills();
    this.clouds();
  }

  mats() {
    const brick = brickTexture();
    this.m = {
      brick: new THREE.MeshStandardMaterial({ map: brick, roughness: 0.9 }),
      stone: new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.85 }),
      pad: new THREE.MeshStandardMaterial({ color: '#1e3b33', roughness: 0.75 }),
      cap: new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.6 }),
      steel: new THREE.MeshStandardMaterial({ color: '#2a3236', roughness: 0.45, metalness: 0.6 }),
      steelLight: new THREE.MeshStandardMaterial({ color: '#8e9aa0', roughness: 0.4, metalness: 0.7 }),
      seat: new THREE.MeshStandardMaterial({ color: '#1f5a3a', roughness: 0.7 }),
      concrete: new THREE.MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.95 }),
      chalk: new THREE.MeshStandardMaterial({ color: '#f6f3ea', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      wood: new THREE.MeshStandardMaterial({ color: '#8a5a36', roughness: 0.85 }),
      glass: new THREE.MeshStandardMaterial({ color: '#2b3f4f', roughness: 0.15, metalness: 0.4, emissive: '#ffb46b', emissiveIntensity: 0.35 }),
      foliage: new THREE.MeshStandardMaterial({ map: foliageTexture(), roughness: 1 }),
      lamp: new THREE.MeshBasicMaterial({ color: '#fff6e4' }),
    };
    this.brickTex = brick;
  }

  ground() {
    const layout = fieldLayoutTexture({ wall: this.wallPts, infield: { mound: this.mound, arcR: 95 * FT, bases: this.bases } });
    const detail = detailTexture();
    const mat = new THREE.MeshStandardMaterial({ map: layout, roughness: 0.92 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.detailMap = { value: detail };
      sh.fragmentShader = 'uniform sampler2D detailMap;\n' + sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         vec3 dt = texture2D(detailMap, vMapUv * 260.0).rgb;
         vec3 dt2 = texture2D(detailMap, vMapUv * 37.0).rgb;
         diffuseColor.rgb *= mix(vec3(1.0), dt * 1.7, 0.55) * mix(vec3(1.0), dt2 * 1.7, 0.35);`,
      );
    };
    const size = FIELD_RECT.size;
    const g = new THREE.PlaneGeometry(size, size, 1, 1);
    g.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(FIELD_RECT.x0 + size / 2, 0, FIELD_RECT.z0 + size / 2);
    mesh.receiveShadow = true;
    this.root.add(mesh);
    // outer ground (under stands, beyond)
    const outer = new THREE.Mesh(new THREE.CircleGeometry(700, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#43603a', roughness: 1 }));
    outer.position.y = -0.05; this.root.add(outer);
  }

  infieldDetails() {
    const add = (geo, mat, pos, rotY = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.y = rotY; m.receiveShadow = true; this.root.add(m); return m; };
    // home plate (pentagon), point toward the catcher (+z)
    const shape = new THREE.Shape();
    const w = 8.5 * 0.0254, d = 8.5 * 0.0254;
    shape.moveTo(-w, -d); shape.lineTo(w, -d); shape.lineTo(w, 0); shape.lineTo(0, d); shape.lineTo(-w, 0); shape.closePath();
    const plate = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
    plate.rotateX(Math.PI / 2); plate.translate(0, 0.022, 0);
    add(plate, new THREE.MeshStandardMaterial({ color: '#fbfaf5', roughness: 0.5 }), [0, 0, 0]);
    // batter's boxes + catcher's box (chalk lines as thin boxes)
    const line = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const g = new THREE.BoxGeometry(0.075, 0.004, len + 0.075);
      add(g, this.m.chalk, [(x1 + x2) / 2, 0.003, (z1 + z2) / 2], Math.atan2(x2 - x1, z2 - z1));
    };
    for (const sx of [-1, 1]) {
      const xi = sx * (0.2159 + 0.1524), xo = sx * (0.2159 + 0.1524 + 1.2192);
      const zf = -0.915, zb = 0.915;
      line(xi, zf, xi, zb); line(xo, zf, xo, zb); line(xi, zf, xo, zf); line(xi, zb, xo, zb);
    }
    line(-0.54, 0.915, -0.54, 3.3); line(0.54, 0.915, 0.54, 3.3); line(-0.54, 3.3, 0.54, 3.3);
    // foul lines near home (crisp geometry)
    for (const sx of [-1, 1]) {
      const x1 = sx * 1.6 * S2, z1 = -1.6 * S2, x2 = sx * 26 * S2, z2 = -26 * S2;
      line(x1, z1, x2, z2);
    }
    // pitcher's mound
    const moundGeo = new THREE.CylinderGeometry(1.2, 2.75, 0.254, 40, 1);
    const clay = new THREE.MeshStandardMaterial({ color: '#b0603a', roughness: 0.95 });
    add(moundGeo, clay, [0, 0.127 - 0.001, this.mound]).castShadow = false;
    add(new THREE.BoxGeometry(0.61, 0.03, 0.15), new THREE.MeshStandardMaterial({ color: '#fbfaf5' }), [0, 0.26, this.mound + 0.05]);
    // bases
    for (const k of ['first', 'second', 'third']) {
      const [x, z] = this.bases[k];
      const bm = add(new THREE.BoxGeometry(0.38, 0.08, 0.38), new THREE.MeshStandardMaterial({ color: '#fbfaf5', roughness: 0.6 }), [x, 0.04, z], Math.PI / 4);
      bm.castShadow = true;
    }
  }

  outfieldWall() {
    const geos = [], capGeos = [], brickGeos = [];
    const pts = this.wallPts;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const h = WALL_H[i] * FT;
      const g = new THREE.BoxGeometry(len + 0.3, h, 0.5);
      g.translate(0, h / 2, -0.25);
      const rot = new THREE.Matrix4().makeRotationY(Math.atan2(-(bz - az), bx - ax));
      const tr = new THREE.Matrix4().makeTranslation((ax + bx) / 2, 0, (az + bz) / 2);
      // push wall to sit just outside the line
      const n = [-(bz - az) / len, (bx - ax) / len];
      g.applyMatrix4(rot); g.applyMatrix4(tr);
      void n;
      (WALL_H[i] > 10 ? brickGeos : geos).push(g);
      const c = new THREE.BoxGeometry(len + 0.3, 0.12, 0.62);
      c.translate(0, h + 0.06, -0.25); c.applyMatrix4(rot); c.applyMatrix4(tr);
      capGeos.push(c);
    }
    const wall = new THREE.Mesh(mergeGeometries(geos), this.m.pad);
    const bwall = new THREE.Mesh(mergeGeometries(brickGeos), this.m.brick);
    // brick UVs: world-scale
    this.worldUV(bwall.geometry, 2.2);
    const cap = new THREE.Mesh(mergeGeometries(capGeos), this.m.cap);
    for (const m of [wall, bwall, cap]) { m.receiveShadow = true; this.root.add(m); }
  }

  worldUV(geo, scale) {
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const nx = Math.abs(n.getX(i)), nz = Math.abs(n.getZ(i));
      const u = nx > nz ? p.getZ(i) : p.getX(i);
      uv.setXY(i, u / scale, p.getY(i) / scale);
    }
    uv.needsUpdate = true;
  }

  foulPoles() {
    const mat = new THREE.MeshStandardMaterial({ color: '#ffc93c', emissive: '#ff9d1c', emissiveIntensity: 0.25, roughness: 0.5 });
    for (const [d, f] of [WALL[0], WALL[WALL.length - 1]]) {
      const [x, z] = polar(d, f + 2);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 30, 12), mat);
      pole.position.set(x, 15, z); this.root.add(pole);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.05, 22, 1.4), mat);
      const s = Math.sign(d);
      screen.position.set(x + s * 0.5 * S2, 18, z + 0.5 * S2);
      screen.rotation.y = s * Math.PI / 4;
      this.root.add(screen);
    }
  }

  // Tiered seating along a path. tiers: {inset, depth, h0, rise}
  tieredStand(path, tiers, { canopy = null, crowd = 0.86, seed = 1 } = {}) {
    const n = pathNormals(path);
    const rand = seeded(seed);
    const rakeGeos = [], fasciaGeos = [], backGeos = [];
    const people = [];
    for (const t of tiers) {
      const inner = offset(path, n, t.inset), outer = offset(path, n, t.inset + t.depth);
      rakeGeos.push(strip(inner, t.h0, outer, t.h0 + t.rise, 0.5, 0.5));
      const below = offset(path, n, t.inset - 0.05);
      fasciaGeos.push(strip(below, t.h0 - (t.fascia ?? 3), below, t.h0 + 1.0, 1 / 2.2, 1 / 2.2));
      backGeos.push(strip(outer, t.h0 + t.rise - 0.5, outer, t.h0 + t.rise + 3.2, 1 / 2.2, 1 / 2.2));
      const rows = Math.floor(t.depth / 0.92);
      for (let r = 0; r < rows; r++) {
        const d = t.inset + (r + 0.6) * (t.depth / rows);
        const y = t.h0 + t.rise * ((r + 0.6) / rows);
        for (const [x, z, yaw] of resample(offset(path, n, d), 0.62)) {
          if (rand() > crowd) continue;
          people.push([x, y, z, yaw, rand()]);
        }
      }
    }
    const rake = new THREE.Mesh(mergeGeometries(rakeGeos), this.m.seat);
    const fascia = new THREE.Mesh(mergeGeometries(fasciaGeos), this.m.brick);
    const back = new THREE.Mesh(mergeGeometries(backGeos), this.m.stone);
    for (const m of [rake, fascia, back]) { m.material.side = THREE.DoubleSide; this.root.add(m); }
    this.addCrowd(people, seed);
    if (canopy) {
      if (canopy.range) { path = path.slice(canopy.range[0], canopy.range[1] + 1); n.splice(0, n.length, ...n.slice(canopy.range[0], canopy.range[1] + 1)); }
      const inner = offset(path, n, canopy.inset), outer = offset(path, n, canopy.inset + canopy.depth);
      const roof = new THREE.Mesh(strip(inner, canopy.h, outer, canopy.h + canopy.lift), this.m.steel);
      roof.material.side = THREE.DoubleSide;
      this.root.add(roof);
      const edge = offset(path, n, canopy.inset - 0.2);
      const band = new THREE.Mesh(strip(edge, canopy.h - 1.8, edge, canopy.h + 0.4), this.m.steelLight);
      band.material.side = THREE.DoubleSide;
      this.root.add(band);
      // columns
      const colGeos = [];
      for (const [x, z] of resample(offset(path, n, canopy.inset + canopy.depth - 2), 22)) {
        const c = new THREE.CylinderGeometry(0.5, 0.5, canopy.h + canopy.lift, 8);
        c.translate(x, (canopy.h + canopy.lift) / 2, z); colGeos.push(c);
      }
      if (colGeos.length) this.root.add(new THREE.Mesh(mergeGeometries(colGeos), this.m.steel));
      // light banks with glow
      for (const [x, z] of resample(offset(path, n, canopy.inset + 0.5), 9)) this.lightBank(x, canopy.h - 0.6, z);
    }
  }

  addCrowd(people, seed) {
    if (!people.length) return;
    const geo = crowdGeometry();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = { value: 0 };
      this.crowdMats.push(sh);
      sh.vertexShader = 'uniform float uTime;\nattribute float aHead;\nattribute vec3 aSkin;\n' + sh.vertexShader.replace(
        '#include <color_vertex>', '#include <color_vertex>\n vColor.xyz = mix(vColor.xyz, aSkin, aHead);',
      ).replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float ph = float(gl_InstanceID) * 1.731;
         transformed.y += max(0.0, sin(uTime * 2.2 + ph)) * 0.035 * step(0.86, fract(ph * 0.37));`,
      );
    };
    const mesh = new THREE.InstancedMesh(geo, mat, people.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), c = new THREE.Color();
    const rand = seeded(seed * 97);
    const skin = new Float32Array(people.length * 3), sc = new THREE.Color();
    people.forEach(([x, y, z, yaw], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + Math.PI / 2);
      const k = 0.92 + rand() * 0.16;
      s.set(k, k * (0.95 + rand() * 0.12), k);
      m4.compose(new THREE.Vector3(x, y, z), q, s);
      mesh.setMatrixAt(i, m4);
      c.set(SHIRTS[Math.floor(rand() * SHIRTS.length)]);
      mesh.setColorAt(i, c);
      sc.set(FAN_SKIN[Math.floor(rand() * FAN_SKIN.length)]); skin.set([sc.r, sc.g, sc.b], i * 3);
    });
    geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skin, 3));
    mesh.frustumCulled = false;
    this.root.add(mesh);
  }

  lightBank(x, y, z) {
    if (!this.glowMat) {
      this.glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: '#fff1d6', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      this.lampGeo = new THREE.BoxGeometry(3.2, 1.6, 0.4);
    }
    const lamp = new THREE.Mesh(this.lampGeo, this.m.lamp);
    lamp.position.set(x, y, z); lamp.lookAt(0, 0, -20);
    this.root.add(lamp);
    const sp = new THREE.Sprite(this.glowMat);
    sp.position.set(x, y, z); sp.scale.setScalar(9);
    this.root.add(sp);
  }

  bowl() {
    // One grandstand: wraps around the left-field foul pole into the left-field corner, behind home, out to the right-field pole.
    // Ordered so the path's left side faces away from the field.
    const path = [];
    for (let d = -24; d >= -44; d -= 4) path.push(polar(d, wallFt(d) + 10));
    const off = (s) => THREE.MathUtils.lerp(17, 6, THREE.MathUtils.clamp((s - 20) / 82, 0, 1));
    for (let s = 104; s >= 20; s -= 6) path.push([-s * S2 - off(s) * S2, -s * S2 + off(s) * S2]);
    for (let a = 135; a >= 45; a -= 7.5) { const r = THREE.MathUtils.degToRad(a); path.push([Math.cos(r) * 17, Math.sin(r) * 17]); }
    for (let s = 20; s <= 98; s += 6) path.push([s * S2 + off(s) * S2, -s * S2 + off(s) * S2]);
    const i0 = path.findIndex(([x, z]) => z > -62 && x < 0), i1 = path.length - 1 - [...path].reverse().findIndex(([x, z]) => z > -62 && x > 0);
    this.tieredStand(path, [
      { inset: 0, depth: 15, h0: 1.5, rise: 7.5, fascia: 1.5 },
      { inset: 10, depth: 10, h0: 13.5, rise: 6 },
      { inset: 16, depth: 17, h0: 22, rise: 12.5 },
    ], { canopy: { inset: 18, depth: 24, h: 40, lift: 4, range: [i0, i1] }, seed: 3 });
  }

  rightCenterSeats() {
    const path = [];
    for (let d = 20; d >= 9; d -= 2.75) path.push(polar(d, wallFt(d) + 6));
    path.reverse();
    // ordered center -> right so the left normal points away from the field
    this.tieredStand(path.reverse(), [{ inset: 0, depth: 13, h0: 3.0, rise: 7, fascia: 3 }], { seed: 29, crowd: 0.82 });
  }

  tower() {
    // tall glass office tower just to the right of center field, beyond the park
    const [x, z] = polar(17, 760);
    const { map, em } = windowTextures();
    const glass = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.18, metalness: 0.55, color: '#9db7cf' });
    const g = new THREE.BoxGeometry(34, 92, 26);
    const uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const k = f * 4 + v; uv.setXY(k, uv.getX(k) * (f < 2 ? 26 : 34) / 20, uv.getY(k) * 92 / 22); }
    const t = new THREE.Mesh(g, glass); t.position.set(x, 46, z); t.rotation.y = -THREE.MathUtils.degToRad(17); this.root.add(t);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(36, 3, 28), this.m.steelLight); crown.position.set(x, 93.5, z); crown.rotation.y = t.rotation.y; this.root.add(crown);
    // mid-rise mixed-use blocks hugging the outfield (shops & apartments beyond the walls)
    const rand = seeded(5);
    for (const [d, f, w, h] of [[-36, 560, 40, 26], [-24, 600, 46, 32], [-12, 640, 36, 22], [28, 600, 44, 28], [40, 520, 36, 24], [52, 470, 30, 20]]) {
      const [bx, bz] = polar(d, f);
      const bg = new THREE.BoxGeometry(w, h, 22);
      const u2 = bg.attributes.uv;
      for (let f2 = 0; f2 < 6; f2++) for (let v = 0; v < 4; v++) { const k = f2 * 4 + v; if (f2 === 2 || f2 === 3) u2.setXY(k, 0.01, 0.01); else u2.setXY(k, u2.getX(k) * (f2 < 2 ? 22 : w) / 28, u2.getY(k) * h / 24); }
      const b = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: '#ffffff', emissiveIntensity: 0.8, roughness: 0.7, color: rand() < 0.5 ? '#d9c6b0' : '#b9a594' }));
      b.position.set(bx, h / 2, bz); b.rotation.y = -THREE.MathUtils.degToRad(d); this.root.add(b);
    }
  }



  batterEye() {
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
    const m = new THREE.Mesh(g, this.m.foliage);
    m.material.map.repeat.set(4, 2);
    m.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
    m.rotation.y = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    m.translateZ(-5);
    this.root.add(m);
  }

  treehouse() {
    const [x, z] = polar(-14, 432);
    const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = THREE.MathUtils.degToRad(13);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(18, 0.6, 9), this.m.wood); deck.position.y = 9; grp.add(deck);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(19, 0.4, 10), this.m.steel); roof.position.y = 13.4; grp.add(roof);
    for (const px of [-8.5, -3, 3, 8.5]) for (const pz of [-4, 4]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 13.4, 0.5), this.m.wood); post.position.set(px, 6.7, pz); grp.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(18, 1.0, 0.15), this.m.wood); rail.position.set(0, 9.8, 4.4); grp.add(rail);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(17, 3.2, 0.1), this.m.glass); glow.position.set(0, 11, -4); grp.add(glow);
    // string lights
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd08a' });
    for (let i = 0; i < 24; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), bulbMat);
      b.position.set(-9 + i * 0.78, 12.8 - Math.sin((i / 23) * Math.PI) * 0.6, 4.6); grp.add(b);
    }
    this.root.add(grp);
    // people on the deck
    const ppl = []; const r = seeded(9);
    for (let i = 0; i < 34; i++) {
      const lx = -8 + r() * 16, lz = -3 + r() * 7;
      const v = new THREE.Vector3(lx, 9.3, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), grp.rotation.y).add(grp.position);
      ppl.push([v.x, v.y, v.z, grp.rotation.y - Math.PI / 2, 0]);
    }
    this.addCrowd(ppl, 13);
    // big oaks around it
    const oakMat = new THREE.MeshStandardMaterial({ color: '#3d6b35', roughness: 1, flatShading: true });
    for (const [ox, oz, s] of [[-14, -2, 7], [13, -3, 6.5], [-4, -9, 8], [7, -10, 7.5]]) {
      const v = new THREE.Vector3(ox, 0, oz).applyAxisAngle(new THREE.Vector3(0, 1, 0), grp.rotation.y).add(grp.position);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), oakMat);
      crown.position.set(v.x, 10 + s * 0.6, v.z); crown.scale.y = 0.8; this.root.add(crown);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 10, 6), this.m.wood);
      trunk.position.set(v.x, 5, v.z); this.root.add(trunk);
    }
  }

  rightFieldHall() {
    // field-level windows cut into the tall right-field brick wall (seats below the restaurant)
    const win = [];
    for (let d = 22; d <= 44; d += 1) win.push(polar(d, wallFt(d) - 0.3));
    const glassMat = new THREE.MeshStandardMaterial({ color: '#1c2a33', roughness: 0.12, metalness: 0.5, emissive: '#ffb878', emissiveIntensity: 0.22, side: THREE.DoubleSide });
    this.root.add(new THREE.Mesh(strip(win, 0.7, win, 3.4), glassMat));
    const mull = [];
    for (const [x, z] of resample(win, 2.4)) { const m = new THREE.BoxGeometry(0.16, 2.8, 0.16); m.translate(x, 2.05, z); mull.push(m); }
    this.root.add(new THREE.Mesh(mergeGeometries(mull), this.m.steel));
    // three-level brick hall behind the tall right-field wall
    const pts = [];
    for (let d = 21; d <= 45; d += 2) pts.push(polar(d, wallFt(d) + 1.5));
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
    const hall = new THREE.Mesh(mergeGeometries(geos), this.m.brick); hall.material.side = THREE.DoubleSide;
    const slabs = new THREE.Mesh(mergeGeometries(slabGeos), this.m.concrete); slabs.material.side = THREE.DoubleSide;
    const glass = new THREE.Mesh(mergeGeometries(glassGeos), this.m.glass); glass.material.side = THREE.DoubleSide;
    const roof = new THREE.Mesh(strip(offset(pts, n, -0.5), 18, offset(pts, n, 21), 18), this.m.steel); roof.material.side = THREE.DoubleSide;
    for (const m of [hall, slabs, glass, roof]) this.root.add(m);
    // rails & people on each deck
    const ppl = []; const r = seeded(21);
    for (const [y0] of levels.slice(1)) {
      for (const [x, z, yaw] of resample(offset(pts, n, 2.4), 0.8)) if (r() < 0.75) ppl.push([x, y0, z, yaw + Math.PI, 0]);
      const railPts = offset(pts, n, 1.7);
      const rail = new THREE.Mesh(strip(railPts, y0 + 0.2, railPts, y0 + 1.1), new THREE.MeshStandardMaterial({ color: '#1b1f22', transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
      this.root.add(rail);
    }
    for (const [x, z, yaw] of resample(offset(pts, n, 4), 1.2)) if (r() < 0.6) ppl.push([x, 18, z, yaw + Math.PI, 0]);
    this.addCrowd(ppl, 17);
    // umbrellas on the roof deck
    const umb = new THREE.MeshStandardMaterial({ color: '#fdb913', roughness: 0.7 });
    for (const [x, z] of resample(offset(pts, n, 9), 7)) {
      const u = new THREE.Mesh(new THREE.ConeGeometry(2.0, 0.9, 8), umb); u.position.set(x, 20.6, z); this.root.add(u);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6), this.m.steel); pole.position.set(x, 19.3, z); this.root.add(pole);
    }
  }

  scoreboardBuild() {
    // big video board centered over the batter's eye
    this.scoreboard = new ScoreboardTexture();
    const [x, z] = polar(0, 470);
    const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.lookAt(0, 0, 0);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(40, 18.75), new THREE.MeshBasicMaterial({ map: this.scoreboard.texture, toneMapped: false }));
    face.position.y = 33; grp.add(face);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(42.5, 21, 2), this.m.steel); frame.position.set(0, 33, -1.1); grp.add(frame);
    for (const px of [-14, 14]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 24, 1.6), this.m.steel); leg.position.set(px, 12, -1.6); grp.add(leg); }
    this.root.add(grp);
  }

  skyline() {
    const { map, em } = windowTextures();
    const rand = seeded(41);
    const geos = [];
    for (let i = 0; i < 46; i++) {
      const ang = THREE.MathUtils.degToRad(-75 + rand() * 150);
      const r = 205 + rand() * 120;
      const w = 18 + rand() * 26, d = 16 + rand() * 20, h = 14 + rand() * (Math.abs(ang) < 0.5 ? 26 : 48);
      const g = new THREE.BoxGeometry(w, h, d);
      const uv = g.attributes.uv;
      // faces: px nx py ny pz nz (4 verts each)
      for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
        const i2 = f * 4 + v;
        const span = f < 2 ? d : w;
        if (f === 2 || f === 3) uv.setXY(i2, 0.01, 0.01);
        else uv.setXY(i2, uv.getX(i2) * span / 28 + rand() * 0, uv.getY(i2) * h / 24);
      }
      g.translate(0, h / 2, 0);
      g.rotateY(-ang);
      g.translate(Math.sin(ang) * r, 0, -Math.cos(ang) * r);
      geos.push(g);
    }
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.6 });
    this.root.add(new THREE.Mesh(mergeGeometries(geos), mat));
  }

  trees() {
    const cone = new THREE.ConeGeometry(1, 1, 7); cone.translate(0, 0.5, 0);
    const parts = [];
    for (const [y, s] of [[0.25, 1], [0.5, 0.78], [0.72, 0.55]]) { const c = cone.clone(); c.scale(s, 0.42, s); c.translate(0, y, 0); parts.push(c); }
    const trunk = new THREE.CylinderGeometry(0.06, 0.09, 0.3, 5); trunk.translate(0, 0.15, 0);
    const geo = mergeGeometries([...parts, trunk]);
    const rand = seeded(57);
    const spots = [];
    for (let i = 0; i < 420; i++) {
      const ang = THREE.MathUtils.degToRad(-80 + rand() * 160);
      const r = 160 + rand() * 210;
      spots.push([Math.sin(ang) * r, -Math.cos(ang) * r, 12 + rand() * 14]);
    }
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#2f5b35', roughness: 1, flatShading: true }), spots.length);
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    spots.forEach(([x, z, h], i) => {
      m4.makeScale(h * 0.32, h, h * 0.32); m4.setPosition(x, 0, z);
      mesh.setMatrixAt(i, m4);
      c.setHSL(0.3 + rand() * 0.05, 0.35 + rand() * 0.15, 0.2 + rand() * 0.08);
      mesh.setColorAt(i, c);
    });
    this.root.add(mesh);
  }

  hills() {
    const g = new THREE.CylinderGeometry(900, 900, 1, 96, 1, true, 0, Math.PI * 2);
    const pos = [], idx = [];
    const seg = 128;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const h = 38 + Math.sin(a * 3.1) * 14 + Math.sin(a * 7.3 + 1) * 8 + Math.sin(a * 13.7) * 4;
      const r = 620;
      pos.push(Math.sin(a) * r, -2, -Math.cos(a) * r, Math.sin(a) * (r + 60), h, -Math.cos(a) * (r + 60));
      if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
    }
    void g;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#4d6a52', roughness: 1, side: THREE.DoubleSide }));
    this.root.add(m);
  }

  clouds() {
    const rand = seeded(77);
    this.cloudSprites = [];
    for (let i = 0; i < 9; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: cloudTexture(i + 1), transparent: true, depthWrite: false, fog: false, color: new THREE.Color().setHSL(0.03 + rand() * 0.04, 0.7, 0.82) });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(420, 150), mat);
      const ang = THREE.MathUtils.degToRad(-70 + rand() * 140);
      const r = 900 + rand() * 500;
      p.position.set(Math.sin(ang) * r, 160 + rand() * 220, -Math.cos(ang) * r);
      p.lookAt(0, 0, 0);
      p.scale.setScalar(0.8 + rand() * 0.9);
      this.root.add(p);
      this.cloudSprites.push(p);
    }
  }

  update(t) {
    for (const sh of this.crowdMats) sh.uniforms.uTime.value = t;
  }
}
