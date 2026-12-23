import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Figure, TEAMS, lookFor } from './players.js?v=20261223c';

// Life around the edges: teammates in the dugouts and relievers in the bullpen. Real player models are posed and
// photographed once at startup, then shown as cut-outs that always turn to the camera, so a full bench costs about as
// much to draw as one fan.

const CW = 160, CH = 224, SIZE_W = 1.5, SIZE_H = 2.1;
const SIT = { torso: [0.32, 0, 0], neck: [-0.15, 0, 0], hipL: [-1.5, 0, 0.22], knL: [1.45, 0, 0], hipR: [-1.5, 0, -0.22], knR: [1.45, 0, 0], shL: [-0.75, 0, 0.1], elL: [-0.75, 0, 0], shR: [-0.75, 0, -0.1], elR: [-0.75, 0, 0], root: [0, -0.46, 0] };
const POSES = [
  SIT,
  { ...SIT, torso: [0.02, 0.1, 0], neck: [0.02, 0.35, 0], hipL: [-1.45, 0, 0.4], knL: [1.2, 0, 0], shL: [-0.5, 0, 0.5], elL: [-0.9, 0, 0], shR: [-0.35, 0, -0.35], elR: [-1.3, 0, 0] },
  { torso: [0.5, 0, 0], neck: [-0.42, 0.1, 0], hipL: [-0.1, 0, 0.1], hipR: [0.05, 0, -0.1], knL: [0.2, 0, 0], shL: [-1.1, 0, 0.45], elL: [-1.0, 0, 0], shR: [-1.1, 0, -0.45], elR: [-1.0, 0, 0] }, // leaning on the rail
  { torso: [0.02, 0, 0], neck: [0, -0.2, 0], hipL: [0, 0, 0.12], hipR: [0, 0, -0.12], shL: [-0.55, 0, -0.05], elL: [-1.95, 0, 0], shR: [-0.6, 0, 0.05], elR: [-1.9, 0, 0] }, // arms folded
  { hips: [0, -0.9, 0], torso: [0, -0.3, 0], neck: [0, 1.1, 0], hipL: [-1.5, 0, 0.1], knL: [1.6, 0, 0], shL: [-0.8, 0, 0.1], elL: [-1.8, 0, 0], shR: [-0.8, 0, -0.1], elR: [-1.8, 0, 0] }, // warming up: leg lift
  { hips: [0, -0.1, 0], torso: [0.45, 0.35, 0], neck: [-0.3, 0, 0], hipL: [-0.85, 0, 0.1], knL: [0.4, 0, 0], hipR: [0.6, 0, -0.1], knR: [0.8, 0, 0], shL: [-0.5, 0, 0.3], elL: [-1.6, 0, 0], shR: [-2.5, 0.2, -0.3], elR: [-0.3, 0, 0], root: [0, -0.2, 0.2] }, // ball away
];
const N = POSES.length;

function photograph(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, SIZE_W / SIZE_H, 0.5, 30);
  cam.position.set(0, 1.35, 6.1); cam.lookAt(0, 0.98, 0);
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8378', 2.0)); const d = new THREE.DirectionalLight('#ffffff', 1.5); d.position.set(-1.2, 3, 2.5); scene.add(d);
  const rt = new THREE.WebGLRenderTarget(CW * N, CH * 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
  const was = { rt: renderer.getRenderTarget(), c: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha(), auto: renderer.autoClear, sh: renderer.shadowMap.autoUpdate };
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
  ['HOME', 'AWAY'].forEach((team, t) => [0, 1].forEach((who) => {
    const f = new Figure({ ...TEAMS[team], ...lookFor({ name: `${team} bench ${who * 3 + 1}`, number: 20 + who * 17 }), number: null, name: '' });
    scene.add(f.root);
    POSES.forEach((p, i) => { f.apply(p); f.root.rotation.y = [0.15, -0.3, 0, 0.2, 0.2, 0.1][i]; f.root.updateMatrixWorld(true); f.sync(); rt.viewport.set(i * CW, (t * 2 + who) * CH, CW, CH); rt.scissor.copy(rt.viewport); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.render(scene, cam); });
    scene.remove(f.root); f.dispose();
  }));
  rt.viewport.set(0, 0, CW * N, CH * 4); rt.scissorTest = false;
  renderer.setRenderTarget(was.rt); renderer.setClearColor(was.c, was.a); renderer.autoClear = was.auto; renderer.shadowMap.autoUpdate = was.sh;
  return rt.texture;
}

export const benchTime = { value: 0 }, benchLight = { value: new THREE.Color('#ffffff') };
// people: { x, y, z, pose, team (0 home, 1 away), light (0-1), warm (true = throwing) }
export function addTeammates(root, renderer, people) {
  if (!people.length) return;
  const map = photograph(renderer);
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, t: benchTime, lit: benchLight }, side: THREE.DoubleSide, alphaToCoverage: true,
    vertexShader: `uniform float t; attribute vec4 aWho; varying vec2 vUv; varying float vLit;
      void main(){
        vec3 o = instanceMatrix[3].xyz, c = cameraPosition - (modelMatrix * vec4(o, 1.0)).xyz; vec2 f = normalize(c.xz + vec2(0.0001, 0.0));
        float sway = sin(t * 0.9 + aWho.w * 40.0) * 0.012;
        vec3 p = o + vec3(f.y, 0.0, -f.x) * (position.x + sway * uv.y) + vec3(0.0, position.y, 0.0);
        float cell = aWho.x;
        if (cell > 3.5) { float k = fract(t / 6.5 + aWho.w); cell = k < 0.10 ? 4.0 : k < 0.16 ? 5.0 : 3.0; } // relievers throw every few seconds
        vUv = vec2((cell + uv.x) / ${N}.0, (aWho.y + uv.y) / 4.0); vLit = aWho.z;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 lit; varying vec2 vUv; varying float vLit;
      void main(){ vec4 c = texture2D(map, vUv); if (c.a < 0.35) discard; gl_FragColor = vec4(c.rgb / max(c.a, 0.05) * lit * vLit, clamp(c.a * 1.3, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(SIZE_W, SIZE_H).translate(0, SIZE_H / 2 - 0.09, 0), who = new Float32Array(people.length * 4), m4 = new THREE.Matrix4();
  const mesh = new THREE.InstancedMesh(geo, mat, people.length);
  people.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); mesh.setMatrixAt(i, m4); who.set([p.warm ? 4 : p.pose, p.team * 2 + (i % 2), p.light, (i * 0.377) % 1], i * 4); });
  geo.setAttribute('aWho', new THREE.InstancedBufferAttribute(who, 4));
  mesh.frustumCulled = false; root.add(mesh);
}

const S2 = Math.SQRT1_2;
// Both dugouts: a roofed, railed bench between the seats and each foul line. from / to = metres up the line, off = metres
// from the line to the front rail. Fills P.bench with who sits where.
export function dugouts(P, { from = 13, to = 31, off = 13 } = {}) {
  const mats = { wall: new THREE.MeshStandardMaterial({ color: '#20383a', roughness: 0.9 }), roof: new THREE.MeshStandardMaterial({ color: '#17595c', roughness: 0.6 }), pad: new THREE.MeshStandardMaterial({ color: '#12383b', roughness: 0.7 }), wood: P.m.wood, steel: P.m.steelLight };
  const away = { roof: new THREE.MeshStandardMaterial({ color: '#23305f', roughness: 0.6 }) };
  const glow = (P.benchGlow = new THREE.MeshBasicMaterial({ color: '#ffe2b0' }));
  const L = to - from, D = 2.7, H = 2.25;
  for (const side of [1, -1]) { // home team on the first-base side
    const G = {}, box = (k, w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); (G[k] || (G[k] = [])).push(g); };
    // local frame: x along the line, z away from the field
    box('wall', L, H, 0.15, 0, H / 2, D); box('wall', 0.2, H, D, -L / 2, H / 2, D / 2); box('wall', 0.2, H, D, L / 2, H / 2, D / 2);
    box('roof', L + 0.8, 0.22, D + 0.9, 0, H + 0.11, D / 2 - 0.15); box('steel', L + 0.84, 0.05, 0.05, 0, H + 0.23, -0.6);
    box('pad', L - 5, 0.24, 0.16, 0, 1.0, 0); box('pad', L - 5, 0.55, 0.1, 0, 0.3, 0);
    for (let x = -L / 2 + 0.1; x <= L / 2; x += (L - 0.2) / 6) box('steel', 0.09, H, 0.09, x, H / 2, 0);
    box('wood', L - 1.4, 0.07, 0.42, 0, 0.46, D - 0.75); box('wood', L - 1.4, 0.3, 0.06, 0, 0.85, D - 0.5);
    for (let i = 0; i < 9; i++) box('wood', 0.045, 0.85, 0.045, L / 2 - 1.0 + i * 0.09, 0.62, D - 0.2); // bat rack
    const grp = new THREE.Group(), mid = (from + to) / 2;
    grp.position.set(side * (mid + off) * S2, 0, (off - mid) * S2); grp.rotation.y = side * (Math.PI / 4); P.root.add(grp);
    // face the group so local +z points away from the field
    grp.lookAt(grp.position.x + side * S2 * 10, 0, grp.position.z + S2 * 10);
    for (const k in G) { const m = new THREE.Mesh(mergeGeometries(G[k]), (side < 0 && away[k]) || mats[k]); m.castShadow = k === 'roof'; m.receiveShadow = true; grp.add(m); }
    const strip = new THREE.Mesh(new THREE.BoxGeometry(L - 2, 0.05, 0.1), glow); strip.position.set(0, H - 0.05, 0.9); grp.add(strip);
    grp.updateMatrixWorld(true);
    const at = (x, y, z, pose, light) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(grp.matrixWorld); P.bench.push({ x: v.x, y: v.y, z: v.z, pose, team: side > 0 ? 0 : 1, light }); };
    for (let i = 0; i < 9; i++) if (i !== 3) at(-L / 2 + 1.6 + i * 1.75, 0, D - 0.85, i % 3 === 1 ? 1 : 0, 0.5);
    for (const [x, p] of [[-4.4, 2], [-3.1, 2], [0.6, 3], [2.4, 2], [5.6, 3]]) at(x, 0, p === 2 ? 0.42 : 0.7, p, 0.78);
  }
}

// A bullpen: raised strip of dirt and grass behind the outfield wall with a covered bench and relievers getting loose.
// a -> b: its front edge (left to right as seen from home), out: metres deep, y: height of its floor.
export function bullpen(P, a, b, { deep = 8, y = 1.6, team = 0, fence = 1.0 } = {}) {
  const A = new THREE.Vector3(a[0], 0, a[1]), B = new THREE.Vector3(b[0], 0, b[1]), L = A.distanceTo(B), grp = new THREE.Group();
  grp.position.copy(A).add(B).multiplyScalar(0.5); const n = B.clone().sub(A).normalize(); grp.rotation.y = Math.atan2(-n.z, n.x); P.root.add(grp); // local +x = left to right, -z = away from home
  const parts = new Map(), add = (w, h, d, x, yy, z, m) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, yy, z); if (!parts.has(m)) parts.set(m, []); parts.get(m).push(g); };
  const turf = new THREE.MeshStandardMaterial({ color: '#4c7a35', roughness: 1 }), dirt = new THREE.MeshStandardMaterial({ color: '#8f5b3d', roughness: 1 }), net = new THREE.MeshStandardMaterial({ color: '#1b2a26', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  add(L, y, deep, 0, y / 2, -deep / 2, turf);
  for (const z of [-2.0, -4.0]) { add(L - 4, 0.05, 1.3, 0, y + 0.02, z, dirt); add(2.6, 0.28, 1.7, -L / 2 + 3.2, y + 0.12, z, dirt); add(0.6, 0.05, 0.15, -L / 2 + 3.2, y + 0.29, z, P.m.cap); add(0.45, 0.05, 0.45, L / 2 - 3, y + 0.06, z, P.m.cap); }
  add(L, fence, 0.06, 0, y + fence / 2, -0.1, net); add(L, 0.08, 0.1, 0, y + fence, -0.1, P.m.steelLight);
  // covered bench at the back
  add(L * 0.72, 0.16, 2.6, 0, y + 2.6, -deep + 1.2, P.m.roofEdge); add(L * 0.72, 2.6, 0.15, 0, y + 1.3, -deep + 0.1, new THREE.MeshStandardMaterial({ color: team ? '#2a3868' : '#1d5a5c', roughness: 0.85 }));
  add(L * 0.66, 0.1, 0.45, 0, y + 0.46, -deep + 0.8, P.m.wood); for (const s of [-1, 0, 1]) add(0.12, 2.6, 0.12, s * L * 0.355, y + 1.3, -deep + 2.4, P.m.steelLight);
  for (const [m, list] of parts) grp.add(new THREE.Mesh(mergeGeometries(list), m));
  grp.updateMatrixWorld(true);
  const at = (x, z, o) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(grp.matrixWorld); P.bench.push({ x: v.x, y: y + (o.up || 0), z: v.z, pose: 0, team, light: 0.95, ...o }); };
  at(-L / 2 + 3.2, -2.0, { warm: true, up: 0.26 }); at(-L / 2 + 3.2, -4.0, { warm: true, up: 0.26 }); at(L / 2 - 2.6, -2.0, { pose: 0 }); at(L / 2 - 2.6, -4.0, { pose: 0 }); at(0.5, -5.2, { pose: 3 });
  for (let i = 0; i < 5; i++) at(-L * 0.27 + i * L * 0.13, -deep + 0.95, { pose: i % 2, light: 0.6 });
}
