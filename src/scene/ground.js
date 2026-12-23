import * as THREE from 'three';

// The playing surface. Every edge (grass, clay, chalk, mow stripes) is worked out per pixel from the real
// field measurements, so lines stay crisp right up to the camera; photo textures supply blades and grit.

const FT = 0.3048;
const PATCH = { x: -5, z: -4.6, size: 10 }; // hand-raked, scuffed area around home plate (metres)

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Wear and tear around the plate: mid-grey = untouched clay, lighter = dry kicked-up dirt, darker = holes and damp.
function wearTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), r = seeded(77), k = S / PATCH.size;
  g.setTransform(k, 0, 0, k, -PATCH.x * k, -PATCH.z * k);
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(PATCH.x, PATCH.z, PATCH.size, PATCH.size);
  const blot = (x, z, rx, rz, rot, v, a) => {
    g.save(); g.translate(x, z); g.rotate(rot); g.scale(rx, rz);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(${v},${v},${v},${a})`); gr.addColorStop(0.55, `rgba(${v},${v},${v},${a * 0.6})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore();
  };
  // broad damp and dry areas
  for (let i = 0; i < 70; i++) blot(PATCH.x + r() * 10, PATCH.z + r() * 10, 0.3 + r() * 1.1, 0.2 + r() * 0.8, r() * 3, r() < 0.5 ? 70 : 185, 0.16);
  // rake lines sweeping around the plate
  g.lineWidth = 0.014;
  for (let i = 0; i < 190; i++) {
    const rad = 1.3 + r() * 3.6, a = r() * Math.PI * 2, len = 0.3 + r() * 0.9;
    g.strokeStyle = r() < 0.5 ? 'rgba(70,70,70,.2)' : 'rgba(200,200,200,.16)';
    g.beginPath(); g.arc(0, 0.6, rad, a, a + len); g.stroke();
  }
  // batter's boxes: dry, dug-in dirt with cleat holes; the catcher's and umpire's spots too
  for (const s of [-1, 1]) {
    blot(s * 0.98, 0, 0.62, 0.95, 0, 205, 0.5);
    for (const [z, n] of [[-0.3, 1], [0.42, 1.2]]) { blot(s * 1.0, z, 0.24 * n, 0.17 * n, r(), 62, 0.55); blot(s * 1.0 + 0.1, z + 0.2, 0.2, 0.1, r(), 215, 0.5); }
  }
  blot(0, 1.35, 0.55, 0.42, 0, 200, 0.4); blot(-0.28, 1.25, 0.12, 0.16, 0.2, 66, 0.5); blot(0.28, 1.25, 0.12, 0.16, -0.2, 66, 0.5);
  blot(0, 2.5, 0.7, 0.4, 0, 190, 0.35);
  const step = (x, z, a) => {
    g.save(); g.translate(x, z); g.rotate(a);
    for (const [ox, oz, rx, rz] of [[0, -0.075, 0.044, 0.085], [0, 0.085, 0.034, 0.045]]) { blot(ox, oz, rx, rz, 0, 58, 0.55); blot(ox + 0.035, oz + 0.02, 0.02, rz, 0, 210, 0.4); }
    for (let i = 0; i < 6; i++) blot(-0.025 + (i % 2) * 0.05, -0.12 + Math.floor(i / 2) * 0.045, 0.009, 0.009, 0, 20, 0.9);
    g.restore();
  };
  for (let i = 0; i < 46; i++) { const s = r() < 0.5 ? -1 : 1; step(s * (0.45 + r() * 1.1), -0.85 + r() * 1.75, r() * 6.3); }
  for (let i = 0; i < 34; i++) { const a = r() * 6.3, d = 1.4 + r() * 2.8; step(Math.cos(a) * d, 0.6 + Math.sin(a) * d, r() * 6.3); }
  // loose crumbs
  for (let i = 0; i < 2600; i++) { const v = r() < 0.6 ? 45 : 215; g.fillStyle = `rgba(${v},${v},${v},${0.25 + r() * 0.4})`; const q = 0.006 + r() * r() * 0.022; g.fillRect(PATCH.x + r() * 10, PATCH.z + r() * 10, q, q * (0.6 + r() * 0.6)); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

const col = (hex) => ({ value: new THREE.Color(hex) });

// photo(file, opts): loads a shared photo texture. wall: outfield wall corners [x, z] in metres.
export function groundMaterial({ photo, wall, mound, colors = {} }) {
  const C = { grassA: '#5f8f3c', grassB: '#41702f', clay: '#97603f', track: '#8a573c', ...colors };
  const pts = wall.map(([x, z]) => new THREE.Vector2(x, z));
  const u = {
    grassMap: { value: photo('grass.jpg') }, grassN: { value: photo('grass-n.jpg', { srgb: false }) },
    clayMap: { value: photo('clay.jpg') }, clayN: { value: photo('clay-n.jpg', { srgb: false }) },
    wearMap: { value: wearTexture() }, wallPt: { value: pts },
    cGrassA: col(C.grassA), cGrassB: col(C.grassB), cClay: col(C.clay), cTrack: col(C.track),
  };
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, envMapIntensity: 0.8 });
  // photo textures arrive later; custom samplers only bind reliably after a recompile
  Promise.all(['grassMap', 'grassN', 'clayMap', 'clayN'].map((k) => u[k].value.userData.loaded)).then(() => { mat.needsUpdate = true; });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec2 vWXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = `uniform sampler2D grassMap, grassN, clayMap, clayN, wearMap;
      uniform vec2 wallPt[${pts.length}]; uniform vec3 cGrassA, cGrassB, cClay, cTrack; varying vec2 vWXZ;
      float segD(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, e = b - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0.0, 1.0)); }
      float boxLine(vec2 p, vec2 c, vec2 h){ vec2 d = abs(p - c) - h; return abs(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0)); }
      ` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 w = vWXZ, wuv = vec2(w.x, -w.y);
      float px = max(length(fwidth(w)) * 0.7, 0.002);
      float dist = length(vViewPosition);
      vec4 g1 = texture2D(grassMap, wuv / 1.9), g2 = texture2D(grassMap, wuv.yx / 7.3 + 0.37);
      vec4 c1 = texture2D(clayMap, wuv / 1.7), c2 = texture2D(clayMap, wuv.yx / 6.1 + 0.21);
      float cl1 = dot(c1.rgb, vec3(0.55, 0.3, 0.15)) / 0.0915, cl2 = dot(c2.rgb, vec3(0.55, 0.3, 0.15)) / 0.0915;
      float gl1 = dot(g1.rgb, vec3(0.3, 0.6, 0.1)) / 0.0855, gl2 = dot(g2.rgb, vec3(0.3, 0.6, 0.1)) / 0.0855;
      float edge = (gl1 - 1.0) * 0.05 + (cl2 - 1.0) * 0.035; // ragged turf edges
      // field geometry (metres): f = distance along the first/third base lines
      vec2 f = vec2(w.x - w.y, -w.x - w.y) * 0.70710678;
      float B = ${(90 * FT).toFixed(4)};
      float inner = max(max(1.05 - f.x, 1.05 - f.y), max(f.x - B + 1.05, f.y - B + 1.05));      // infield grass (inside < 0)
      float bags = min(min(length(f - vec2(B, 0.0)), length(f - vec2(0.0, B))), length(f - vec2(B, B))) - 3.9;
      float home = length(w - vec2(0.0, 0.6)) - 4.1;
      float hill = length(w - vec2(0.0, ${mound.toFixed(4)})) - 2.75;
      float arc = length(w - vec2(0.0, ${mound.toFixed(4)})) - ${(95 * FT).toFixed(4)};
      float skin = max(arc, -min(f.x, f.y) - 0.9);                 // the big dirt fan
      float dirtD = min(max(skin, -max(inner, -min(bags, 99.0))), min(home, hill));
      float dirt = 1.0 - smoothstep(-px, px, dirtD + edge);
      float wd = 1e3;
      for (int i = 0; i < ${pts.length - 1}; i++) wd = min(wd, segD(w, wallPt[i], wallPt[i + 1]));
      float track = 1.0 - smoothstep(-px, px, wd - 4.6 + edge);
      // mowing: straight diagonal bands crossing each other, with a view-dependent sheen
      vec2 band = f / 4.6;
      vec2 bw = fwidth(band) + 0.02;
      vec2 tri = abs(fract(band * 0.5) - 0.5) * 2.0;
      vec2 st = smoothstep(vec2(0.5) - bw, vec2(0.5) + bw, tri);
      float mow = st.x * 0.62 + st.y * 0.38;
      float far = smoothstep(20.0, 110.0, dist);
      vec3 gTint = mix(cGrassB, cGrassA, mow);
      gTint *= mix(vec3(1.0), g1.rgb / vec3(0.0601, 0.1085, 0.0231) * vec3(0.55, 0.55, 0.4) + 0.45, mix(0.85, 0.25, far));
      gTint *= mix(1.0, gl2, 0.3) * (1.0 + 0.10 * far * (mow - 0.5));
      // clay: photo grit, plus the worn patch around the plate
      vec2 wearUv = (w - vec2(${PATCH.x.toFixed(2)}, ${PATCH.z.toFixed(2)})) / ${PATCH.size.toFixed(2)};
      float inPatch = step(0.0, wearUv.x) * step(wearUv.x, 1.0) * step(0.0, wearUv.y) * step(wearUv.y, 1.0);
      float wear = mix(0.5, texture2D(wearMap, vec2(wearUv.x, 1.0 - wearUv.y)).r, inPatch * (1.0 - smoothstep(3.6, 4.9, length(w - vec2(0.0, 0.4)))));
      wear = clamp(0.5 + (wear - 0.5) * 2.0, 0.0, 1.0);
      vec3 cTint = mix(cClay, cTrack, track * (1.0 - dirt));
      float grit = mix(cl1, 1.0, 0.25 + 0.45 * far) * mix(cl2, 1.0, 0.45);
      cTint *= mix(1.0, grit, 0.9);
      cTint = mix(cTint * 0.38, cTint, smoothstep(0.14, 0.5, wear));
      cTint = mix(cTint, cTint * vec3(1.32, 1.38, 1.42) + vec3(0.018, 0.014, 0.010), smoothstep(0.52, 0.86, wear));
      float bare = max(dirt, track);
      vec3 c = mix(gTint, cTint, bare);
      c *= 1.0 - 0.35 * bare * (1.0 - smoothstep(0.0, 0.16, abs(dirtD + edge))) * step(dirtD, 0.2);     // soft shade under the turf lip
      // chalk: foul lines, batter's boxes, catcher's box; crumbled where cleats have scuffed it
      float foul = abs(min(f.x, f.y)) + step(max(f.x, f.y), 1.62) * 9.0 + step(wd, 0.02) * 9.0;
      float boxes = min(boxLine(vec2(abs(w.x), w.y), vec2(0.978, 0.0), vec2(0.61, 0.915)), max(boxLine(w, vec2(0.0, 1.9), vec2(0.6, 1.45)), 0.93 - w.y));
      float lineD = min(foul, boxes) - 0.048;
      float crumble = (cl1 - 1.0) * 0.035 + (cl2 - 1.0) * 0.02 + (0.5 - wear) * 0.05 + 0.004;
      float chalk = (1.0 - smoothstep(-px, px, lineD + crumble * (1.0 - far))) ;
      float dust = (1.0 - smoothstep(0.0, 0.08, lineD)) * (1.0 - far) * 0.2 * smoothstep(0.7, 1.4, cl1);
      chalk = clamp(chalk * mix(0.95, 0.80, smoothstep(0.9, 1.7, cl1)) + dust, 0.0, 1.0);
      c = mix(c, vec3(0.80, 0.78, 0.73) * mix(1.0, cl1, 0.12), chalk);
      diffuseColor.rgb = c;`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 gn = texture2D(grassN, wuv / 1.9).xyz * 2.0 - 1.0;
        vec3 cn = texture2D(clayN, wuv / 1.7).xyz * 2.0 - 1.0;
        vec2 t = mix(gn.xy * 0.75, cn.xy * 1.15, bare) * (1.0 - far) * (1.0 - chalk * 0.6);
        float e = 0.012; // the scuffs are real dents, not just stains
        vec2 wd2 = vec2(texture2D(wearMap, vec2(wearUv.x + e * 0.12, 1.0 - wearUv.y)).r - wear, texture2D(wearMap, vec2(wearUv.x, 1.0 - wearUv.y - e * 0.12)).r - wear);
        t -= vec2(wd2.x, -wd2.y) * 1.6 * inPatch * dirt * (1.0 - smoothstep(3.4, 4.1, length(w)));
        normal = normalize(normal + (viewMatrix * vec4(t.x, 0.0, -t.y, 0.0)).xyz);
      }`);
  };
  return mat;
}
