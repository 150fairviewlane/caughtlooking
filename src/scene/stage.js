import * as THREE from 'three';
import { skyDome, Look } from './look.js?v=20261223d';
import { addTeammates, benchTime, benchLight } from './extras.js?v=20261223d';
import { Park } from './park.js?v=20261223d';
import { parkConfig } from './parks/index.js?v=20261223d';
import { Pitcher, Batter, Catcher, Runners, Fielders, releaseFor, RELEASE_AT, dressAll } from './players.js?v=20261223d';
import { loadAthlete } from './athlete.js?v=20261223d';
import { ballTextures } from './textures.js?v=20261223d';
import { LIGHT, phaseNow, towards } from './daylight.js?v=20261223d';
import { UmpArm } from './umparm.js?v=20261223d';
import { BALL_R, PLATE_HALF, zoneFor } from '../daily.js?v=20261223d';

const CATCH_Z = 0.3;

export class Stage {
  constructor(canvas, { park } = {}) {
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.84;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = (this.scene = new THREE.Scene());
    scene.fog = new THREE.Fog('#b9b4bd', 260, 1300);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.08, 6000);
    this.look = new Look(renderer, scene, this.camera);

    this.buildSky();
    this.buildLights();
    this.park = new Park(scene, renderer, parkConfig(park || new URLSearchParams(location.search).get('park')));
    this.pitcher = new Pitcher(scene, this.park.mound);
    this.batter = new Batter(scene); this.leaving = []; // hitters on their way off after their turn
    this.catcher = new Catcher(scene);
    this.fielders = new Fielders(scene, this.park.bases);
    this.runners = new Runners(scene, this.park.bases);
    // real rigged bodies arrive a moment later; until then the simple built-in figures show
    this.athleteLoaded = loadAthlete(new URL('../../assets/models/athlete.glb', import.meta.url).href).then(() => { dressAll(); addTeammates(this.park.root, renderer, this.park.bench); }).catch((e) => console.warn('athlete model', e));
    this.buildBall();
    this.buildOverlay();
    this.buildGuide();
    this.buildAir();
    this.arm = new UmpArm(this.camera); scene.add(this.camera); // the player's own arm rides on the camera

    this.syncClock();

    this.camSide = -1; this.camSideTarget = -1;
    this.clock = 0;
    this.flight = null;
    this.listeners = {};
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  on(evt, fn) { this.listeners[evt] = fn; }
  emit(evt, ...a) { const fn = this.listeners[evt]; if (fn) fn(...a); }

  buildSky() {
    const { mesh, set } = skyDome();
    this.sky = mesh; this.setSky = set;
    this.scene.add(mesh);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
  }

  // soft light from all round, taken from the sky itself
  bakeSky() {
    const envScene = new THREE.Scene();
    const m = new THREE.Mesh(this.sky.geometry, this.sky.material); m.scale.setScalar(0.01); envScene.add(m);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3a4a2c' })); // green bounce off the grass
    ground.position.y = -2; envScene.add(ground);
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(envScene, 0.035, 0.1, 200);
    this.scene.environment = this.envRT.texture;
    if (old) old.dispose();
  }

  buildLights() {
    const dir = (this.sunLight = new THREE.DirectionalLight('#ffffff', 1));
    dir.target.position.set(0, 0, -16);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    const c = dir.shadow.camera; c.left = -34; c.right = 34; c.top = 34; c.bottom = -34; c.near = 1; c.far = 220;
    dir.shadow.bias = -0.0004; dir.shadow.normalBias = 0.03; dir.shadow.radius = 3;
    this.scene.add(dir, dir.target);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#5d4a33', 0.3); this.scene.add(this.hemi);
    // soft fill from above the field: the stadium lights
    this.fill = new THREE.DirectionalLight('#e8f0ff', 0.25);
    this.fill.position.set(10, 60, 40); this.scene.add(this.fill);
  }

  // Light the park for the time on the player's own clock. Cheap to call often: it only acts when the time of day changes.
  syncClock(phase = phaseNow()) {
    if (phase === this.phase) return;
    this.phase = phase;
    const L = LIGHT[phase], sun = (this.sun = towards(L.sun));
    this.sunLight.position.copy(sun).multiplyScalar(90).add(new THREE.Vector3(0, 0, -16));
    this.sunLight.color.set(L.key[0]); this.sunLight.intensity = L.key[1];
    this.fill.color.set(L.fill[0]); this.fill.intensity = L.fill[1];
    this.hemi.color.set(L.hemi[0]); this.hemi.groundColor.set(L.hemi[1]); this.hemi.intensity = L.hemi[2];
    this.renderer.toneMappingExposure = L.exposure;
    this.scene.environmentIntensity = L.env;
    this.scene.fog.color.set(L.fog);
    this.airGlow.value = L.dust;
    benchLight.value.set(L.key[0]).multiplyScalar(L.bench);
    this.park.setLamps(L.lamps, L.glow);
    const ready = this.setSky(L, sun, L.glowAt ? towards(L.glowAt) : sun);
    this.bakeSky();
    ready.then(() => { if (this.phase === phase) this.bakeSky(); });
  }

  buildBall() {
    this.ballMaps = ballTextures();
    const ball = (this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R * 1.25, 40, 28),
      new THREE.MeshStandardMaterial({ ...this.ballMaps, bumpScale: 1.5, roughness: 0.5, emissiveMap: this.ballMaps.map, emissive: '#ffffff', emissiveIntensity: 0.3 }),
    ));
    ball.castShadow = true;
    ball.visible = false;
    this.scene.add(ball);
    // soft contact shadow straight below the ball: a height cue for low pitches
    const sc = document.createElement('canvas'); sc.width = sc.height = 64;
    const sg = sc.getContext('2d'); const grd = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(0,0,0,0.85)'); grd.addColorStop(0.5, 'rgba(0,0,0,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = grd; sg.fillRect(0, 0, 64, 64);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, fog: false }));
    this.blob.renderOrder = 2; this.blob.visible = false;
    this.scene.add(this.blob);
    // fading ribbon trail
    this.trailN = 26;
    this.trailPts = [];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.trailN * 2 * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.trailN * 2 * 4), 4));
    const idx = [];
    for (let i = 0; i < this.trailN - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    geo.setIndex(idx);
    this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);
  }

  buildOverlay() {
    const g = (this.overlay = new THREE.Group());
    g.visible = false;
    g.renderOrder = 10;
    const lineMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthTest: false, fog: false });
    const fillMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, depthTest: false, fog: false });
    this.zoneFill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fillMat);
    this.zoneLines = [0, 1, 2, 3].map(() => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lineMat));
    this.marker = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 0.75, BALL_R * 1.12, 32), new THREE.MeshBasicMaterial({ color: '#46d38a', transparent: true, depthTest: false, fog: false, side: THREE.DoubleSide }));
    this.markerDot = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 0.75, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthTest: false, fog: false }));
    this.pathMat = new THREE.MeshBasicMaterial({ color: '#ffcf4a', transparent: true, opacity: 0.75, depthTest: false, fog: false });
    this.path = new THREE.Mesh(new THREE.BufferGeometry(), this.pathMat);
    // framing: where the catcher ended up holding it, joined to where it really crossed
    const fmat = new THREE.MeshBasicMaterial({ color: '#fdb913', transparent: true, opacity: 0.9, depthTest: false, fog: false, side: THREE.DoubleSide });
    this.frameRing = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 0.95, BALL_R * 1.25, 32, 1), fmat);
    this.frameLink = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fmat);
    g.add(this.zoneFill, ...this.zoneLines, this.path, this.frameLink, this.frameRing, this.markerDot, this.marker);
    g.traverse((o) => { o.renderOrder = 20; });
    this.scene.add(g);
  }

  // Air you can almost feel: dust drifting in the low sun, and a soft darkening at the corners of the screen.
  buildAir() {
    const N = 90, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos.set([(Math.random() - 0.5) * 16, Math.random() * 4.5, -1.5 - Math.random() * 22], i * 3); seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.airTime = { value: 0 }; this.airGlow = { value: 1 };
    const m = new THREE.ShaderMaterial({
      uniforms: { t: this.airTime, lit: this.airGlow, px: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float t, px; attribute float aSeed; varying float a;
        void main(){ vec3 p = position; float s = aSeed * 6.283;
          p.x = mod(p.x + 8.0 + t * (0.10 + aSeed * 0.12), 16.0) - 8.0; p.y += sin(t * 0.35 + s * 3.0) * 0.25; p.z += sin(t * 0.22 + s) * 0.4;
          vec4 v = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v;
          a = (0.35 + 0.65 * abs(sin(t * 0.7 + s * 5.0))) * smoothstep(0.8, 3.0, -v.z) * 0.17;
          gl_PointSize = clamp(px * (5.0 + aSeed * 7.0) / -v.z, 1.0, 5.0 * px / 2.0 + 1.0); }`,
      fragmentShader: `uniform float lit; varying float a; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.84, 0.58), a * lit * (1.0 - smoothstep(0.05, 0.5, d))); }`,
    });
    this.air = new THREE.Points(g, m); this.air.frustumCulled = false; this.air.renderOrder = 5;
    m.uniforms.px.value = this.renderer.getPixelRatio() * 1.6;
    this.scene.add(this.air);
    const v = document.createElement('div');
    v.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 46%,rgba(8,14,20,0) 52%,rgba(8,14,20,.38) 100%)';
    this.renderer.domElement.insertAdjacentElement('afterend', v);
  }

  // the player called strike three: a different move for each out (0, 1, 2)
  punchOut(out) { this.arm.punch(out, this.camSideTarget > 0); }

  // Everyone reacts to the call. result: 'strike' | 'ball' | 'k' | 'walk'; bases: who stands where afterwards;
  // over: the inning just ended. All of it is scenery and stops the moment the next pitch is asked for.
  afterCall({ result, bases, over }) {
    this.last = { result, over };
    this.batter.react(result);
    if (result === 'walk') this.runners.set([null, bases[1], bases[2]]); // the hitter himself is still on his way to first
    this.tossIn = over ? -1 : 1.15;
    this.tossTo = result === 'k' && !bases.some(Boolean) ? 'third' : 'mound'; // around the horn when nobody is on
  }
  setRunners(bases) { this.runners.set(bases); }

  // the catcher throws the ball back
  throwBack() {
    const third = this.tossTo === 'third', T = third ? 1.35 : 0.95;
    this.catcher.relax();
    this.catcher.throwBall((from) => {
      const to = third ? new THREE.Vector3(this.park.bases.third[0] + 2.3, 1.45, this.park.bases.third[1] - 3.6) : new THREE.Vector3(this.pitcher.mirror.scale.x * 0.12, 1.72, this.park.mound + 1.25);
      this.toss = { from, to, T, t: 0, third };
      if (!third) this.pitcher.receive(T);
    });
  }

  cheer() { this.park.cheer(2); }

  // optional faint zone outline shown during pitches (helper mode)
  buildGuide() {
    const m = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthTest: false, fog: false });
    this.guide = new THREE.Group();
    this.guideLines = [0, 1, 2, 3].map(() => { const l = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); l.renderOrder = 15; this.guide.add(l); return l; });
    this.guide.visible = false;
    this.guideOn = false;
    this.scene.add(this.guide);
  }

  setGuide(on) { this.guideOn = on; this.layoutGuide(); }

  layoutGuide() {
    if (!this.zone) { this.guide.visible = false; return; }
    const z = this.zone, w = PLATE_HALF * 2, h = z.top - z.bottom, cy = (z.top + z.bottom) / 2, t = 0.008;
    const [top, bot, left, right] = this.guideLines;
    top.scale.set(w, t, 1); top.position.set(0, z.top, 0);
    bot.scale.set(w, t * 1.6, 1); bot.position.set(0, z.bottom, 0);
    left.scale.set(t, h, 1); left.position.set(-PLATE_HALF, cy, 0);
    right.scale.set(t, h, 1); right.position.set(PLATE_HALF, cy, 0);
    this.guide.visible = this.guideOn;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.look.setSize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // keep ~56° horizontal view in landscape, cap vertical FOV in portrait
    const hfov = THREE.MathUtils.degToRad(74);
    const vfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / aspect));
    this.camera.fov = this.fov = THREE.MathUtils.clamp(vfov, 56, 70);
    this.camera.updateProjectionMatrix();
    // aim lower in tall (portrait) views so the plate stays on screen
    this.lookY = 1.36 - 19.72 * Math.tan(THREE.MathUtils.degToRad(9.4));
    // turn toward the plate so both the zone (near) and the pitcher (far) stay centered
    this.yawIn = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(4, 7.5, THREE.MathUtils.clamp((1.4 - aspect) / 0.9, 0, 1)));
  }

  setMatchup(pitcher, batter) {
    this.pitcher.setPitcher(pitcher); this.pitcherInfo = pitcher;
    const old = this.batter, walksUp = old.kind === 'k' || old.kind === 'walk'; // the first hitter is already in the box
    if (walksUp && !old.gone) { old.hurry(); this.leaving.push(old); } else old.dispose();
    while (this.leaving.length > 1) this.leaving.shift().dispose();
    this.batter = new Batter(this.scene, batter, { enter: walksUp });
    this.camSideTarget = batter.hand === 'R' ? -1 : 1; // ump sets up in the slot on the batter's side
    this.zone = zoneFor(batter.height);
    this.layoutGuide();
  }

  updateBoard(s) { this.park.scoreboard.draw(s); }

  // Kick off a delivery; emits 'cross' when the ball reaches the front of the plate.
  throwPitch(p) {
    this.hideReplay();
    this.toss = null; this.tossIn = -1; this.catcher.stopThrow(); this.endSwing(); this.ball.scale.setScalar(1);
    const r = releaseFor(this.pitcherInfo, p.release);
    this.pitcher.start(r);
    this.batter.start();
    this.catcher.relax();
    this.fielders.set(true, 0.6);
    const T = p.T;
    const v0 = {
      x: (p.x - r.x - 0.5 * p.acc.x * T * T) / T,
      y: (p.y - r.y - 0.5 * p.acc.y * T * T) / T,
      z: (0 - r.z) / T,
    };
    const tCatch = (CATCH_Z - r.z) / v0.z;
    const at = (t) => new THREE.Vector3(r.x + v0.x * t + 0.5 * p.acc.x * t * t, r.y + v0.y * t + 0.5 * p.acc.y * t * t, r.z + v0.z * t);
    this.flight = { p, at, T, tCatch, t: -RELEASE_AT, crossed: false, caught: false, reacting: false };
    this.trailPts = [];
  }

  // Slow-motion replay of the last pitch from just before release; resolves when the ball is caught.
  slowReplay(p, correct, speed = 0.3) {
    this.arm.hide();
    return new Promise((resolve) => {
      this.replayOver = resolve; // also called if the player moves on before it ends
      const lead = 0.55; // seconds of the delivery to show before release
      this.throwPitch(p);
      this.pitcher.t = RELEASE_AT - lead;
      this.pitcher.enter = 0; this.batter.jump(RELEASE_AT - lead);
      this.flight.t = -lead;
      this.flight.replay = true;
      this.slow = speed;
      this.ball.scale.setScalar(0.8); // true size, so you can see exactly what touched the zone
      this.swing = { t: 0, out: 0, view: this.replayView(p) };
      this.showZoneOnly();
      this.replayCall = correct;
      this.onReplayDone = () => { this.slow = 1; this.swing.done = true; this.showReplay(p, correct); if (this.last) { this.batter.react(this.last.result); if (!this.last.over) this.tossIn = 1.2; } resolve(); };
    });
  }

  // Where the replay camera ends up: beside the plate when height decided the pitch, high over the plate when the corners did.
  replayView(p) {
    const z = this.zone, side = -this.camSideTarget; // the side with no batter in the way
    const dx = Math.abs(Math.abs(p.x) - z.half), dy = Math.min(Math.abs(p.y - z.top), Math.abs(p.y - z.bottom));
    const outX = Math.abs(p.x) > z.half, outY = p.y > z.top || p.y < z.bottom, tall = outX === outY ? dy < dx : outY;
    const far = THREE.MathUtils.clamp(1.25 / this.camera.aspect, 1, 1.75), mid = (z.top + z.bottom) / 2;
    return tall ? { az: side * 1.12, r: 2.15 * far, h: mid + 0.2, drift: side * 0.2, fov: 27, look: new THREE.Vector3(0, mid, 0), ahead: 0.75 }
      : { az: side * 0.16, r: 1.2 * far, h: mid + 1.75 * far, drift: -side * 0.3, fov: 31, look: new THREE.Vector3(0, mid - 0.12, 0), ahead: 0.35 };
  }

  endSwing() { this.swing = null; if (this.camera.fov !== this.fov) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); } }

  // swings the camera out for a replay and back again; `u` = 0 is the umpire's own eyes
  replayCamera(realDt) {
    const S = this.swing; if (!S) return;
    S.t += realDt; if (S.done) S.out += realDt;
    const k = (x) => { x = THREE.MathUtils.clamp(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); };
    const u = k((S.t - 0.35) / 1.9) * (1 - k((S.out - 0.5) / 1.3));
    if (S.done && S.out > 1.85) { this.endSwing(); return; }
    if (u <= 0) return;
    const c = this.camera, V = S.view, f = this.flight, q0 = c.quaternion.clone(), az0 = Math.atan2(c.position.x, c.position.z), r0 = Math.hypot(c.position.x, c.position.z);
    const near = f && !f.crossed ? THREE.MathUtils.clamp((f.T - f.t) / f.T, 0, 1) : 0;
    const drift = V.drift * k((S.t - 2.6) / 3.2), az = THREE.MathUtils.lerp(az0, V.az + drift, u), rad = THREE.MathUtils.lerp(r0, V.r, u);
    c.position.set(Math.sin(az) * rad, THREE.MathUtils.lerp(c.position.y, V.h, u), Math.cos(az) * rad);
    c.lookAt(V.look.x, V.look.y + near * 0.12, V.look.z - near * V.ahead);
    c.quaternion.copy(q0.slerp(c.quaternion, k(u)));
    // push in as the ball arrives, so a pitch that only nicks the corner is easy to see
    const close = f && f.t > f.T * 0.5 && !S.done ? 1 : 0; S.zoom = (S.zoom || 0) + (close - (S.zoom || 0)) * (1 - Math.exp(-3.4 * realDt));
    c.fov = THREE.MathUtils.lerp(this.fov, V.fov, S.zoom * u); c.updateProjectionMatrix();
  }

  showZoneOnly() {
    this.showReplay(this.flight.p, null);
    this.marker.visible = false; this.markerDot.visible = false; this.path.visible = false;
    this.frameRing.visible = false; this.frameLink.visible = false;
  }

  showReplay(p, correct) {
    this.marker.visible = true; this.markerDot.visible = true; this.path.visible = true;
    const z = this.zone; const o = this.overlay;
    const w = PLATE_HALF * 2, h = z.top - z.bottom, cy = (z.top + z.bottom) / 2, t = 0.012;
    this.zoneFill.scale.set(w, h, 1); this.zoneFill.position.set(0, cy, 0);
    const [top, bot, left, right] = this.zoneLines;
    top.scale.set(w + t, t, 1); top.position.set(0, z.top, 0);
    bot.scale.set(w + t, t, 1); bot.position.set(0, z.bottom, 0);
    left.scale.set(t, h, 1); left.position.set(-PLATE_HALF, cy, 0);
    right.scale.set(t, h, 1); right.position.set(PLATE_HALF, cy, 0);
    this.marker.position.set(p.x, p.y, 0.001); this.markerDot.position.set(p.x, p.y, 0.0005);
    this.marker.material.color.set(correct === null ? '#9aa4ab' : correct ? '#46d38a' : '#ff4d3d');
    const fr = this.framing && p.frame;
    this.frameRing.visible = this.frameLink.visible = !!fr;
    if (fr) {
      const fx = p.x + fr.dx, fy = p.y + fr.dy, len = Math.hypot(fr.dx, fr.dy);
      this.frameRing.position.set(fx, fy, 0.0008);
      this.frameLink.scale.set(Math.max(0.001, len - BALL_R * 2), 0.006, 1);
      this.frameLink.position.set(p.x + fr.dx / 2, p.y + fr.dy / 2, 0.0007);
      this.frameLink.rotation.z = Math.atan2(fr.dy, fr.dx);
    }
    // pitch path
    const pts = [];
    for (let i = 0; i <= 40; i++) pts.push(this.flight.at((i / 40) * this.flight.T));
    const curve = new THREE.CatmullRomCurve3(pts);
    this.path.geometry.dispose();
    this.path.geometry = new THREE.TubeGeometry(curve, 60, 0.006, 6, false);
    o.visible = true;
    this.replayT = 0;
  }

  setFraming(on) { this.framing = !!on; }

  hideReplay() { this.overlay.visible = false; }

  updateTrail() {
    const pos = this.trail.geometry.attributes.position, col = this.trail.geometry.attributes.color;
    const cam = this.camera.position;
    const n = this.trailN;
    const pts = this.trailPts;
    const dir = new THREE.Vector3(), side = new THREE.Vector3(), view = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const p = pts[Math.min(i, pts.length - 1)];
      if (!p) { pos.setXYZ(i * 2, 0, -100, 0); pos.setXYZ(i * 2 + 1, 0, -100, 0); continue; }
      const q = pts[Math.min(i + 1, pts.length - 1)] || p;
      dir.subVectors(p, q); if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
      view.subVectors(cam, p);
      side.crossVectors(dir, view).normalize();
      const f = 1 - i / (n - 1);
      const wdt = BALL_R * 1.1 * f;
      pos.setXYZ(i * 2, p.x + side.x * wdt, p.y + side.y * wdt, p.z + side.z * wdt);
      pos.setXYZ(i * 2 + 1, p.x - side.x * wdt, p.y - side.y * wdt, p.z - side.z * wdt);
      const a = 0.5 * f * f;
      col.setXYZW(i * 2, 1, 0.95, 0.85, a); col.setXYZW(i * 2 + 1, 1, 0.95, 0.85, a);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
  }

  update(realDt) {
    this.clock += realDt;
    let dt = realDt * (this.slow ?? 1); // gameplay time (slows down during a replay)
    const fl = this.flight;
    if (fl && fl.replay && !fl.crossed && fl.t + dt >= fl.T) { // stop the ball right as it reaches the plate for a good look
      if (fl.hold === undefined) { dt = Math.max(0, fl.T - fl.t - 1e-5); fl.hold = 1.15; this.showReplay(fl.p, this.replayCall); this.frameRing.visible = this.frameLink.visible = false; }
      else if ((fl.hold -= realDt) > 0) dt = 0;
    }
    this.sim = (this.sim || 0) + dt;
    this.park.update(this.clock);
    this.airTime.value = benchTime.value = this.clock;
    this.pitcher.update(dt, this.clock);
    this.batter.update(dt, this.clock);
    for (const b of this.leaving) b.update(dt, this.clock);
    if (this.leaving.length && this.leaving[0].gone) this.leaving.shift();
    this.fielders.update(dt); this.runners.update(dt);
    if (this.tossIn > 0) { this.tossIn -= dt; if (this.tossIn <= 0) this.throwBack(); }
    // camera: ump crouched in the slot
    this.camSide += (this.camSideTarget - this.camSide) * (1 - Math.exp(-4 * realDt));
    const bob = Math.sin(this.clock * 1.3) * 0.006;
    this.camera.position.set(this.camSide * 0.36, 1.36 + bob, 1.72);
    const camX = this.camSide * 0.36;
    this.camera.lookAt(camX - this.camSide * 19.78 * Math.tan(this.yawIn), this.lookY, -18);
    this.catcher.fig.root.position.x = -this.camSide * 0.2;
    this.catcher.home.x = -this.camSide * 0.06;
    this.arm.update(realDt);
    const v = this.arm.view; if (v[0] || v[1] || v[2]) { this.camera.rotateY(v[0]); this.camera.rotateX(v[1]); this.camera.rotateZ(v[2]); }
    if (this.arm.kick) { this.camera.rotateZ(this.arm.kick * 0.012); this.camera.rotateX(this.arm.kick * 0.008); }
    this.replayCamera(realDt);
    if (this.debugCam) { this.camera.position.set(...this.debugCam[0]); this.camera.lookAt(...this.debugCam[1]); }

    const f = this.flight;
    if (f) {
      f.t += dt;
      if (f.t >= 0 && !f.caught) {
        const t = Math.min(f.t, f.tCatch);
        const p = f.at(t);
        this.ball.visible = true;
        this.ball.position.copy(p);
        this.ball.rotation.x -= dt * 60;
        this.blob.visible = true;
        const hgt = Math.max(0, p.y);
        this.blob.position.set(p.x, 0.012, p.z);
        this.blob.scale.setScalar(0.09 + hgt * 0.06);
        this.blob.material.opacity = THREE.MathUtils.clamp(1.1 - hgt * 0.45, 0.25, 0.95);
        p.t = this.sim;
        this.trailPts.unshift(p);
        while (this.trailPts.length > this.trailN || (this.trailPts.length > 2 && this.sim - this.trailPts[this.trailPts.length - 1].t > (f.replay ? 0.2 : 0.09))) this.trailPts.pop();
        if (!f.reacting && f.t > f.tCatch - 0.17) {
          f.reacting = true;
          const c = f.at(f.tCatch);
          this.catcher.setTarget(new THREE.Vector3(c.x, c.y, CATCH_Z + 0.06), 22);
        }
        if (!f.crossed && f.t >= f.T) { f.crossed = true; if (!f.replay) this.emit('cross', f.p); }
        if (f.t >= f.tCatch) {
          f.caught = true; this.emit('catch', f.p);
          if (f.replay && this.onReplayDone) { const done = this.onReplayDone; this.onReplayDone = null; setTimeout(done, 350); }
        }
      } else if (f.t < 0) {
        // in the pitcher's hand once he takes it out of the glove
        this.ball.visible = f.t > -0.3;
        if (this.ball.visible) this.pitcher.handAt(this.ball.position);
      }
      if (f.caught && this.framing && f.p.frame && !f.framed && f.t >= f.tCatch + 0.07) {
        f.framed = true;
        this.catcher.frame(f.p.frame.dx, f.p.frame.dy);
      }
      if (f.caught) {
        this.blob.visible = false;
        if (this.toss) this.flyBack(dt);
        else if (this.catcher.ballInHand) this.catcher.handAt(this.ball.position);
        else this.ball.position.copy(this.catcher.mitt.position).add(new THREE.Vector3(0, 0, -0.04));
        if (this.trailPts.length) this.trailPts.pop();
      }
    }
    this.catcher.update(dt);
    this.updateTrail();
    if (this.overlay.visible) {
      this.replayT += realDt;
      const pulse = 1 + Math.sin(this.replayT * 6) * 0.08;
      this.marker.scale.setScalar(pulse);
    }
    this.look.render(realDt);
  }

  flyBack(dt) {
    const o = this.toss; o.t += dt; const u = o.t / o.T;
    if (u >= 1) { if (o.third) this.ball.visible = false; else this.pitcher.gloveAt(this.ball.position); return; }
    this.ball.position.lerpVectors(o.from, o.to, u); this.ball.position.y += 4.9 * o.T * o.T * u * (1 - u);
    this.ball.rotation.x += dt * 14;
  }

  endPitch() {
    this.arm.hide();
    this.slow = 1; this.onReplayDone = null; this.endSwing();
    if (this.replayOver) { this.replayOver(); this.replayOver = null; }
    this.flight = null;
    this.ball.visible = false;
    this.blob.visible = false;
    this.trailPts = [];
    this.toss = null; this.tossIn = -1; this.catcher.stopThrow();
    this.pitcher.reset();
    this.catcher.relax();
    this.fielders.set(false);
  }
}
