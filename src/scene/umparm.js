import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// The player's own right arm. It rides on the camera and comes up when a strike is called: a sharp hammer for strikes
// one and two, and a full punch-out on strike three. It is only a picture: calls and timing never wait for it.

// Tube along points with its own radius at each one, rounded off at the tip.
function taper(points, radii, segs = 22, radial = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false), pos = g.attributes.position, c = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, f = t * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(f));
    let r = radii[k] + (radii[k + 1] - radii[k]) * (f - k);
    r *= Math.sqrt(Math.max(0.0004, 1 - Math.pow(Math.max(0, (t - 0.9) / 0.1), 2)));
    curve.getPointAt(t, c);
    for (let j = 0; j <= radial; j++) { const q = i * (radial + 1) + j; pos.setXYZ(q, c.x + (pos.getX(q) - c.x) * r, c.y + (pos.getY(q) - c.y) * r, c.z + (pos.getZ(q) - c.z) * r); }
  }
  g.computeVertexNormals();
  return g;
}

// woven cloth / leather grain as a small bump picture
function grain(kind) {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  if (kind === 'cloth') for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) { g.fillStyle = ((x + y) / 4) % 2 ? '#9a9a9a' : '#666'; g.fillRect(x, y, 3, 3); }
  else for (let i = 0; i < 1500; i++) { const v = 100 + Math.random() * 60; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.beginPath(); g.arc(Math.random() * S, Math.random() * S, 1 + Math.random() * 2.4, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

const ease = (t) => t * t * (3 - 2 * t);
const out = (t) => 1 - Math.pow(1 - t, 3);

// Keys: [seconds, across (-1..1 of the half screen), up (same), metres away, tilt x, turn y, lean z, easing]
const STRIKE = [
  [0, 0.75, -2.3, 0.5, 0.3, -1.15, -0.3], [0.13, 0.60, 0.16, 0.45, 0.42, -1.2, -0.20, out], [0.22, 0.52, -0.02, 0.62, -0.42, -1.05, 0.06, out],
  [0.29, 0.53, 0.02, 0.58, -0.26, -1.05, 0.03, ease], [0.78, 0.53, 0.0, 0.58, -0.24, -1.05, 0.03, ease], [1.12, 0.85, -2.4, 0.5, 0.2, -1.1, -0.3, ease],
];
const PUNCH_OUT = [
  [0, 0.6, -2.3, 0.5, 0.3, -1.0, 0.2], [0.17, -0.20, -0.12, 0.66, -0.35, -1.0, 1.0, out], [0.27, -0.26, -0.05, 0.72, -0.4, -1.0, 1.08, ease],
  [0.42, 0.62, 0.26, 0.42, 0.22, -1.45, -0.42, out], [0.52, 0.50, 0.08, 0.45, -0.12, -1.3, -0.14, ease], [0.62, 0.52, 0.12, 0.44, 0.0, -1.3, -0.18, ease],
  [1.35, 0.52, 0.09, 0.45, 0.0, -1.28, -0.16, ease], [1.8, 0.95, -2.5, 0.5, 0.2, -1.1, -0.3, ease],
];

export class UmpArm {
  constructor(camera) {
    this.camera = camera;
    this.t = -1; this.kick = 0;
    const g = (this.group = new THREE.Group()); g.visible = false; camera.add(g);
    // drawn after the strike-zone picture so the arm always passes in front of it
    const mat = (o) => new THREE.MeshStandardMaterial({ transparent: true, ...o });
    const lb = grain('leather'); lb.repeat.set(2, 2);
    const cb = grain('cloth'); cb.repeat.set(10, 14);
    const glove = mat({ color: '#343b42', roughness: 0.55, bumpMap: lb, bumpScale: 0.6 }), pad = mat({ color: '#1d2226', roughness: 0.5, bumpMap: lb, bumpScale: 0.8 });
    const gold = mat({ color: '#fdb913', roughness: 0.6 }), shirt = mat({ color: '#2a3444', roughness: 0.92, bumpMap: cb, bumpScale: 0.5 }), trim = mat({ color: '#e9e4d6', roughness: 0.85 });
    const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.renderOrder = 40; g.add(o); return o; };
    // hand: +y toward the knuckles, palm faces -x, thumb side is +z
    add(new RoundedBoxGeometry(0.046, 0.092, 0.092, 6, 0.02), glove, 0.004, 0.042, 0);
    add(new RoundedBoxGeometry(0.05, 0.056, 0.084, 5, 0.018), glove, -0.022, 0.062, -0.002); // solid inside the closed fingers
    for (let i = 0; i < 4; i++) {
      const z = 0.034 - i * 0.0226, k = [0.98, 1.04, 1.0, 0.88][i], y0 = [0.080, 0.086, 0.082, 0.073][i];
      add(taper([[0.018, y0 - 0.028, z], [0.012, y0 + 0.002, z], [-0.012, y0 + 0.014 * k, z], [-0.037 * k, y0 + 0.004, z], [-0.048 * k, y0 - 0.018, z], [-0.042 * k, y0 - 0.043, z], [-0.024, y0 - 0.05, z]], [0.0105 * k, 0.0132 * k, 0.013 * k, 0.013 * k, 0.0125 * k, 0.0115 * k, 0.0095 * k]), glove);
      // padded knuckle and a seam-edged strip down the back of each finger
      const kn = add(new RoundedBoxGeometry(0.02, 0.026, 0.0185 * k, 4, 0.0075), pad, 0.0175, y0 - 0.006, z); kn.rotation.z = 0.5;
      const f = add(new RoundedBoxGeometry(0.022, 0.009, 0.0155 * k, 3, 0.004), pad, -0.014, y0 + 0.0235 * k, z); f.rotation.z = 0.05;
    }
    // back of the hand: a moulded plate with a yellow flash
    const back = add(new RoundedBoxGeometry(0.012, 0.042, 0.066, 4, 0.0055), pad, 0.0255, 0.036, -0.002); back.rotation.z = 0.04;
    for (const q of [-1, 1]) { const l = add(new RoundedBoxGeometry(0.006, 0.0055, 0.034, 2, 0.002), gold, 0.0315, 0.037, -0.002 + q * 0.0135); l.rotation.x = q * 0.62; }
    // thumb folded down across the first two fingers
    add(taper([[0.004, 0.000, 0.026], [-0.004, 0.016, 0.044], [-0.022, 0.036, 0.054], [-0.044, 0.050, 0.047], [-0.060, 0.056, 0.026], [-0.063, 0.056, 0.006]], [0.018, 0.0185, 0.0162, 0.0148, 0.0138, 0.012]), glove);
    // wrist strap, then the shirt cuff and sleeve running down out of view
    const wrist = add(new THREE.CylinderGeometry(0.031, 0.031, 0.05, 28), glove, 0.002, -0.018, 0); wrist.scale.z = 1.15;
    const strap = add(new THREE.CylinderGeometry(0.0335, 0.0335, 0.022, 28), gold, 0.002, -0.024, 0); strap.scale.z = 1.15;
    const tab = add(new RoundedBoxGeometry(0.008, 0.019, 0.034, 2, 0.003), pad, 0.034, -0.024, 0.004); tab.rotation.y = 0.1;
    const prof = []; for (let i = 0; i <= 70; i++) { const u = i / 70; prof.push(new THREE.Vector2(0.0365 + 0.017 * Math.min(1, u * 2.4) + 0.0025 * Math.sin(u * 60) * (1 - u) + 0.002 * Math.sin(u * 13 + 1), -0.045 - u * 0.8)); }
    prof.unshift(new THREE.Vector2(0.03, -0.047));
    const sg = new THREE.LatheGeometry(prof.reverse(), 40), sp = sg.attributes.position;
    for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), a = Math.atan2(z, x), w = 1 + 0.035 * Math.sin(a * 3 + y * 60) + 0.02 * Math.sin(a * 5 - y * 95); sp.setXYZ(i, x * w, y, z * w * 1.1); }
    sg.computeVertexNormals(); add(sg, shirt);
    for (const [y, m] of [[-0.052, trim], [-0.063, shirt]]) { const c = add(new THREE.TorusGeometry(0.0375, 0.0042, 10, 44), m, 0, y, 0); c.rotation.x = Math.PI / 2; c.scale.set(1.02, 1.12, 1); }
  }

  // big = strike three
  punch(big) { this.keys = big ? PUNCH_OUT : STRIKE; this.big = big; this.t = 0; }
  hide() { this.t = -1; this.kick = 0; this.group.visible = false; }

  update(dt) {
    if (this.t < 0) return;
    this.t += dt;
    const K = this.keys, t = this.t;
    if (t >= K[K.length - 1][0]) { this.hide(); return; }
    let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], u = (b[7] || ease)(THREE.MathUtils.clamp((t - a[0]) / (b[0] - a[0]), 0, 1)), v = (n) => a[n] + (b[n] - a[n]) * u;
    const d = v(3), halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * d, halfW = halfH * this.camera.aspect;
    // on tall phone screens keep the fist inside the edge without letting it fill the view
    const size = THREE.MathUtils.clamp(0.55 + this.camera.aspect * 0.5, 0.75, 1.1);
    this.group.position.set(v(1) * Math.min(halfW, halfH * 1.25), v(2) * halfH, -d);
    this.group.rotation.set(v(4), v(5), v(6));
    this.group.scale.setScalar(size);
    this.group.visible = true;
    // a little jolt through the mask at the moment of the punch
    const hit = this.big ? 0.42 : 0.22, w = t - hit;
    this.kick = w > 0 ? Math.exp(-w * 9) * Math.sin(w * 34) * (this.big ? 1 : 0.4) : 0;
  }
}
