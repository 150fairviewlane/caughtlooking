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

// One tile = four seats wide, one row deep: folded seat, back and the shadow under the row behind.
export function seatTexture(color) {
  const W = 256, H = 128, [c, g] = canvas(W, H), r = seeded(5);
  g.fillStyle = '#6d6a64'; g.fillRect(0, 0, W, H);
  const lg = g.createLinearGradient(0, 0, 0, H); lg.addColorStop(0, 'rgba(0,0,0,.15)'); lg.addColorStop(0.7, 'rgba(0,0,0,.35)'); lg.addColorStop(1, 'rgba(0,0,0,.75)');
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 4; i++) {
    const x = i * 64;
    g.globalAlpha = 1; g.fillStyle = color; g.beginPath(); g.moveTo(x + 7, 78); g.lineTo(x + 9, 16); g.quadraticCurveTo(x + 32, 6, x + 55, 16); g.lineTo(x + 57, 78); g.fill();
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x + 10, 14, 44, 6);
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + 8, 60, 48, 18);
    g.fillStyle = color; g.fillRect(x + 9, 76, 46, 16); g.fillStyle = `rgba(255,255,255,${0.06 + r() * 0.08})`; g.fillRect(x + 9, 76, 46, 6);
  }
  const t = tex(c, { repeat: true, aniso: 4 }); return t;
}
export function stepsTexture() {
  const [c, g] = canvas(64);
  g.fillStyle = '#a9a398'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#6f6a62'; g.fillRect(0, 38, 64, 26); g.fillStyle = '#d9c36a'; g.fillRect(0, 34, 64, 4);
  return tex(c, { repeat: true });
}
// LED ribbon board that runs along the deck fronts
export function ribbonTexture(words = ['CAUGHT LOOKING', 'MAKE THE CALL', 'BALL OR STRIKE?']) {
  const [c, g] = canvas(2048, 80);
  const lg = g.createLinearGradient(0, 0, 0, 80); lg.addColorStop(0, '#0e2f45'); lg.addColorStop(1, '#0a1c2b'); g.fillStyle = lg; g.fillRect(0, 0, 2048, 80);
  g.textBaseline = 'middle'; g.textAlign = 'center';
  words.forEach((w, i) => {
    const x = (i + 0.5) * (2048 / words.length);
    g.fillStyle = i % 2 ? '#7fd8dc' : '#ffc93c'; g.font = '800 50px "Inter", Arial, sans-serif'; g.fillText(w, x, 43);
    for (let k = -1; k <= 1; k++) { g.fillStyle = k ? '#1d6f72' : '#e5432f'; g.beginPath(); g.arc(x + 341 + k * 34, 40, 8, 0, 7); g.fill(); }
  });
  g.fillStyle = 'rgba(0,0,0,.22)'; for (let x = 0; x < 2048; x += 4) g.fillRect(x, 0, 1, 80);
  g.fillStyle = '#c6ccd0'; g.fillRect(0, 0, 2048, 3); g.fillStyle = '#2a3034'; g.fillRect(0, 76, 2048, 4);
  const t = tex(c, { repeat: true }); t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// The lit walkway behind each seating deck: warm ceiling lights, stands, doorways, people passing.
export function concourseTexture() {
  const W = 512, H = 160, [c, g] = canvas(W, H), r = seeded(61);
  const lg = g.createLinearGradient(0, 0, 0, H); lg.addColorStop(0, '#5a4630'); lg.addColorStop(0.35, '#3a3029'); lg.addColorStop(1, '#17181a'); g.fillStyle = lg; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 4; i++) {
    const x = i * 128, kind = i % 4;
    g.fillStyle = ['#8a6a3e', '#20343c', '#7d3b2a', '#2c3230'][kind]; g.fillRect(x + 14, 44, 100, 92);
    const wg = g.createLinearGradient(0, 50, 0, 130); wg.addColorStop(0, '#ffe2a8'); wg.addColorStop(1, '#a46a30');
    g.fillStyle = kind === 1 ? '#6fa3ad' : wg; g.globalAlpha = kind === 3 ? 0.35 : 0.85; g.fillRect(x + 22, 62, 84, 44); g.globalAlpha = 1;
    g.fillStyle = '#e8dfc8'; g.fillRect(x + 22, 48, 84, 8);
    for (let k = 0; k < 3; k++) { const px = x + 10 + r() * 108, h = 52 + r() * 14; g.fillStyle = ['#1a1a1c', '#2d2620', '#3a4348'][k]; g.fillRect(px, H - h, 13, h); g.beginPath(); g.arc(px + 6.5, H - h - 6, 7, 0, 7); g.fill(); }
    g.fillStyle = '#23272a'; g.fillRect(x, 0, 8, H);
    for (const lx of [36, 92]) { const gl = g.createRadialGradient(x + lx, 14, 0, x + lx, 14, 34); gl.addColorStop(0, 'rgba(255,236,196,1)'); gl.addColorStop(0.2, 'rgba(255,214,150,.6)'); gl.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = gl; g.fillRect(x + lx - 34, 0, 68, 50); }
  }
  const t = tex(c, { repeat: true }); t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// Looking into an arch: a warm lit walkway with lamps, a far doorway and a few people.
export function archTexture() {
  const [c, g] = canvas(256), r = seeded(83);
  const lg = g.createLinearGradient(0, 0, 0, 256); lg.addColorStop(0, '#6b4a2c'); lg.addColorStop(0.5, '#4a3524'); lg.addColorStop(1, '#211a16'); g.fillStyle = lg; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#33261c'; g.fillRect(36, 96, 184, 160); g.fillStyle = '#7a5630'; g.fillRect(70, 120, 116, 136); g.fillStyle = '#d6a866'; g.fillRect(92, 138, 72, 60);
  for (const x of [64, 128, 192]) { const gl = g.createRadialGradient(x, 70, 0, x, 70, 60); gl.addColorStop(0, 'rgba(255,232,186,1)'); gl.addColorStop(0.15, 'rgba(255,206,138,.7)'); gl.addColorStop(1, 'rgba(255,180,90,0)'); g.fillStyle = gl; g.fillRect(0, 0, 256, 180); }
  for (let k = 0; k < 7; k++) { const x = 14 + r() * 220, h = 74 + r() * 16; g.fillStyle = ['#15161a', '#2a211b', '#3b4a52', '#5b2b24', '#c9c2b2'][k % 5]; g.fillRect(x, 256 - h, 20, h); g.fillStyle = '#6b4430'; g.beginPath(); g.arc(x + 10, 256 - h - 9, 9, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(20,16,14,.85)'; g.fillRect(0, 214, 256, 5); for (let x = 0; x < 256; x += 11) g.fillRect(x, 214, 2, 42);
  return tex(c);
}
export function deckTexture() {
  const [c, g] = canvas(64);
  for (let x = 0; x < 64; x++) { const v = 150 + Math.round(60 * Math.sin((x / 64) * Math.PI * 8)); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, 64); }
  return tex(c, { repeat: true });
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

// Big video board face. Redrawn when the count changes.
export class ScoreboardTexture {
  constructor() {
    [this.c, this.g] = canvas(2048, 960);
    this.texture = tex(this.c, { aniso: 8 });
    this.last = { balls: 0, strikes: 0, outs: 0, runs: 0, batter: '', pitcher: '', mph: null };
    this.draw(this.last);
    // the display font arrives after the first paint
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('900 70px "Bungee"'), document.fonts.load('800 50px "Inter"')]).then(() => this.draw(this.last), () => {});
  }
  draw(s) {
    this.last = s;
    const g = this.g, W = 2048, H = 960;
    const box = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.fill(); };
    const text = (t, x, y, font, fill, align = 'left', max) => { g.font = font; g.fillStyle = fill; g.textAlign = align; g.fillText(t, x, y, max); };
    const SANS = '"Inter", Arial, sans-serif', SHOW = '"Bungee", Impact, sans-serif';
    g.textBaseline = 'middle';
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#12333a'); bg.addColorStop(1, '#081317'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // slanted light beams across the background
    for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(90,190,195,${0.05 + (i % 3) * 0.02})`; g.beginPath(); g.moveTo(i * 340 - 160, H); g.lineTo(i * 340 + 260, 0); g.lineTo(i * 340 + 370, 0); g.lineTo(i * 340 - 50, H); g.fill(); }
    // title bar
    const tb = g.createLinearGradient(0, 0, 0, 180); tb.addColorStop(0, '#ffcf4a'); tb.addColorStop(1, '#f2a50c'); g.fillStyle = tb; g.fillRect(0, 0, W, 176);
    g.fillStyle = '#10181c'; g.fillRect(0, 176, W, 10);
    text('CAUGHT LOOKING', W / 2, 96, `900 132px ${SHOW}`, '#10181c', 'center', W - 200);
    // names
    const name = (label, who, y, c) => { box(56, y, 1180, 122, 18, 'rgba(4,12,15,.62)'); g.fillStyle = c; g.fillRect(56, y + 16, 10, 90); text(label, 96, y + 64, `800 40px ${SANS}`, '#8fb3ba'); text((who || '').toUpperCase(), 330, y + 65, `800 66px ${SANS}`, '#f4efe3', 'left', 880); };
    name('AT BAT', s.batter, 226, '#fdb913'); name('PITCHING', s.pitcher, 366, '#2fa3a7');
    // count
    box(56, 520, 1180, 384, 24, 'rgba(4,12,15,.62)');
    const dots = (label, n, max, y, col) => {
      text(label, 100, y, `800 78px ${SANS}`, '#f4efe3');
      for (let i = 0; i < max; i++) {
        const x = 610 + i * 150;
        if (i < n) { const gl = g.createRadialGradient(x, y, 20, x, y, 78); gl.addColorStop(0, col); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 0.45; g.fillStyle = gl; g.fillRect(x - 80, y - 60, 160, 120); g.globalAlpha = 1; }
        g.beginPath(); g.arc(x, y, 42, 0, 7); g.fillStyle = i < n ? col : '#22343b'; g.fill();
      }
    };
    dots('BALL', s.balls, 3, 592, '#46d38a'); dots('STRIKE', s.strikes, 2, 712, '#fdb913'); dots('OUT', s.outs, 2, 832, '#ff5a45');
    // runs and pitch speed
    box(1284, 226, 708, 400, 24, 'rgba(4,12,15,.62)');
    text('RUNS', 1638, 284, `800 60px ${SANS}`, '#8fb3ba', 'center'); text(String(s.runs), 1638, 470, `900 290px ${SHOW}`, '#ffcf4a', 'center');
    box(1284, 656, 708, 248, 24, 'rgba(4,12,15,.62)');
    text('LAST PITCH', 1638, 706, `800 46px ${SANS}`, '#8fb3ba', 'center');
    text(s.mph ? `${s.mph} MPH` : '– –', 1638, 814, `900 120px ${SHOW}`, '#f4efe3', 'center', 660);
    // fine LED grid
    g.fillStyle = 'rgba(0,0,0,.13)'; for (let x = 0; x < W; x += 8) g.fillRect(x, 0, 2, H); for (let y = 0; y < H; y += 8) g.fillRect(0, y, W, 2);
    this.texture.needsUpdate = true;
  }
}
