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
    thigh: P.calf_l.distanceTo(P.thigh_l), shin: P.foot_l.distanceTo(P.calf_l),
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
  const restScale = new THREE.Vector3().setFromMatrixScale(rest).x;
  smoothCloth(body.geometry, rest);
  return { scene, fit, O, rest, restScale, bodyMat: body.material };
}

// Soften the muscle relief wherever the uniform covers the body (Taubin smoothing keeps the overall volume),
// so jerseys and pants read as loose fabric instead of a painted-on bodysuit.
function smoothCloth(geo, rest) {
  const pos = geo.attributes.position, n = pos.count;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i); }
  // weld vertices split by UV seams so smoothing never opens cracks
  const key = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`;
    if (!key.has(k)) key.set(k, i);
    rep[i] = key.get(k);
  }
  const nb = new Map();
  const link = (a, b) => { a = rep[a]; b = rep[b]; if (a === b) return; if (!nb.has(a)) nb.set(a, new Set()); if (!nb.has(b)) nb.set(b, new Set()); nb.get(a).add(b); nb.get(b).add(a); };
  const idx = geo.index.array;
  for (let t = 0; t < idx.length; t += 3) { link(idx[t], idx[t + 1]); link(idx[t + 1], idx[t + 2]); link(idx[t + 2], idx[t]); }
  // weight per welded vertex: how much uniform covers it (rest-pose zones, metres)
  const v = new THREE.Vector3(), w = new Float32Array(n);
  for (const i of nb.keys()) {
    v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(rest);
    const ax = Math.abs(v.x), y = v.y;
    const arm = ax > 0.2 && y > 1.28;
    let k = 0;
    if (!arm && y > 0.5 && y < 1.5) k = 1 - THREE.MathUtils.smoothstep(y, 1.42, 1.5); // torso and pants
    if (arm && ax < 0.36) k = 1 - THREE.MathUtils.smoothstep(ax, 0.3, 0.36); // jersey sleeves
    if (!arm && y <= 0.5) k = THREE.MathUtils.smoothstep(y, 0.44, 0.5);
    w[i] = k;
  }
  const step = (lambda) => {
    const out = P.slice();
    for (const [i, set] of nb) {
      if (!w[i]) continue;
      let x = 0, y = 0, z = 0;
      for (const j of set) { x += P[j * 3]; y += P[j * 3 + 1]; z += P[j * 3 + 2]; }
      const c = set.size, f = lambda * w[i];
      out[i * 3] += f * (x / c - P[i * 3]); out[i * 3 + 1] += f * (y / c - P[i * 3 + 1]); out[i * 3 + 2] += f * (z / c - P[i * 3 + 2]);
    }
    P.set(out);
  };
  for (let it = 0; it < 8; it++) { step(0.55); step(-0.57); }
  const F = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const r = rep[i]; F[i * 3] = P[r * 3]; F[i * 3 + 1] = P[r * 3 + 1]; F[i * 3 + 2] = P[r * 3 + 2]; }
  geo.setAttribute('position', new THREE.BufferAttribute(F, 3));
  // fresh normals, averaged across the welded seams
  geo.deleteAttribute('normal');
  geo.computeVertexNormals();
  const N = geo.attributes.normal, acc = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const r = rep[i]; acc[r * 3] += N.getX(i); acc[r * 3 + 1] += N.getY(i); acc[r * 3 + 2] += N.getZ(i); }
  for (let i = 0; i < n; i++) { const r = rep[i]; v.set(acc[r * 3], acc[r * 3 + 1], acc[r * 3 + 2]).normalize(); N.setXYZ(i, v.x, v.y, v.z); }
  N.needsUpdate = true;
}

const SKIN_AVG = new THREE.Vector3(0.382, 0.174, 0.082); // average colour of the model's skin texture (linear)

function outfitMaterial(base, o, rest, restScale) {
  const m = base.clone();
  const col = (c) => ({ value: new THREE.Color(c) });
  const u = {
    cJersey: col(o.jersey), cPants: col(o.pants), cSleeve: col(o.sleeve || o.trim), cSock: col(o.sock || o.trim), cShoe: col(o.shoe || '#141414'),
    cBelt: col(o.belt || '#18191b'), cSkin: col(o.skin || '#c58c64'), cHand: col(o.gloves || o.skin || '#c58c64'), cHair: col(o.hair || '#1c1510'),
    cTrim: col(o.trim || '#1d6f72'), sleeveLen: { value: o.shortSleeves ? 0.05 : 0.47 }, restM: { value: rest }, restS: { value: restScale },
    skinAvg: { value: SKIN_AVG },
  };
  m.userData.outfit = u;
  m.customProgramCacheKey = () => 'athlete-uniform-v1';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    const zones = `
      // zones on the rest (T-pose) body: y up, facing +z, model's left = +x
      float ax = abs(p.x), y = p.y;
      float arm = step(0.2, ax) * step(1.28, y);
      float s = ax - 0.212;
      float leg = (1.0 - arm) * step(y, 0.97);
      float neck = 1.535 - 0.02 * smoothstep(0.02, 0.07, p.z) - 0.05 * smoothstep(0.03, 0.09, p.z) * max(0.0, 1.0 - ax / 0.06);
      float torso = (1.0 - arm) * step(0.97, y) * step(y, neck);
      float belt = (1.0 - arm) * step(0.945, y) * step(y, 0.985) * step(0.1, length(vec2(p.x, p.z)));
      float pants = leg * step(0.47, y);
      float sock = leg * step(0.1, y) * step(y, 0.47);
      float shoe = leg * step(y, 0.1);
      float sleeve = arm * step(s, sleeveLen);
      float shortSleeve = arm * step(s, 0.13);
      float hand = arm * step(0.475, s);
    `;
    sh.vertexShader = 'uniform mat4 restM; uniform float restS; uniform float sleeveLen;\nvarying vec3 vRest;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 p = (restM * vec4(position, 1.0)).xyz;
      vRest = p;
      {
        ${zones}
        // loose cloth: push uniform areas out a little so they read as fabric over the body
        float puff = torso * mix(0.012, 0.018, smoothstep(1.0, 1.3, y)) * (1.0 - smoothstep(neck - 0.06, neck, y) * 0.6)
          + shortSleeve * 0.02 + (sleeve - shortSleeve) * 0.005 + belt * 0.02
          + pants * mix(0.016, 0.036, smoothstep(0.52, 0.8, y)) * (1.0 - belt) + sock * 0.005 + shoe * 0.012;
        transformed += normal * (puff / restS);
        // trim the very broad 'superhero' back and chest a little so players read as ballplayers
        float slim = 0.1 * smoothstep(1.02, 1.25, y) * (1.0 - smoothstep(1.4, 1.52, y)) * (1.0 - smoothstep(0.15, 0.21, ax)) * (1.0 - arm);
        transformed.x -= p.x * slim / restS;
      }`);
    sh.fragmentShader = `uniform vec3 cJersey, cPants, cSleeve, cSock, cShoe, cBelt, cSkin, cHand, cHair, cTrim, skinAvg; uniform float sleeveLen;
      varying vec3 vRest;\n` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec3 p = vRest;
      ${zones}
      float hair = step(1.69, y) * max(step(p.z, 0.035), step(1.775, y)) * (1.0 - arm);
      vec3 skin = diffuseColor.rgb * cSkin / skinAvg;
      float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)) / dot(skinAvg, vec3(0.3, 0.55, 0.15));
      float shade = mix(1.0, clamp(lum, 0.6, 1.2), 0.15);
      vec3 c = skin;
      float cloth = 0.0;
      if (torso > 0.5 || shortSleeve > 0.5) { c = cJersey * shade; cloth = 1.0; }
      else if (sleeve > 0.5) { c = cSleeve * shade; cloth = 1.0; }
      if (belt > 0.5) { c = cBelt; cloth = 1.0; }
      else if (pants > 0.5) { c = cPants * shade; cloth = 1.0; }
      else if (sock > 0.5) { c = cSock * shade; cloth = 1.0; }
      else if (shoe > 0.5) { c = cShoe; cloth = 0.6; }
      if (hand > 0.5) c = mix(skin, cHand * shade, step(0.001, distance(cHand, cSkin)));
      if (hair > 0.5) c = cHair * (0.7 + 0.3 * lum);
      // piping down the pant leg seam
      c = mix(c, cTrim, pants * (1.0 - belt) * step(0.13, ax) * step(ax, 0.15) * step(0.0, -p.z + 0.01) * step(p.z, 0.02) * 0.0);
      diffuseColor.rgb = c;
      float vCloth = cloth;`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.86, vCloth);`).replace('#include <normal_fragment_maps>', `
      #ifdef USE_NORMALMAP_TANGENTSPACE
        vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
        mapN.xy *= normalScale * mix(1.0, 0.0, vCloth);
        normal = normalize( tbn * mapN );
      #endif`);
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
        if (o.name === 'SuperHero_Male') o.material = outfitMaterial(proto.bodyMat, outfit, proto.rest, proto.restScale);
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
    fig.armA = fit.upper; fig.armB = fit.lower;
    // bones in parent-first order, with the joint that drives each
    this.list = [];
    this.inst.traverse((o) => { if (o.isBone && DRIVE[o.name]) this.list.push({ bone: o, joint: J[DRIVE[o.name]], O: O[o.name] }); });
    this.curl();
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
