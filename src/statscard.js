// Pitch Stats: the zone drawing (used in the stats list and on the graphic) and the 1080x1350 share graphic.
// Same look as the player's result card (src/sharecard.js), so posts feel like one brand.
import { zoneFor, PLATE_HALF, BALL_R } from './daily.js';

const W = 1080, H = 1350;
const C = { bg: '#2a1307', bg2: '#3b1d0b', yellow: '#fdb913', cream: '#f6efdf', ink: '#10181c', green: '#2fbf71', gold: '#ffd25e', red: '#e5432f', gray: '#5b524b' };
const DISPLAY = '"Bungee", Impact, "Arial Black", sans-serif';
const BODY = '"Inter Variable", Inter, "Helvetica Neue", Arial, sans-serif';

export const callWord = (c) => (c === 'S' ? 'STRIKE' : 'BALL');
// "in the zone by 0.4 in" / "missed the zone by 1.2 in" (edgeIn > 0 means the ball touched the zone)
export function edgeWords(edgeIn) {
  const e = Math.abs(edgeIn);
  if (e < 0.05) return 'right on the edge';
  return edgeIn > 0 ? `in the zone by ${e.toFixed(1)} in` : `missed the zone by ${e.toFixed(1)} in`;
}
export const otherCall = (c) => (c === 'S' ? 'B' : 'S');

// How the zone + ball are laid out, seen from behind the catcher (first base side on the right).
// Returns a mapper from meters to a w x h box.
function zoneMap(batter, w, h) {
  const zone = zoneFor(batter.height);
  const x0 = -0.42, x1 = 0.42;
  const y0 = zone.bottom - 0.26, y1 = zone.top + 0.26;
  const s = Math.min(w / (x1 - x0), h / (y1 - y0));
  const ox = (w - (x1 - x0) * s) / 2, oy = (h - (y1 - y0) * s) / 2;
  return {
    zone, s,
    X: (x) => ox + (x - x0) * s,
    Y: (y) => oy + (y1 - y) * s,
    clampX: (x) => Math.min(x1 - 0.03, Math.max(x0 + 0.03, x)),
    clampY: (y) => Math.min(y1 - 0.03, Math.max(y0 + 0.03, y)),
  };
}

// Small SVG for the stats list.
export function zoneSvg(pitch, batter, size = 92) {
  const w = size, h = Math.round(size * 1.15);
  const m = zoneMap(batter, w, h);
  const L = m.X(-PLATE_HALF), R = m.X(PLATE_HALF), T = m.Y(m.zone.top), B = m.Y(m.zone.bottom);
  const cx = m.X(m.clampX(pitch.x)), cy = m.Y(m.clampY(pitch.y)), r = Math.max(3, BALL_R * m.s);
  const third = (a, b, k) => a + ((b - a) * k) / 3;
  const grid = [1, 2].map((k) => `<line x1="${third(L, R, k)}" y1="${T}" x2="${third(L, R, k)}" y2="${B}"/><line x1="${L}" y1="${third(T, B, k)}" x2="${R}" y2="${third(T, B, k)}"/>`).join('');
  const color = pitch.call === 'S' ? C.yellow : C.cream;
  const side = batter.hand === 'R' ? 4 : w - 4;
  const anchor = batter.hand === 'R' ? 'start' : 'end';
  return `<svg class="mini-zone" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <rect x="0" y="0" width="${w}" height="${h}" rx="10" fill="${C.bg}"/>
    <g stroke="rgba(246,239,223,.25)" stroke-width="1">${grid}</g>
    <rect x="${L}" y="${T}" width="${R - L}" height="${B - T}" fill="none" stroke="${C.cream}" stroke-width="2"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="${C.ink}" stroke-width="1.5"/>
    <text x="${side}" y="${h - 6}" fill="rgba(246,239,223,.6)" font-size="10" font-weight="700" text-anchor="${anchor}" font-family="Inter, Arial, sans-serif">${batter.hand}HB</text>
  </svg>`;
}

function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
}

function drawZone(g, pitch, batter, bx, by, bw, bh) {
  const m = zoneMap(batter, bw, bh);
  g.save(); g.translate(bx, by);
  g.fillStyle = 'rgba(16,24,28,0.55)'; rr(g, 0, 0, bw, bh, 28); g.fill();
  const L = m.X(-PLATE_HALF), R = m.X(PLATE_HALF), T = m.Y(m.zone.top), B = m.Y(m.zone.bottom);
  // 3x3 grid
  g.strokeStyle = 'rgba(246,239,223,0.22)'; g.lineWidth = 3;
  for (const k of [1, 2]) {
    const gx = L + ((R - L) * k) / 3, gy = T + ((B - T) * k) / 3;
    g.beginPath(); g.moveTo(gx, T); g.lineTo(gx, B); g.moveTo(L, gy); g.lineTo(R, gy); g.stroke();
  }
  g.strokeStyle = C.cream; g.lineWidth = 6; g.strokeRect(L, T, R - L, B - T);
  // home plate, under the zone
  const py = Math.min(bh - 30, B + 46), pw = R - L;
  g.fillStyle = 'rgba(246,239,223,0.85)';
  g.beginPath(); g.moveTo(L, py); g.lineTo(R, py); g.lineTo(R, py + 10); g.lineTo(L + pw / 2, py + 26); g.lineTo(L, py + 10); g.closePath(); g.fill();
  // ball
  const cx = m.X(m.clampX(pitch.x)), cy = m.Y(m.clampY(pitch.y)), r = Math.max(10, BALL_R * m.s);
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 16;
  g.fillStyle = '#fbf8f1'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = C.red; g.lineWidth = 3;
  g.beginPath(); g.arc(cx - r * 1.25, cy, r * 0.9, -0.75, 0.75); g.stroke();
  g.beginPath(); g.arc(cx + r * 1.25, cy, r * 0.9, Math.PI - 0.75, Math.PI + 0.75); g.stroke();
  // ring in the true call's colour
  g.strokeStyle = pitch.call === 'S' ? C.yellow : C.cream; g.lineWidth = 5;
  g.beginPath(); g.arc(cx, cy, r + 9, 0, Math.PI * 2); g.stroke();
  // batter side
  g.fillStyle = 'rgba(246,239,223,0.65)'; g.font = `800 26px ${BODY}`;
  g.textAlign = batter.hand === 'R' ? 'left' : 'right';
  g.fillText(`${batter.hand}HB`, batter.hand === 'R' ? 22 : bw - 22, bh - 22);
  g.restore();
}

function fitText(g, text, font, size, maxW) {
  let s = size;
  g.font = font.replace('$', s);
  while (g.measureText(text).width > maxW && s > 16) { s -= 2; g.font = font.replace('$', s); }
  return s;
}

// row: { pitch, batter, inning, inningNo, dateText, calls, wrong, wrongPct, count, site }
export async function drawStatGraphic(row) {
  const { pitch, batter, inning } = row;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  try { await Promise.all([document.fonts.load('120px Bungee'), document.fonts.load('700 40px "Inter Variable"')]); } catch { /* fallback fonts */ }

  // background, same as the result card
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 420, 40, W / 2, 420, 780);
  glow.addColorStop(0, 'rgba(253,185,19,0.26)'); glow.addColorStop(1, 'rgba(253,185,19,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.06; g.fillStyle = C.yellow;
  for (let i = -6; i <= 6; i++) { g.beginPath(); g.moveTo(W / 2, 360); g.lineTo(W / 2 + i * 220 - 60, H); g.lineTo(W / 2 + i * 220 + 60, H); g.closePath(); g.fill(); }
  g.restore();
  g.lineWidth = 14; g.strokeStyle = C.yellow; rr(g, 26, 26, W - 52, H - 52, 44); g.stroke();

  // logo + label
  try {
    const logo = await loadImage('assets/logo.png');
    const lw = 190, lh = lw * (logo.height / logo.width);
    g.drawImage(logo, (W - lw) / 2, 58, lw, lh);
  } catch { g.fillStyle = C.yellow; g.font = `64px ${DISPLAY}`; g.textAlign = 'center'; g.fillText('CAUGHT LOOKING', W / 2, 160); }
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = C.gold; g.font = `800 32px ${BODY}`;
  g.fillText(`INNING #${row.inningNo}  ·  ${row.dateText}`.toUpperCase(), W / 2, 312);

  // left: the fans' verdict, or just the question when fan stats are off
  const lx = 330;
  if (row.showStats === false) {
    g.fillStyle = C.cream; g.font = `128px ${DISPLAY}`; g.fillText('BALL', lx, 540);
    g.fillStyle = C.gold; g.font = `64px ${DISPLAY}`; g.fillText('OR', lx, 625);
    g.fillStyle = C.yellow; g.font = `118px ${DISPLAY}`;
    fitText(g, 'STRIKE?', `$px ${DISPLAY}`, 118, 540); g.fillText('STRIKE?', lx, 760);
  } else {
    const wrongCall = callWord(otherCall(pitch.call));
    g.fillStyle = C.cream; g.font = `200px ${DISPLAY}`;
    g.fillText(`${row.wrongPct}%`, lx, 560);
    g.fillStyle = 'rgba(246,239,223,0.85)';
    fitText(g, `of ${row.calls.toLocaleString('en-US')} fans called it a`, `700 $px ${BODY}`, 40, 520);
    g.fillText(`of ${row.calls.toLocaleString('en-US')} fans called it a`, lx, 630);
    g.fillStyle = C.red; g.font = `128px ${DISPLAY}`;
    g.fillText(wrongCall, lx, 772);
  }

  // right: where it really was
  drawZone(g, pitch, batter, 640, 380, 380, 430);

  // the truth
  const truth = `IT WAS A ${callWord(pitch.call)}.`;
  g.font = `66px ${DISPLAY}`;
  const tw = g.measureText(truth).width + 90;
  g.save(); g.translate(W / 2, 905); g.rotate(-0.025);
  g.fillStyle = C.yellow; rr(g, -tw / 2, -58, tw, 112, 24); g.fill();
  g.fillStyle = C.ink; g.fillText(truth, 0, 24);
  g.restore();

  // details
  const edgeText = edgeWords(pitch.edgeIn);
  const pitcher = inning.pitcher;
  const details = `${pitch.mph} mph ${pitch.typeName}  ·  ${edgeText}  ·  ${row.count} count`;
  g.fillStyle = C.cream;
  fitText(g, details, `700 $px ${BODY}`, 36, W - 140);
  g.fillText(details, W / 2, 1024);
  let y = 1076;
  if (pitch.frame && pitch.frame.kind === 'frame') {
    g.fillStyle = C.yellow; g.font = `700 34px ${BODY}`;
    g.fillText('🧤 The catcher tried to frame it into a strike.', W / 2, y); y += 50;
  } else if (pitch.frame && pitch.frame.kind === 'stick') {
    g.fillStyle = C.yellow; g.font = `700 34px ${BODY}`;
    g.fillText('🧤 The catcher stuck it.', W / 2, y); y += 50;
  } else {
    g.fillStyle = 'rgba(246,239,223,0.6)'; g.font = `600 30px ${BODY}`;
    g.fillText(`${batter.name} (${batter.hand}HB) vs. ${pitcher.name} (${pitcher.hand}HP)`, W / 2, y); y += 50;
  }

  // footer
  g.fillStyle = 'rgba(246,239,223,0.8)'; g.font = `600 36px ${BODY}`;
  g.fillText('Think you\u2019d get it right?', W / 2, H - 150);
  g.fillStyle = C.yellow; g.font = `52px ${DISPLAY}`;
  g.fillText(row.site, W / 2, H - 84);

  return new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
}
