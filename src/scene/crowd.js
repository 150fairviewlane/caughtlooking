import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Fans are drawn as lit cut-outs: a set of detailed little people is modelled once, photographed from the front into a
// small texture (what is shirt / skin / dark, plus which way each point faces), and every seat then shows one of those
// pictures. That looks far better than thousands of tiny solid shapes and costs the tablet about 1/40th of the triangles.

const COLS = 8, ROWS = 2, CW = 128, CH = 160; // cells in the picture sheet
const FAN_W = 0.98, FAN_H = 1.225;            // size of one cell in metres

export const SHIRTS = ['#f0ede4', '#f0ede4', '#e9e6dd', '#f4f1ea', '#1d6f72', '#1d6f72', '#17595c', '#1f3a5c', '#22304a', '#b9c0c6', '#8f979d', '#a83a30', '#c9a44a', '#33363b', '#24272b', '#7da2bd', '#6e2a2a', '#cfc3a8', '#3f6b4a', '#9fb7c4', '#dfe5e8', '#ffffff'];
const SKIN = ['#8d5a3b', '#c58c64', '#e0ac85', '#6b4430', '#b37a55', '#f0c4a0', '#9c6644', '#d9a27c', '#e8b893'];

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// part colours: red = takes the shirt colour, green = takes the skin colour, blue = fixed dark (jeans, hair), white mix = pale
const SHIRT = [1, 0, 0], FLESH = [0, 1, 0], DARK = [0, 0, 0.35], JEANS = [0, 0, 0.75], CAP = [0.55, 0, 0.1], PALE = [0, 0, 1];

function fan(k) {
  const parts = [];
  const put = (g, c, m) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); if (m) g.applyMatrix4(m); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g); };
  const ball = (x, y, z, rx, ry, rz, c) => { const g = new THREE.SphereGeometry(1, 16, 12); g.scale(rx, ry, rz); g.translate(x, y, z); put(g, c); };
  const limb = (ax, ay, az, bx, by, bz, r, c) => {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), d = b.clone().sub(a), l = d.length();
    const g = new THREE.CapsuleGeometry(r, l, 4, 10);
    put(g, c, new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
  };
  const lean = ((k * 37) % 7 - 3) * 0.012, wide = 1 + ((k * 13) % 5 - 2) * 0.05;
  const up = k % 8 >= 6 ? 0.1 : 0; // a couple are half out of their seats
  // seated legs
  for (const s of [-1, 1]) { limb(s * 0.09, 0.36 + up, 0.02, s * 0.12, 0.38, 0.38, 0.075, k % 3 === 1 ? DARK : JEANS); limb(s * 0.12, 0.36, 0.4, s * 0.12, 0.03, 0.42, 0.055, k % 4 === 2 ? FLESH : JEANS); ball(s * 0.12, 0.03, 0.47, 0.05, 0.04, 0.11, PALE); }
  // body
  ball(0, 0.5 + up, 0, 0.165 * wide, 0.2, 0.12, SHIRT); ball(lean, 0.66 + up, 0, 0.185 * wide, 0.18, 0.12, SHIRT);
  ball(lean, 0.77 + up, 0, 0.19 * wide, 0.075, 0.095, SHIRT);
  limb(lean, 0.82 + up, 0, lean, 0.87 + up, 0.01, 0.045, FLESH);
  // head, hair or cap
  const hx = lean * 1.6, hy = 0.975 + up;
  ball(hx, hy, 0.02, 0.078, 0.102, 0.09, FLESH); ball(hx, hy - 0.045, 0.03, 0.06, 0.06, 0.07, FLESH);
  for (const s of [-1, 1]) ball(hx + s * 0.03, hy + 0.012, 0.105, 0.013, 0.009, 0.01, DARK);
  if (k % 3 === 0) { ball(hx, hy + 0.04, 0.0, 0.088, 0.085, 0.095, CAP); const br = new THREE.CylinderGeometry(0.075, 0.08, 0.012, 14); br.scale(1, 1, 1.2); br.translate(hx, hy + 0.05, 0.09); put(br, CAP); }
  else if (k % 3 === 1) { ball(hx, hy + 0.035, -0.025, 0.088, 0.09, 0.09, DARK); ball(hx, hy - 0.05, -0.05, 0.095, 0.12, 0.05, DARK); }
  else { ball(hx, hy + 0.045, -0.02, 0.083, 0.075, 0.09, DARK); }
  // arms: in the lap, folded, phone or drink up, cheering, clapping
  const sh = 0.19 * wide, sy = 0.765 + up;
  const arm = (s, ex, ey, ez, hx2, hy2, hz) => { limb(s * sh + lean, sy, 0, s * ex, ey, ez, 0.048, SHIRT); limb(s * ex, ey, ez, s * hx2, hy2, hz, 0.036, k % 5 === 3 ? SHIRT : FLESH); ball(s * hx2, hy2, hz, 0.042, 0.045, 0.042, FLESH); };
  const pose = k % 8;
  if (pose === 0 || pose === 4) { arm(-1, 0.27, 0.56, 0.08, 0.08, 0.47, 0.26); arm(1, 0.27, 0.56, 0.08, 0.1, 0.48, 0.28); }
  else if (pose === 1) { arm(-1, 0.26, 0.58, 0.14, -0.06, 0.63, 0.2); arm(1, 0.26, 0.58, 0.14, -0.08, 0.6, 0.18); }
  else if (pose === 2) { arm(-1, 0.27, 0.56, 0.08, 0.14, 0.46, 0.3); arm(1, 0.25, 0.6, 0.16, 0.09, 0.84, 0.24); const p = new THREE.BoxGeometry(0.075, 0.13, 0.015); p.translate(0.07, 0.9, 0.27); put(p, DARK); }
  else if (pose === 3) { arm(1, 0.27, 0.56, 0.08, 0.14, 0.46, 0.3); arm(-1, 0.28, 0.6, 0.14, 0.16, 0.72, 0.3); const p = new THREE.CylinderGeometry(0.04, 0.032, 0.13, 10); p.translate(-0.15, 0.77, 0.32); put(p, PALE); }
  else if (pose === 5) { arm(-1, 0.25, 0.6, 0.16, 0.03, 0.72, 0.28); arm(1, 0.25, 0.6, 0.16, 0.03, 0.72, 0.3); }
  else if (pose === 6) { arm(-1, 0.31, 0.92 + up, 0.05, 0.3, 1.13 + up, 0.06); arm(1, 0.31, 0.92 + up, 0.05, 0.27, 1.13 + up, 0.06); }
  else { arm(-1, 0.3, 0.9 + up, 0.05, 0.33, 1.12 + up, 0.06); arm(1, 0.27, 0.57 + up, 0.1, 0.12, 0.5 + up, 0.28); }
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}

let sheets = null;
function photograph(renderer) {
  if (sheets) return sheets;
  const scene = new THREE.Scene(), W = COLS * CW, H = ROWS * CH;
  const paint = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
  const facing = new THREE.MeshNormalMaterial();
  const meshes = [];
  for (let k = 0; k < COLS * ROWS; k++) {
    const m = new THREE.Mesh(fan(k), paint);
    m.position.set((k % COLS) * FAN_W, Math.floor(k / COLS) * FAN_H, 0); m.rotation.x = 0.12; // seen from slightly above
    scene.add(m); meshes.push(m);
  }
  const cam = new THREE.OrthographicCamera(-FAN_W / 2, FAN_W * (COLS - 0.5), FAN_H * ROWS - 0.02, -0.02, -5, 5);
  const shoot = (mat, bg) => {
    const rt = new THREE.WebGLRenderTarget(W, H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4 });
    for (const m of meshes) m.material = mat;
    const old = renderer.getRenderTarget(), oc = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha();
    renderer.setRenderTarget(rt); renderer.setClearColor(bg, 0); renderer.clear(); renderer.render(scene, cam);
    renderer.setRenderTarget(old); renderer.setClearColor(oc, oa);
    return rt.texture;
  };
  sheets = { mask: shoot(paint, 0x000000), facing: shoot(facing, 0x000000) };
  for (const m of meshes) m.geometry.dispose();
  return sheets;
}

let shared = null;
export const crowdTime = { value: 0 }, crowdCheer = { value: 0 };
function crowdMaterial(renderer) {
  if (shared) return shared;
  const { mask, facing } = photograph(renderer);
  const mat = (shared = new THREE.MeshLambertMaterial({ color: '#ffffff', alphaTest: 0.5, side: THREE.DoubleSide }));
  mat.alphaToCoverage = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uMask: { value: mask }, uFacing: { value: facing }, uTime: crowdTime, uCheer: crowdCheer });
    sh.vertexShader = `uniform float uTime, uCheer; attribute vec4 aFan; attribute vec4 aSkin; varying vec2 vCell; varying vec3 vShirt; varying vec4 vSkin; varying float vUpDown; varying mat3 vTurn;
      ` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = aFan.z * 40.0;
        float hop = max(0.0, sin(uTime * (5.0 + aFan.z * 3.0) + ph)) * uCheer * step(aFan.z, 0.75) * 0.16;
        transformed.y += hop + max(0.0, sin(uTime * 1.7 + ph)) * 0.03 * step(0.8, fract(ph));
        transformed.x += sin(uTime * 0.7 + ph) * 0.018 * uv.y;
        float cell = aFan.x;
        // on a big play most of them throw their arms up
        cell = mix(cell, 6.0 + step(0.5, fract(ph * 3.1)) + 8.0 * step(0.5, fract(ph * 1.7)), step(aFan.z, uCheer * 0.8) );
        vec2 gridUv = uv; if (aFan.w < 0.0) gridUv.x = 1.0 - gridUv.x;
        vCell = (vec2(mod(cell, ${COLS}.0), floor(cell / ${COLS}.0)) + gridUv) / vec2(${COLS}.0, ${ROWS}.0);
        vShirt = instanceColor; vSkin = aSkin; vUpDown = aFan.y;
        vTurn = mat3(normalMatrix * normalize(mat3(instanceMatrix) * vec3(sign(aFan.w), 0.0, 0.0)), normalMatrix * vec3(0.0, 1.0, 0.0), normalMatrix * normalize(mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0)));`)
      .replace('#include <color_vertex>', '');
    sh.fragmentShader = `uniform sampler2D uMask, uFacing; varying vec2 vCell; varying vec3 vShirt; varying vec4 vSkin; varying float vUpDown; varying mat3 vTurn;
      ` + sh.fragmentShader.replace('#include <color_fragment>', '').replace('#include <map_fragment>', `
        vec4 mk = texture2D(uMask, vCell);
        vec3 id = mk.rgb / max(mk.a, 0.02);
        vec3 pants = mix(vec3(0.020, 0.016, 0.014), mix(vec3(0.045, 0.06, 0.10), vec3(0.62, 0.60, 0.55), smoothstep(0.8, 0.95, id.b)), smoothstep(0.4, 0.7, id.b));
        float known = clamp(id.r + id.g, 0.0, 1.0);
        diffuseColor.rgb = vShirt * id.r + vSkin.rgb * id.g + pants * (1.0 - known);
        diffuseColor.rgb *= vUpDown * 1.3 * mix(0.35, 1.0, smoothstep(0.0, 0.55, fract(vCell.y * ${ROWS}.0)));
        diffuseColor.a = clamp(mk.a * 1.25, 0.0, 1.0);`)
      .replace('#include <normal_fragment_maps>', `
        vec4 fc = texture2D(uFacing, vCell); vec3 fn = fc.rgb / max(fc.a, 0.02) * 2.0 - 1.0;
        normal = normalize(vTurn * fn);`);
  };
  return mat;
}

// people: [x, y, z, yaw, light 0..1]. Split into blocks so the ones behind the camera are skipped.
export function addCrowd(root, renderer, people, seed) {
  if (!people.length) return;
  const mat = crowdMaterial(renderer), rand = rng(seed * 97 + 5);
  const blocks = new Map();
  for (const p of people) { const k = Math.round(p[0] / 34) + ',' + Math.round(p[2] / 34); if (!blocks.has(k)) blocks.set(k, []); blocks.get(k).push(p); }
  const c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3(), m4 = new THREE.Matrix4();
  for (const list of blocks.values()) {
    const geo = new THREE.PlaneGeometry(FAN_W, FAN_H).translate(0, FAN_H / 2, 0.1);
    const fanA = new Float32Array(list.length * 4), skinA = new Float32Array(list.length * 4);
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z, , light], i) => {
      q.setFromAxisAngle(up, Math.atan2(-x, -14 - z) + (rand() - 0.5) * 0.5); // turned toward the infield
      const k = 0.94 + rand() * 0.14; s.set(k, k * (0.96 + rand() * 0.08), k);
      mesh.setMatrixAt(i, m4.compose(pos.set(x, y, z), q, s));
      mesh.setColorAt(i, c.set(SHIRTS[Math.floor(rand() * SHIRTS.length)]));
      let cell = Math.floor(rand() * COLS * ROWS); if (cell % 8 >= 6 && rand() < 0.75) cell -= 5; // few arms up most of the time
      fanA.set([cell, light || 1, rand(), rand() < 0.5 ? -1 : 1], i * 4);
      c.set(SKIN[Math.floor(rand() * SKIN.length)]); skinA.set([c.r, c.g, c.b, 1], i * 4);
    });
    geo.setAttribute('aFan', new THREE.InstancedBufferAttribute(fanA, 4)); geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skinA, 4));
    mesh.computeBoundingSphere();
    root.add(mesh);
  }
}
