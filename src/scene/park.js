import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  fieldLayoutTexture, FIELD_RECT, stoneTexture, glowTexture, windowTextures,
} from './textures.js?v=20261209b';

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
  // cfg: a park description from ./parks/ (walls, colours and a build() that adds the park's own structures)
  constructor(scene, renderer, cfg) {
    this.scene = scene;
    this.renderer = renderer;
    this.cfg = cfg;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.crowdMats = [];
    this.updaters = [];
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
      brick: new THREE.MeshStandardMaterial({ map: brickMap, normalMap: brickN, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.88, color: c.brickTint || '#ffffff' }),
      stone: new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.85 }),
      pad: new THREE.MeshStandardMaterial({ color: c.pad || '#1e3b33', roughness: 0.75 }),
      cap: new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.6 }),
      steel: new THREE.MeshStandardMaterial({ color: '#2a3236', roughness: 0.45, metalness: 0.6 }),
      roof: new THREE.MeshStandardMaterial({ color: '#30373b', roughness: 0.75, metalness: 0.25, side: THREE.DoubleSide }),
      roofEdge: new THREE.MeshStandardMaterial({ color: '#262c30', roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide }),
      steelLight: new THREE.MeshStandardMaterial({ color: '#8e9aa0', roughness: 0.4, metalness: 0.7 }),
      seat: new THREE.MeshStandardMaterial({ color: c.seat || '#1f5a3a', roughness: 0.7 }),
      concrete: new THREE.MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.95 }),
      chalk: new THREE.MeshStandardMaterial({ color: '#f6f3ea', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      wood: new THREE.MeshStandardMaterial({ color: '#8a5a36', roughness: 0.85 }),
      glass: new THREE.MeshStandardMaterial({ color: '#2b3f4f', roughness: 0.15, metalness: 0.4, emissive: '#ffb46b', emissiveIntensity: 0.35 }),
      foliage: new THREE.MeshStandardMaterial({ map: photoTex('grass.jpg', { repeat: 3 }), color: '#3f5a37', roughness: 1 }),
      lamp: new THREE.MeshBasicMaterial({ color: '#fff6e4' }),
    };
  }

  ground() {
    const layout = fieldLayoutTexture({ wall: this.wallPts, infield: { mound: this.mound, arcR: 95 * FT, bases: this.bases }, colors: this.cfg.field });
    const mat = new THREE.MeshStandardMaterial({ map: layout, roughness: 0.94 });
    const u = {
      grassMap: { value: photoTex('grass.jpg') }, grassN: { value: photoTex('grass-n.jpg', { srgb: false }) },
      clayMap: { value: photoTex('clay.jpg') }, clayN: { value: photoTex('clay-n.jpg', { srgb: false }) },
    };
    // custom samplers only bind reliably after a recompile once the photos have arrived
    Promise.all(Object.values(u).map((x) => x.value.userData.loaded)).then(() => { mat.needsUpdate = true; });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'varying vec2 vWXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = 'uniform sampler2D grassMap, grassN, clayMap, clayN;\nvarying vec2 vWXZ;\n' + sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         // real grass / clay photos add texture; the painted layout keeps the colours and the mow pattern
         vec3 base = diffuseColor.rgb;
         float dirt = smoothstep(0.015, 0.06, base.r - base.g);
         float chalk = smoothstep(0.45, 0.6, min(base.r, min(base.g, base.b)));
         vec2 wuv = vec2(vWXZ.x, -vWXZ.y);
         vec3 gr = (texture2D(grassMap, wuv / 2.4).rgb * 0.6 + texture2D(grassMap, wuv / 11.0 + 0.37).rgb * 0.4) / vec3(0.0601, 0.1085, 0.0231);
         vec3 cl = (texture2D(clayMap, wuv / 1.7).rgb * 0.65 + texture2D(clayMap, wuv / 7.3 + 0.21).rgb * 0.35) / vec3(0.1315, 0.0499, 0.0286);
         gr = mix(vec3(dot(gr, vec3(0.33))), gr, 0.45);
         cl = mix(vec3(dot(cl, vec3(0.33))), cl, 0.6);
         float far = smoothstep(25.0, 140.0, length(vViewPosition));
         vec3 det = mix(gr, cl, dirt);
         diffuseColor.rgb *= mix(vec3(1.0), det, (1.0 - chalk) * mix(0.9, 0.45, far));`,
      ).replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         {
           vec3 gn = texture2D(grassN, wuv / 2.4).xyz * 2.0 - 1.0;
           vec3 cn = texture2D(clayN, wuv / 1.7).xyz * 2.0 - 1.0;
           vec3 tn = mix(gn * vec3(0.7, 0.7, 1.0), cn, dirt);
           tn = normalize(mix(tn, vec3(0.0, 0.0, 1.0), max(far, chalk)));
           normal = normalize((viewMatrix * vec4(tn.x, tn.z, -tn.y, 0.0)).xyz);
         }`,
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
      const bwall = new THREE.Mesh(mergeGeometries(brickGeos), this.m.brick);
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
      const roof = new THREE.Mesh(strip(inner, canopy.h, outer, canopy.h + canopy.lift), this.m.roof);
      roof.material.side = THREE.DoubleSide;
      this.root.add(roof);
      const edge = offset(path, n, canopy.inset - 0.2);
      const band = new THREE.Mesh(strip(edge, canopy.h - (canopy.band ?? 1.8), edge, canopy.h + 0.4), this.m.roofEdge);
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


  update(t) {
    for (const sh of this.crowdMats) sh.uniforms.uTime.value = t;
    for (const fn of this.updaters) fn(t);
  }
}
