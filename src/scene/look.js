import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Photographic sky: a CC0 HDR sky (see CREDITS.md) stored as a small JPEG of the upper hemisphere.
// Pixels hold x/(1+x) in gamma 2.2, so the shader can undo it and get back bright HDR values for the sun and glow.
export const SKY_V_SPAN = 560 / 512; // rows kept in the file, relative to the 90 degrees between zenith and horizon

export function skyDome({ url, yaw = 0, intensity = 1 }) {
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; // no mips: avoids a seam where the panorama wraps
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, yaw: { value: yaw }, intensity: { value: intensity }, ready: { value: 0 }, fallback: { value: new THREE.Color('#9fb2c8') } },
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform sampler2D map; uniform float yaw, intensity, ready; uniform vec3 fallback; varying vec3 vDir;
      #define PI 3.141592653589793
      void main(){
        vec3 d = normalize(vDir);
        float az = atan(d.x, -d.z);
        float el = asin(clamp(d.y, -1.0, 1.0));
        float u = fract(az / (2.0 * PI) + yaw);
        float v = clamp((0.5 * PI - el) / (0.5 * PI) / ${SKY_V_SPAN.toFixed(5)}, 0.0, 0.995);
        vec3 t = pow(texture2D(map, vec2(u, 1.0 - v)).rgb, vec3(2.2));
        vec3 hdr = t / max(vec3(1.0) - t, vec3(0.02));
        hdr = mix(vec3(dot(hdr, vec3(0.25, 0.6, 0.15))), hdr, 1.45); // richer blue between the clouds
        hdr *= mix(vec3(1.0), vec3(1.10, 0.98, 0.86), exp(-max(el, 0.0) * 5.0)); // warm haze near the horizon
        vec3 c = mix(fallback, max(hdr, 0.0) * intensity, ready);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: true,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), mat);
  mesh.renderOrder = -1000; mesh.frustumCulled = false;
  const loaded = new Promise((resolve) => {
    new THREE.ImageLoader().load(url, (img) => { tex.image = img; tex.needsUpdate = true; mat.uniforms.ready.value = 1; resolve(mesh); }, undefined, () => resolve(mesh));
  });
  return { mesh, loaded };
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
