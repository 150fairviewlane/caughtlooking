import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  stoneTexture, glowTexture, windowTextures, seatTexture, stepsTexture, ribbonTexture, concourseTexture, deckTexture,
} from './textures.js?v=20261223b';

import { addCrowd, crowdTime, crowdCheer } from './crowd.js?v=20261223b';
import { groundMaterial } from './ground.js?v=20261223b';

export const FT = 0.3048;
export const S2 = Math.SQRT1_2;

export function polar(deg, ft) {
  const a = THREE.MathUtils.degToRad(deg);
  return [Math.sin(a) * ft * FT, -Math.cos(a) * ft * FT];
}

const ASSET = (f) => new URL('../../assets/' + f, import.meta.url).href;
const texLoader = new THREE.TextureLoader();
// Real CC0 photo textures (see CREDITS.md). Loaded once and shared.
const texCache = new Map();
export function photoTex(file, { srgb = true, repeat = 1 } = {}) {
  const key = file + repeat;
  if (texCache.has(key)) return texCache.get(key);
  let done; const loaded = new Promise((r) => { done = r; });
  const t = texLoader.load(ASSET('tex/' + file), done, undefined, done);
  t.userData.loaded = loaded;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.repeat.set(repeat, repeat);
  texCache.set(key, t);
  return t;
}

export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Normals pointing to the left of travel; callers order paths so "left" = away from the field.
export function pathNormals(path) {
  return path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return [-tz, tx];
  });
}
export const offset = (path, normals, d) => path.map((p, i) => [p[0] + normals[i][0] * d, p[1] + normals[i][1] * d]);

export function resample(path, step) {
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

const pathLen = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

// Quad strip between two polylines with per-vertex heights. Returns BufferGeometry with length-based UVs.
export function strip(a, ya, b, yb, uScale = 1, vScale = 1) {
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

// Brick seen from across a ballpark: calm the photo's repeating blotches and add broad natural variation instead.
export function masonry(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWPos;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float far = smoothstep(15.0, 90.0, length(vViewPosition));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.262, 0.112, 0.068) * diffuse, mix(0.35, 0.8, far));
        float course = 0.5 + 0.5 * sin(vWPos.y * 5.2);
        diffuseColor.rgb *= 0.94 + 0.10 * sin(vWPos.x * 0.23 + sin(vWPos.z * 0.31) * 1.7) * sin(vWPos.z * 0.19 + vWPos.y * 0.5) + 0.05 * course; }`);
  };
  m.customProgramCacheKey = () => 'cl-masonry';
  return m;
}
function concourseMaterial() {
  const t = concourseTexture();
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.9, side: THREE.DoubleSide });
}

export class Park {
  // cfg: a park description from ./parks/ (walls, colours and a build() that adds the park's own structures)
  constructor(scene, renderer, cfg) {
    this.scene = scene;
    this.renderer = renderer;
    this.cfg = cfg;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.updaters = [];
    this.bench = []; // teammates in the dugouts and bullpens (see extras.js)
    this.wall = cfg.wall;
    this.wallH = cfg.wallH;
    this.wallPts = cfg.wall.map(([d, f]) => polar(d, f));
    this.mound = -60.5 * FT;
    const b = 90 * FT;
    this.bases = { first: [b * S2, -b * S2], second: [0, -b * S2 * 2], third: [-b * S2, -b * S2] };
    this.mats();
    this.ground();
    this.infieldDetails();
    this.outfieldWall();
    this.foulPoles();
    cfg.build(this);
    if (cfg.skyline !== false) this.skyline();
    if (cfg.trees !== false) this.trees();
    this.hills();
    if (this.lampAt) { const all = new THREE.InstancedMesh(this.lampGeo, this.m.lamp, this.lampAt.length); this.lampAt.forEach((m, i) => all.setMatrixAt(i, m)); this.root.add(all); }
  }

  // wall distance (feet) at an angle from straight-away center field (degrees, - = left field)
  wallFt(d) {
    const W = this.wall;
    let i = W.findIndex(([dd]) => dd > d) - 1;
    if (i < 0) i = d <= W[0][0] ? 0 : W.length - 2;
    i = Math.min(i, W.length - 2);
    const [d0, f0] = W[i], [d1, f1] = W[i + 1];
    return f0 + (f1 - f0) * ((d - d0) / (d1 - d0));
  }

  mats() {
    const c = this.cfg.colors || {};
    const brickMap = photoTex('brick.jpg', { repeat: 1.8 }), brickN = photoTex('brick-n.jpg', { srgb: false, repeat: 1.8 });
    this.m = {
      brick: masonry(new THREE.MeshStandardMaterial({ map: brickMap, normalMap: brickN, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.88, color: c.brickTint || '#ffffff' })),
      stone: new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.85 }),
      pad: new THREE.MeshStandardMaterial({ color: c.pad || '#1e3b33', roughness: 0.75 }),
      cap: new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.6 }),
      steel: new THREE.MeshStandardMaterial({ color: '#2a3236', roughness: 0.45, metalness: 0.6 }),
      roof: new THREE.MeshStandardMaterial({ color: '#30373b', roughness: 0.75, metalness: 0.25, side: THREE.DoubleSide }),
      roofEdge: new THREE.MeshStandardMaterial({ color: '#262c30', roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide }),
      steelLight: new THREE.MeshStandardMaterial({ color: '#8e9aa0', roughness: 0.4, metalness: 0.7 }),
      brick2: masonry(new THREE.MeshStandardMaterial({ map: brickMap, normalMap: brickN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.9, side: THREE.DoubleSide })),
      seat: new THREE.MeshStandardMaterial({ map: seatTexture(c.seat || '#1f5a3a'), vertexColors: true, roughness: 0.65, side: THREE.DoubleSide }),
      steps: new THREE.MeshStandardMaterial({ map: stepsTexture(), vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
      ribbon: new THREE.MeshBasicMaterial({ map: ribbonTexture(c.ribbon), side: THREE.DoubleSide }),
      railGlass: new THREE.MeshStandardMaterial({ color: '#9fb4bd', roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
      steelLight2: new THREE.MeshStandardMaterial({ color: '#c9ced0', roughness: 0.45, metalness: 0.4, side: THREE.DoubleSide }),
      soffit: new THREE.MeshStandardMaterial({ color: '#5d6163', roughness: 0.9, emissive: '#3a3026', emissiveIntensity: 0.35, side: THREE.DoubleSide }),
      hall: concourseMaterial(),
      truss: new THREE.MeshStandardMaterial({ color: '#8d979c', roughness: 0.6, metalness: 0.3, emissive: '#4b5257', emissiveIntensity: 0.25, side: THREE.DoubleSide }),
      roofUnder: new THREE.MeshStandardMaterial({ map: deckTexture(), color: '#a9b0b3', roughness: 0.8, emissive: '#8a8478', emissiveIntensity: 0.4, side: THREE.DoubleSide }),
      concrete: new THREE.MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.95 }),
      wood: new THREE.MeshStandardMaterial({ color: '#8a5a36', roughness: 0.85 }),
      glass: new THREE.MeshStandardMaterial({ color: '#2b3f4f', roughness: 0.15, metalness: 0.4, emissive: '#ffb46b', emissiveIntensity: 0.35 }),
      foliage: new THREE.MeshStandardMaterial({ map: photoTex('grass.jpg', { repeat: 3 }), color: '#3f5a37', roughness: 1 }),
      lamp: new THREE.MeshBasicMaterial({ color: '#fff6e4' }),
    };
  }

  ground() {
    const mat = (this.groundMat = groundMaterial({ photo: photoTex, wall: this.wallPts, mound: this.mound, colors: this.cfg.field }));
    const g = new THREE.PlaneGeometry(190, 190, 1, 1).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(0, 0, -62);
    mesh.receiveShadow = true;
    this.root.add(mesh);
    // outer ground (under stands, beyond)
    const outer = new THREE.Mesh(new THREE.CircleGeometry(700, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a5e3c', roughness: 1 }));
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
    // pitcher's mound: a smooth 10-inch hill with a flat table on top, in the same clay as the infield
    const prof = [];
    for (let i = 0; i <= 24; i++) { const r = (i / 24) * 2.85, k = THREE.MathUtils.clamp((r - 0.75) / 2.05, 0, 1); prof.push(new THREE.Vector2(Math.max(r, 0.001), 0.256 * (1 - k * k * (3 - 2 * k)) - 0.002)); }
    const hill = new THREE.LatheGeometry(prof.reverse(), 56); hill.computeVertexNormals();
    add(hill, this.groundMat, [0, 0, this.mound]);
    add(new THREE.BoxGeometry(0.61, 0.03, 0.15), new THREE.MeshStandardMaterial({ color: '#f3f0e6', roughness: 0.7 }), [0, 0.256, this.mound + 0.05]);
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
      const h = this.wallH[i] * FT;
      const g = new THREE.BoxGeometry(len + 0.3, h, 0.5);
      g.translate(0, h / 2, -0.25);
      const rot = new THREE.Matrix4().makeRotationY(Math.atan2(-(bz - az), bx - ax));
      const tr = new THREE.Matrix4().makeTranslation((ax + bx) / 2, 0, (az + bz) / 2);
      // push wall to sit just outside the line
      const n = [-(bz - az) / len, (bx - ax) / len];
      g.applyMatrix4(rot); g.applyMatrix4(tr);
      void n;
      (this.wallH[i] > 10 ? brickGeos : geos).push(g);
      const c = new THREE.BoxGeometry(len + 0.3, 0.12, 0.62);
      c.translate(0, h + 0.06, -0.25); c.applyMatrix4(rot); c.applyMatrix4(tr);
      capGeos.push(c);
    }
    const wall = new THREE.Mesh(mergeGeometries(geos), this.m.pad);
    const cap = new THREE.Mesh(mergeGeometries(capGeos), this.m.cap);
    const parts = [wall, cap];
    if (brickGeos.length) {
      const bwall = new THREE.Mesh(mergeGeometries(brickGeos), this.cfg.tallWall === 'pad' ? this.m.pad : this.m.brick);
      this.worldUV(bwall.geometry, 2.2); // brick UVs: world-scale
      parts.push(bwall);
    }
    for (const m of parts) { m.receiveShadow = true; this.root.add(m); }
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
    for (const [d, f] of [this.wall[0], this.wall[this.wall.length - 1]]) {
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

  // Tiered seating along a path. tiers: {inset, depth, h0, rise}. Upper decks get an LED ribbon on the front edge, a glass
  // rail, and a lit concourse behind the seats below; aisles with steps cut the rows into sections.
  tieredStand(path, tiers, { canopy = null, crowd = 0.86, seed = 1 } = {}) {
    const n = pathNormals(path);
    const rand = seeded(seed);
    const G = { rake: [], front: [], ribbon: [], rail: [], capRail: [], under: [], hall: [], aisle: [] };
    const people = [];
    // distance along the path, so aisles line up on every deck
    const AISLE = 12.5, AW = 0.75;
    const rowSpots = (d, step) => { let s = 0, last = null; const out = []; for (const p of resample(offset(path, n, d), step)) { if (last) s += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; out.push([...p, s]); } return out; };
    tiers.forEach((t, ti) => {
      const next = tiers[ti + 1];
      const inner = offset(path, n, t.inset), outer = offset(path, n, t.inset + t.depth);
      // seats: brightness drops toward the back where the deck above shades them
      const lightAt = (d) => (next ? 1 - 0.62 * THREE.MathUtils.smoothstep(d, next.inset - 1.5, next.inset + 5) : canopy ? 1 - 0.3 * THREE.MathUtils.smoothstep(d, canopy.inset, canopy.inset + canopy.depth) : 1);
      const rows = Math.floor(t.depth / 0.92), slope = Math.hypot(t.depth, t.rise);
      const BANDS = 5;
      for (let b = 0; b < BANDS; b++) {
        const u0 = b / BANDS, u1 = (b + 1) / BANDS, d0 = t.inset + t.depth * u0, d1 = t.inset + t.depth * u1;
        const g = strip(offset(path, n, d0), t.h0 + t.rise * u0, offset(path, n, d1), t.h0 + t.rise * u1, 1 / 2.48, 1);
        const uv = g.attributes.uv, cc = new Float32Array(uv.count * 3);
        for (let i = 0; i < uv.count; i++) { uv.setY(i, rows * (i % 2 ? u1 : u0)); cc.fill(lightAt(i % 2 ? d1 : d0), i * 3, i * 3 + 3); }
        g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); G.rake.push(g);
      }
      void slope;
      const lip = offset(path, n, t.inset - 0.08);
      if (ti === 0) G.front.push(strip(lip, t.h0 - (t.fascia ?? 3), lip, t.h0 + 0.9, 1 / 2.2, 1 / 2.2));
      else {
        G.ribbon.push(strip(lip, t.h0 - 1.15, lip, t.h0 + 0.1, -1 / 30, 1 / 1.25));
        const rl = offset(path, n, t.inset - 0.02);
        G.rail.push(strip(rl, t.h0 + 0.1, rl, t.h0 + 1.0)); G.capRail.push(strip(offset(path, n, t.inset - 0.1), t.h0 + 1.0, offset(path, n, t.inset + 0.06), t.h0 + 1.05));
        G.under.push(strip(lip, t.h0 - 1.15, offset(path, n, tiers[ti - 1].inset + tiers[ti - 1].depth + 2.5), t.h0 - 0.7));
      }
      // concourse behind the top row
      const top = t.h0 + t.rise, hallTop = next ? next.h0 - 0.6 : top + 3.4, back = offset(path, n, t.inset + t.depth + (next ? 1.6 : 0));
      const hg = strip(back, top - 0.4, back, hallTop, 1 / 11, 1 / (hallTop - top + 0.4));
      if (t.hall !== false) G.hall.push(hg);
      if (next) G.under.push(strip(outer, top, back, top));
      // aisle steps
      let s = AISLE * 0.5;
      const inS = resample(inner, 0.25), len = inS.length * 0.25;
      for (; s < len - 2; s += AISLE) {
        const f = s / len, at = (d, ds) => { const p = resample(offset(path, n, d), 0.25); const k = Math.min(p.length - 1, Math.max(0, Math.round(f * (p.length - 1)))); const [x, z, yaw] = p[k]; return [x + Math.sin(yaw) * ds, z + Math.cos(yaw) * ds]; };
        const a = at(t.inset, -AW / 2 - 0.2), b2 = at(t.inset, AW / 2 + 0.2), c = at(t.inset + t.depth, -AW / 2 - 0.2), e = at(t.inset + t.depth, AW / 2 + 0.2);
        const g = new THREE.BufferGeometry(), y0 = t.h0 + 0.06, y1 = t.h0 + t.rise + 0.06;
        g.setAttribute('position', new THREE.Float32BufferAttribute([a[0], y0, a[1], b2[0], y0, b2[1], c[0], y1, c[1], e[0], y1, e[1]], 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, rows * 2, 1, rows * 2], 2));
        const l0 = lightAt(t.inset), l1 = lightAt(t.inset + t.depth);
        g.setAttribute('color', new THREE.Float32BufferAttribute([l0, l0, l0, l0, l0, l0, l1, l1, l1, l1, l1, l1], 3));
        g.setIndex([0, 2, 1, 1, 2, 3]); g.computeVertexNormals(); G.aisle.push(g);
      }
      for (let r = 0; r < rows; r++) {
        const d = t.inset + (r + 0.6) * (t.depth / rows), y = t.h0 + t.rise * ((r + 0.6) / rows) - 0.25;
        const spots = rowSpots(d, 0.62), L = spots.length ? spots[spots.length - 1][3] : 1;
        const sectionFill = [];
        for (const [x, z, yaw, s0] of spots) {
          const u = (s0 / L) * len, k = Math.floor((u - AISLE * 0.5) / AISLE), off = ((u - AISLE * 0.5) % AISLE + AISLE) % AISLE;
          if (u < 0.8 || u > len - 0.8) continue; // nobody sits inside the end walls
          if (off < AW * 0.95 || off > AISLE - AW * 0.95) continue;
          if (sectionFill[k + 1] === undefined) sectionFill[k + 1] = crowd - 0.06 + (Math.sin(k * 12.9 + ti * 4.1 + seed) * 0.5) * 0.16 - (r / rows) * 0.1;
          if (rand() > sectionFill[k + 1]) continue;
          people.push([x, y, z, yaw, lightAt(d)]);
        }
      }
    });
    const put = (key, mat, cast) => { if (!G[key].length) return; const m = new THREE.Mesh(mergeGeometries(G[key]), mat); m.castShadow = !!cast; this.root.add(m); };
    put('rake', this.m.seat); put('front', this.m.brick2); put('ribbon', this.m.ribbon); put('rail', this.m.railGlass); put('capRail', this.m.steelLight2);
    put('under', this.m.soffit); put('hall', this.m.hall); put('aisle', this.m.steps);
    this.addCrowd(people, seed);
    if (canopy) this.canopy(path, n, canopy);
  }

  // A cantilevered roof: metal deck, deep edge beam, rafters and purlins you can see from below, and lights on the lip.
  canopy(path, n, c) {
    if (c.range) { path = path.slice(c.range[0], c.range[1] + 1); n = n.slice(c.range[0], c.range[1] + 1); }
    const inner = offset(path, n, c.inset), outer = offset(path, n, c.inset + c.depth);
    const roofY = (d) => c.h + c.lift * ((d - c.inset) / c.depth);
    const add = (g, m) => this.root.add(new THREE.Mesh(g, m));
    add(strip(inner, c.h + 0.9, outer, c.h + c.lift + 0.9), this.m.roof);
    add(strip(inner, c.h + 0.35, outer, c.h + c.lift + 0.35, 1 / 3, 1 / 3), this.m.roofUnder);
    const edge = offset(path, n, c.inset - 0.2);
    add(strip(edge, c.h - 0.5, edge, c.h + 1.2), this.m.roofEdge);
    const trim = offset(path, n, c.inset - 0.24);
    add(strip(trim, c.h + 1.0, trim, c.h + 1.25), this.m.steelLight2);
    const beams = [], cols = [];
    const bar = (a, b, w, h) => { const l = a.distanceTo(b), g = new THREE.BoxGeometry(w, h, l); const m = new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0)); g.applyMatrix4(m); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); beams.push(g); };
    const A = resample(inner, 6.5), B = resample(outer, 6.5 * (pathLen(outer) / pathLen(inner)));
    const mid = resample(offset(path, n, c.inset + c.depth * 0.72), 6.5 * (pathLen(offset(path, n, c.inset + c.depth * 0.72)) / pathLen(inner)));
    A.forEach(([x, z], i) => {
      const o = B[Math.min(i, B.length - 1)], m = mid[Math.min(i, mid.length - 1)];
      bar(new THREE.Vector3(x, c.h - 0.05, z), new THREE.Vector3(o[0], c.h + c.lift - 0.4, o[1]), 0.28, 0.7);
      if (i % 2 === 0) { // tapered strut down to the back of the upper deck
        const y = roofY(c.inset + c.depth * 0.72);
        bar(new THREE.Vector3(m[0], y - 6, m[1]), new THREE.Vector3((m[0] * 0.62 + x * 0.38), y + 0.1, (m[1] * 0.62 + z * 0.38)), 0.3, 0.3);
        const g = new THREE.CylinderGeometry(0.28, 0.34, y, 8); g.translate(m[0], y / 2, m[1]); cols.push(g);
      }
    });
    for (const k of [0.12, 0.3, 0.48, 0.66, 0.84]) { const p = offset(path, n, c.inset + c.depth * k), y = roofY(c.inset + c.depth * k); const g = strip(p, y - 0.05, p, y + 0.35); beams.push(g.toNonIndexed ? g : g); }
    add(mergeGeometries(beams.map((g) => { const x = g.index ? g.toNonIndexed() : g; return x; })), this.m.truss);
    if (cols.length) add(mergeGeometries(cols), this.m.truss);
    for (const [x, z] of resample(offset(path, n, c.inset + 0.5), 9)) this.lightBank(x, c.h + 2.1, z, 0.8);
  }

  addCrowd(people, seed) { addCrowd(this.root, this.renderer, people, seed); }
  // the whole park goes up for a big call
  cheer(amount = 1) { this.cheerLevel = amount; }

  // how brightly the park's own lights show against the sky (barely at noon, strongly at night)
  setLamps(k, glow) {
    const base = this.lampBase || (this.lampBase = new Map(['hall', 'soffit', 'roofUnder', 'truss', 'glass'].map((n) => [n, this.m[n].emissiveIntensity])));
    for (const [n, v] of base) this.m[n].emissiveIntensity = v * (0.55 + 0.45 * k);
    if (this.skyMat) this.skyMat.emissiveIntensity = 0.15 + 0.75 * k;
    if (this.glowMat) { this.glowMat.opacity = Math.min(1, 0.15 + 0.6 * k); this.glowMat.color.set('#fff1d6').multiplyScalar(glow); for (const s of this.glows) s.scale.setScalar(s.userData.size * (0.7 + 0.35 * k)); }
    this.hillMat.color.set('#4d6a52').multiplyScalar(k > 1.6 ? 0.08 : k > 1.2 ? 0.3 : 1); // out of reach of the stadium lights
    this.m.lamp.color.set('#fff6e4').multiplyScalar(0.75 + 0.45 * k);
  }

  lightBank(x, y, z, scale = 1) {
    if (!this.glowMat) {
      this.glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: '#fff1d6', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      this.glows = []; this.lampAt = [];
      this.lampGeo = new THREE.BoxGeometry(3.2, 1.6, 0.4);
    }
    const lamp = new THREE.Mesh(this.lampGeo, this.m.lamp);
    lamp.position.set(x, y, z); lamp.scale.setScalar(scale); lamp.lookAt(0, 0, -20); lamp.updateMatrix();
    this.lampAt.push(lamp.matrix.clone());
    const sp = new THREE.Sprite(this.glowMat);
    sp.position.set(x, y, z); sp.scale.setScalar(9 * scale); sp.userData.size = 9 * scale; this.glows.push(sp);
    this.root.add(sp);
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
    const mat = (this.skyMat = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.6 }));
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
    this.hillMat = new THREE.MeshStandardMaterial({ color: '#4d6a52', roughness: 1, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, this.hillMat);
    this.root.add(m);
  }


  update(t) {
    const dt = Math.min(0.1, Math.max(0, t - (this.lastT || 0))); this.lastT = t;
    crowdTime.value = t;
    this.cheerLevel = Math.max(0, (this.cheerLevel || 0) - dt * 0.35);
    crowdCheer.value += (Math.min(1, this.cheerLevel) - crowdCheer.value) * (1 - Math.exp(-7 * dt));
    if (this.m.ribbon.map) this.m.ribbon.map.offset.x = (t * 0.025) % 1;
    for (const fn of this.updaters) fn(t);
  }
}
