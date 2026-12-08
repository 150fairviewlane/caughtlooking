import * as THREE from 'three';

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tex(c, { repeat = false, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

// Fine grain multiplied over the field layout (grass blades / dirt grit).
export function detailTexture() {
  const S = 256;
  const [c, g] = canvas(S);
  const img = g.createImageData(S, S);
  const r = seeded(7);
  for (let i = 0; i < S * S; i++) {
    const v = 150 + (r() - 0.5) * 70 + (r() < 0.04 ? 40 : 0);
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // soft blobs for low-frequency variation
  for (let i = 0; i < 60; i++) {
    const x = r() * S, y = r() * S, rad = 8 + r() * 30;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    const a = (r() - 0.5) * 0.16;
    grd.addColorStop(0, a > 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${-a})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return tex(c, { repeat: true, srgb: false });
}

export const FIELD_RECT = { x0: -95, z0: -150, size: 180 }; // world area covered by the layout map

// Top-down paint job of the whole playing surface.
export function fieldLayoutTexture({ wall, infield, colors = {} }) {
  const S = 2048;
  const [c, g] = canvas(S);
  const k = S / FIELD_RECT.size;
  g.setTransform(k, 0, 0, k, -FIELD_RECT.x0 * k, -FIELD_RECT.z0 * k); // draw in world x,z meters
  const C = {
    grassA: '#4e8a36', grassB: '#44802f', clay: '#b0603a', clayDark: '#9a5232', track: '#8a5236', chalk: '#f3efe4',
    ...colors,
  };
  // grass base
  g.fillStyle = C.grassA; g.fillRect(FIELD_RECT.x0, FIELD_RECT.z0, FIELD_RECT.size, FIELD_RECT.size);
  // diamond-check mow pattern
  g.save();
  g.rotate(Math.PI / 4);
  const band = 5.2;
  for (let i = -40; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      if ((i + j) % 2 === 0) continue;
      g.fillStyle = C.grassB;
      g.fillRect(i * band, j * band, band, band);
    }
  }
  g.restore();
  // warning track along the outfield wall
  g.strokeStyle = C.track; g.lineWidth = 9.0; g.lineJoin = 'round';
  g.beginPath(); wall.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.stroke();
  // infield skin (Georgia red clay)
  const { mound, arcR, bases } = infield;
  g.fillStyle = C.clay;
  g.beginPath();
  g.moveTo(0, 0);
  const a0 = Math.atan2(-1, -1), a1 = Math.atan2(-1, 1); // directions of 3B and 1B lines in canvas space (x, z)
  // find where arc meets the foul lines (solve |p - mound| = arcR along each line)
  const hit = (dx, dz) => {
    // p = t*(dx,dz); |t*d - m|^2 = R^2
    const mz = mound;
    const b = -2 * (dz * mz); const cc = mz * mz - arcR * arcR;
    return (-b + Math.sqrt(b * b - 4 * cc)) / 2;
  };
  const s = Math.SQRT1_2;
  const t3 = hit(-s, -s), t1 = hit(s, -s);
  g.lineTo(-s * t3, -s * t3);
  const ang3 = Math.atan2(-s * t3 - mound, -s * t3), ang1 = Math.atan2(-s * t1 - mound, s * t1);
  g.arc(0, mound, arcR, ang3, ang1, false);
  g.lineTo(0, 0);
  g.closePath(); g.fill();
  void a0; void a1;
  // infield grass (shrunken diamond)
  const ctr = [0, bases.second[1] / 2];
  const sc = 0.925;
  const P = [[0, 0], bases.first, bases.second, bases.third].map(([x, z]) => [ctr[0] + (x - ctr[0]) * sc, ctr[1] + (z - ctr[1]) * sc]);
  g.fillStyle = C.grassA;
  g.save();
  g.beginPath(); P.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath();
  g.clip();
  g.fillStyle = C.grassA; g.fill();
  g.rotate(Math.PI / 4);
  for (let i = -20; i < 20; i++) for (let j = -20; j < 20; j++) {
    if ((i + j) % 2 === 0) continue;
    g.fillStyle = C.grassB; g.fillRect(i * band, j * band, band, band);
  }
  g.restore();
  // base paths from home to 1B / 3B
  g.strokeStyle = C.clay; g.lineWidth = 1.6; g.lineCap = 'butt';
  for (const b of [bases.first, bases.third]) { g.beginPath(); g.moveTo(0, 0); g.lineTo(b[0], b[1]); g.stroke(); }
  // circles: home plate, mound, base cutouts
  const circle = (x, z, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, z, r, 0, Math.PI * 2); g.fill(); };
  circle(0, 0.6, 4.1, C.clay);
  circle(0, mound, 2.75, C.clay);
  for (const b of [bases.first, bases.second, bases.third]) circle(b[0], b[1], 3.2, C.clay);
  // subtle darker raked rings
  g.strokeStyle = 'rgba(80,30,10,0.18)'; g.lineWidth = 0.08;
  for (let r = 1; r < 4; r += 0.35) { g.beginPath(); g.arc(0, 0.6, r, 0, Math.PI * 2); g.stroke(); }
  for (let r = 0.6; r < 2.7; r += 0.3) { g.beginPath(); g.arc(0, mound, r, 0, Math.PI * 2); g.stroke(); }
  // foul lines all the way to the wall
  g.strokeStyle = C.chalk; g.lineWidth = 0.1;
  const far = 125;
  for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(0, 0); g.lineTo(sx * s * far, -s * far); g.stroke(); }
  return tex(c, { aniso: 16 });
}

export function brickTexture() {
  const [c, g] = canvas(512);
  const r = seeded(11);
  g.fillStyle = '#d9cbb8'; g.fillRect(0, 0, 512, 512);
  const bw = 64, bh = 24;
  for (let row = 0; row < 512 / bh; row++) {
    for (let col = -1; col < 512 / bw + 1; col++) {
      const x = col * bw + (row % 2 ? bw / 2 : 0), y = row * bh;
      const shade = 0.78 + r() * 0.28;
      const R = Math.round(158 * shade), G = Math.round(72 * shade), B = Math.round(52 * shade);
      g.fillStyle = `rgb(${R},${G},${B})`;
      g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    }
  }
  const t = tex(c, { repeat: true });
  return t;
}

export function stoneTexture() {
  const [c, g] = canvas(256);
  const r = seeded(19);
  g.fillStyle = '#cfc6b6'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = `rgba(${90 + r() * 60},${80 + r() * 50},${60 + r() * 40},${r() * 0.18})`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3);
  }
  g.strokeStyle = 'rgba(90,80,70,0.35)'; g.lineWidth = 2;
  for (let y = 0; y <= 256; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  return tex(c, { repeat: true });
}

// One tile = 8x8 windows. Used for skyline buildings (map + emissive).
export function windowTextures() {
  const S = 512;
  const [c, g] = canvas(S);
  const [ce, ge] = canvas(S);
  const r = seeded(23);
  g.fillStyle = '#6f7680'; g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  const n = 8, cell = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = i * cell + cell * 0.18, y = j * cell + cell * 0.22, w = cell * 0.64, h = cell * 0.52;
    const lit = r() < 0.42;
    g.fillStyle = lit ? '#e8c890' : (r() < 0.5 ? '#2d3a4a' : '#3b4a5c');
    g.fillRect(x, y, w, h);
    if (lit) {
      const warm = r() < 0.75;
      ge.fillStyle = warm ? `rgb(255,${180 + r() * 50},${100 + r() * 40})` : 'rgb(210,230,255)';
      ge.fillRect(x, y, w, h);
    }
  }
  const map = tex(c, { repeat: true });
  const em = tex(ce, { repeat: true });
  return { map, em };
}

export function ballTexture() {
  const [c, g] = canvas(256, 128);
  g.fillStyle = '#f7f3ea'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#c4302b'; g.lineWidth = 3;
  for (const off of [0, 128]) {
    g.beginPath();
    for (let x = 0; x <= 128; x += 2) {
      const y = 64 + Math.sin((x / 128) * Math.PI * 2) * 34 * (off ? -1 : 1);
      x === 0 ? g.moveTo(x + off, y) : g.lineTo(x + off, y);
    }
    g.stroke();
  }
  return tex(c);
}

export function glowTexture() {
  const [c, g] = canvas(128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,246,225,0.85)');
  grd.addColorStop(0.45, 'rgba(255,220,170,0.22)');
  grd.addColorStop(1, 'rgba(255,200,150,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return tex(c);
}

export function cloudTexture(seed = 3) {
  const [c, g] = canvas(512, 256);
  const r = seeded(seed);
  for (let i = 0; i < 70; i++) {
    const x = 60 + r() * 392, y = 90 + r() * 90 - Math.abs(x - 256) * 0.12, rad = 25 + r() * 55;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.32)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return tex(c);
}

export function foliageTexture() {
  const [c, g] = canvas(256);
  const r = seeded(31);
  g.fillStyle = '#28422a'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = r() * 256, y = r() * 256, rad = 3 + r() * 9;
    g.fillStyle = `rgba(${30 + r() * 40},${60 + r() * 50},${30 + r() * 25},0.7)`;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  return tex(c, { repeat: true });
}

// Big scoreboard face. Redrawn when the count changes.
export class ScoreboardTexture {
  constructor() {
    [this.c, this.g] = canvas(1024, 480);
    this.texture = tex(this.c, { aniso: 4 });
    this.draw({ balls: 0, strikes: 0, outs: 0, runs: 0, batter: '', pitcher: '', mph: null });
  }
  draw(s) {
    const g = this.g, W = 1024, H = 480;
    g.fillStyle = '#0d1418'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#16232a'; g.fillRect(14, 14, W - 28, H - 28);
    // brand bar
    g.fillStyle = '#fdb913'; g.fillRect(14, 14, W - 28, 96);
    g.fillStyle = '#10181c';
    g.font = '900 70px "Bungee", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('CAUGHT LOOKING', W / 2, 64);
    g.textAlign = 'left';
    g.font = '700 44px "Inter", Arial, sans-serif';
    g.fillStyle = '#e9e4d6';
    g.fillText(`AT BAT  ${s.batter || ''}`.toUpperCase(), 44, 160);
    g.fillStyle = '#9fb3ba';
    g.fillText(`PITCHING  ${s.pitcher || ''}`.toUpperCase(), 44, 214);
    const dots = (label, n, max, y, col) => {
      g.fillStyle = '#e9e4d6'; g.font = '800 54px "Inter", Arial, sans-serif';
      g.fillText(label, 44, y);
      for (let i = 0; i < max; i++) {
        g.beginPath(); g.arc(250 + i * 70, y, 24, 0, Math.PI * 2);
        g.fillStyle = i < n ? col : '#2b3a41'; g.fill();
      }
    };
    dots('BALL', s.balls, 3, 300, '#46d38a');
    dots('STRIKE', s.strikes, 2, 370, '#fdb913');
    dots('OUT', s.outs, 2, 440, '#e5432f');
    g.textAlign = 'right';
    g.fillStyle = '#e9e4d6'; g.font = '800 44px "Inter", Arial, sans-serif';
    g.fillText('RUNS', W - 50, 290);
    g.font = '900 150px "Bungee", Impact, sans-serif'; g.fillStyle = '#ffcf4a';
    g.fillText(String(s.runs), W - 50, 405);
    if (s.mph) {
      g.font = '800 44px "Inter", Arial, sans-serif'; g.fillStyle = '#9fb3ba';
      g.fillText(`${s.mph} MPH`, W - 260, 290);
    }
    this.texture.needsUpdate = true;
  }
}
