import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Photographic sky: a CC0 HDR sky (see CREDITS.md) stored as a small JPEG of the upper hemisphere.
// Pixels hold x/(1+x) in gamma 2.2, so the shader can undo it and get back bright HDR values for the sun and glow.
export const SKY_V_SPAN = 560 / 512; // rows kept in the file, relative to the 90 degrees between zenith and horizon

// The sky is either one of those photos or, after sunset, drawn from a few colours with stars.
export function skyDome() {
  const U = {
    map: { value: null }, yaw: { value: 0 }, intensity: { value: 1 }, ready: { value: 0 }, rich: { value: 1.45 }, haze: { value: new THREE.Vector3(1.1, 0.98, 0.86) },
    drawn: { value: 0 }, top: { value: new THREE.Color('#5f86b4') }, mid: { value: new THREE.Color('#9fb2c8') }, low: { value: new THREE.Color('#c9ccd0') }, burn: { value: new THREE.Color() }, burnDir: { value: new THREE.Vector3(0, 0, 1) }, stars: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform sampler2D map; uniform float yaw, intensity, ready, rich, drawn, stars; uniform vec3 haze, top, mid, low, burn, burnDir; varying vec3 vDir;
      #define PI 3.141592653589793
      float h31(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h31(vec3(i, 1.0)), h31(vec3(i + vec2(1.0, 0.0), 1.0)), f.x), mix(h31(vec3(i + vec2(0.0, 1.0), 1.0)), h31(vec3(i + 1.0, 1.0)), f.x), f.y); }
      vec3 painted(vec3 d, float el){
        float e = max(el, 0.0);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.26, e)); c = mix(c, top, smoothstep(0.12, 0.95, e));
        float side = 0.5 + 0.5 * dot(normalize(vec3(d.x, 0.0, d.z)), burnDir);
        c += burn * pow(side, 3.0) * exp(-e * 6.5) * 0.8;
        // thin streaks of cloud, lit from below near the glow
        vec2 q = d.xz / (d.y + 0.16); float n = vn(q * vec2(0.8, 4.2)) * 0.5 + vn(q * vec2(2.3, 11.0) + 7.0) * 0.32 + vn(q * vec2(7.0, 26.0) + 3.0) * 0.18;
        float cl = smoothstep(0.52, 0.86, n) * smoothstep(0.02, 0.16, e) * (1.0 - smoothstep(0.6, 1.2, e));
        c = mix(c, mix(mid * 1.3, burn * 0.7 + low * 0.35, pow(side, 3.0)), cl * 0.5);
        // stars: one per small cell of sky, most of them faint
        vec3 g = d * 150.0, id = floor(g); float r = h31(id); vec3 o = fract(g) - 0.5;
        float s = step(0.9925, r) * (1.0 - smoothstep(0.05, 0.42, length(o))) * (0.25 + 1.6 * pow(fract(r * 917.0), 5.0));
        c += vec3(0.85, 0.92, 1.0) * s * stars * smoothstep(0.10, 0.45, e) * (1.0 - cl);
        return c; }
      void main(){
        vec3 d = normalize(vDir);
        float el = asin(clamp(d.y, -1.0, 1.0));
        vec3 c;
        if (drawn > 0.5 || ready < 0.5) c = painted(d, el);
        else {
          float az = atan(d.x, -d.z);
          float u = fract(az / (2.0 * PI) + yaw);
          float v = clamp((0.5 * PI - el) / (0.5 * PI) / ${SKY_V_SPAN.toFixed(5)}, 0.0, 0.995);
          vec3 t = pow(texture2D(map, vec2(u, 1.0 - v)).rgb, vec3(2.2));
          vec3 hdr = t / max(vec3(1.0) - t, vec3(0.02));
          hdr = mix(vec3(dot(hdr, vec3(0.25, 0.6, 0.15))), hdr, rich); // richer blue between the clouds
          c = max(hdr * mix(vec3(1.0), haze, exp(-max(el, 0.0) * 5.0)), 0.0); // haze near the horizon
        }
        gl_FragColor = vec4(c * intensity, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: true,
  });
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); blank.needsUpdate = true; U.map.value = blank;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
  mesh.renderOrder = -1000; mesh.frustumCulled = false;
  // Switch to a time of day (see daylight.js). Resolves once its photo is in place.
  const set = (L, sun, glow) => {
    U.intensity.value = L.sky; U.rich.value = L.rich || 1; if (L.haze) U.haze.value.set(...L.haze);
    U.drawn.value = L.photo ? 0 : 1; U.ready.value = 0; U.stars.value = L.stars || 0;
    if (!L.photo) { U.top.value.set(L.top); U.mid.value.set(L.mid); U.low.value.set(L.low); U.burn.value.set(L.burn); U.burnDir.value.set(glow.x, 0, glow.z).normalize(); return Promise.resolve(); }
    const az = Math.atan2(sun.x, -sun.z) / (Math.PI * 2), tag = (mesh.userData.tag = {});
    return new Promise((resolve) => {
      new THREE.ImageLoader().load(L.photo, (img) => {
        if (mesh.userData.tag !== tag) return resolve();
        const tex = new THREE.Texture(img); tex.colorSpace = THREE.NoColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true; // no mips: avoids a seam where the panorama wraps
        U.map.value.dispose(); U.map.value = tex; U.yaw.value = L.sunU - az + 0.013; U.ready.value = 1; resolve();
      }, undefined, () => resolve());
    });
  };
  return { mesh, set };
}

// One colour grade for every device: it is folded into the tone-mapping step every material already runs, so phones and
// tablets get the same picture as desktops at no extra cost. Warm highlights, cool shadows, a little more contrast.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 ACESFilmicToneMapping( vec3 color ) {', 'vec3 clAces( vec3 color ) {',
) + `
vec3 ACESFilmicToneMapping( vec3 color ) {
  vec3 c = clAces( color );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = mix( vec3( l ), c, 1.10 );
  c *= mix( vec3( 0.93, 0.99, 1.10 ), vec3( 1.045, 1.0, 0.925 ), smoothstep( 0.02, 0.55, l ) );
  return clamp( c, 0.0, 1.0 );
}
`;

// Renders with soft bloom when the device keeps up; falls back to a plain render when it doesn't.
export class Look {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    const q = new URLSearchParams(location.search);
    // Bloom needs a full-size HDR buffer; on tablets/phones that costs too much memory, so they run the plain
    // (still tone-mapped) render unless ?fx=1. Desktops get the extras. ?lite=1 turns them off everywhere.
    const touch = navigator.maxTouchPoints > 1 || /iPad|iPhone|Android/i.test(navigator.userAgent);
    this.post = q.get('lite') === '1' ? false : q.get('fx') === '1' ? true : !touch;
    this.times = []; this.downgrades = 0;
  }

  buildComposer() {
    const r = this.renderer;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    const c = (this.composer = new EffectComposer(r, rt));
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.32, 0.55, 0.92);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  render(dt) {
    if (this.post && !this.composer) { this.buildComposer(); this.setSize(this.w || innerWidth, this.h || innerHeight); }
    if (this.post) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
    this.watch(dt);
  }

  // If frames run long for a few seconds, drop the extras one step at a time (post effects, then resolution).
  watch(dt) {
    if (!(dt > 0) || dt > 0.25 || document.hidden) return;
    this.times.push(dt);
    if (this.times.length < 120) return;
    const avg = this.times.reduce((a, b) => a + b, 0) / this.times.length;
    this.times.length = 0;
    if (avg < 1 / 42 || this.downgrades >= 2) return;
    this.downgrades++;
    if (this.post) { this.post = false; return; }
    const pr = this.renderer.getPixelRatio();
    if (pr > 1.25) { this.renderer.setPixelRatio(Math.max(1.25, pr * 0.75)); this.renderer.setSize(this.w, this.h, false); }
  }
}
