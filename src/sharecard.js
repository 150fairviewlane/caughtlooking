// Draws the shareable result card (1080x1350, the 4:5 shape most feeds and texts show in full).
const W = 1080, H = 1350;
const C = { bg: '#2a1307', bg2: '#3b1d0b', yellow: '#fdb913', cream: '#f6efdf', ink: '#10181c', green: '#2fbf71', gold: '#ffd25e', red: '#e5432f', gray: '#5b524b' };

function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
}

function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

export async function drawShareCard({ score, rank, correct, n, avgRt, kinds, ks, label, dateText, guide, site, pct, framing }) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const display = '"Bungee", Impact, "Arial Black", sans-serif';
  const body = '"Inter Variable", Inter, "Helvetica Neue", Arial, sans-serif';
  try { await Promise.all([document.fonts.load(`120px Bungee`), document.fonts.load(`700 40px "Inter Variable"`)]); } catch { /* fallback fonts */ }

  // background: deep brown with a soft spotlight and stadium-light rays
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 360, 40, W / 2, 360, 760);
  glow.addColorStop(0, 'rgba(253,185,19,0.28)'); glow.addColorStop(1, 'rgba(253,185,19,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.06; g.fillStyle = C.yellow;
  for (let i = -6; i <= 6; i++) { g.beginPath(); g.moveTo(W / 2, 360); g.lineTo(W / 2 + i * 220 - 60, H); g.lineTo(W / 2 + i * 220 + 60, H); g.closePath(); g.fill(); }
  g.restore();
  // frame
  g.lineWidth = 14; g.strokeStyle = C.yellow; rr(g, 26, 26, W - 52, H - 52, 44); g.stroke();

  // logo
  try {
    const logo = await loadImage('assets/logo.png');
    const lw = 400, lh = lw * (logo.height / logo.width);
    g.drawImage(logo, (W - lw) / 2, 64, lw, lh);
  } catch { g.fillStyle = C.yellow; g.font = `96px ${display}`; g.textAlign = 'center'; g.fillText('CAUGHT LOOKING', W / 2, 260); }

  // inning label
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = C.gold; g.font = `800 34px ${body}`;
  g.fillText(`${label}  ·  ${dateText}`.toUpperCase(), W / 2, 540);

  // score
  g.fillStyle = C.cream; g.font = `230px ${display}`;
  const sw = g.measureText(String(score)).width;
  g.font = `64px ${display}`; const ow = g.measureText('/100').width;
  const x0 = (W - sw - ow - 12) / 2;
  g.textAlign = 'left'; g.font = `230px ${display}`; g.fillText(String(score), x0, 770);
  g.fillStyle = 'rgba(246,239,223,0.6)'; g.font = `64px ${display}`; g.fillText('/100', x0 + sw + 12, 770);

  // rank pill
  g.textAlign = 'center'; g.font = `52px ${display}`;
  const rw = g.measureText(rank.toUpperCase()).width + 72;
  g.save(); g.translate(W / 2, 840); g.rotate(-0.035);
  g.fillStyle = C.yellow; rr(g, -rw / 2, -46, rw, 92, 20); g.fill();
  g.fillStyle = C.ink; g.fillText(rank.toUpperCase(), 0, 20);
  g.restore();

  // pitch grid
  const size = 50, gap = 12, perRow = Math.min(kinds.length, 12);
  const rows = Math.ceil(kinds.length / perRow);
  const gy = 930, gw = perRow * size + (perRow - 1) * gap;
  kinds.forEach((k, i) => {
    const r = Math.floor(i / perRow), col = i % perRow;
    const inRow = r === rows - 1 ? kinds.length - r * perRow : perRow;
    const rowW = inRow * size + (inRow - 1) * gap;
    const x = (W - rowW) / 2 + col * (size + gap), y = gy + r * (size + gap);
    g.fillStyle = k === 'fast' ? C.green : k === 'slow' ? C.gold : k === 'miss' ? C.red : C.gray;
    rr(g, x, y, size, size, 10); g.fill();
    if (ks[i]) { g.lineWidth = 5; g.strokeStyle = C.cream; rr(g, x - 4, y - 4, size + 8, size + 8, 13); g.stroke(); }
  });
  void gw;
  const gridBottom = gy + rows * (size + gap);

  // stats line
  g.fillStyle = C.cream; g.font = `700 40px ${body}`;
  const stats = `${correct}/${n} calls right` + (avgRt ? `  ·  ${avgRt.toFixed(2)}s avg` : '') + (guide ? '  ·  zone guide on' : '');
  g.fillText(stats, W / 2, gridBottom + 64);
  if (framing) {
    g.fillStyle = C.yellow; g.font = `700 32px ${body}`;
    g.fillText(framing.total ? `🧤 Beat ${framing.held} of ${framing.total} framing jobs` : '🧤 Pitch framing on', W / 2, Math.min(gridBottom + 110, H - 198));
  }

  // footer
  g.fillStyle = 'rgba(246,239,223,0.75)'; g.font = `600 34px ${body}`;
  g.fillText(pct != null ? `Better than ${pct}% of umps today. Can you beat me?` : 'Can you call it better?', W / 2, H - 150);
  g.fillStyle = C.yellow; g.font = `52px ${display}`;
  g.fillText(site, W / 2, H - 84);

  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.92));
}

// Wide 1200x630 picture used as the link preview (iMessage, X, etc. show links in this shape).
// The full card sits on the left, with a "tap to play" nudge on the right.
export async function drawLinkPreview(cardBlob) {
  const PW = 1200, PH = 630;
  const c = document.createElement('canvas'); c.width = PW; c.height = PH;
  const g = c.getContext('2d');
  const display = '"Bungee", Impact, "Arial Black", sans-serif';
  const body = '"Inter Variable", Inter, "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = C.bg; g.fillRect(0, 0, PW, PH);
  const glow = g.createRadialGradient(860, 300, 30, 860, 300, 520);
  glow.addColorStop(0, 'rgba(253,185,19,0.22)'); glow.addColorStop(1, 'rgba(253,185,19,0)');
  g.fillStyle = glow; g.fillRect(0, 0, PW, PH);
  const url = URL.createObjectURL(cardBlob);
  try {
    const card = await loadImage(url);
    const ch = PH - 40, cw = ch * (card.width / card.height);
    g.drawImage(card, 40, 20, cw, ch);
  } finally { URL.revokeObjectURL(url); }
  const cx = 860;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = C.cream; g.font = `56px ${display}`;
  g.fillText('YOU MAKE', cx, 210); g.fillText('THE CALL', cx, 278);
  g.fillStyle = 'rgba(246,239,223,0.8)'; g.font = `600 30px ${body}`;
  g.fillText("Today's inning is waiting.", cx, 340);
  g.fillStyle = C.yellow; rr(g, cx - 210, 390, 420, 92, 22); g.fill();
  g.fillStyle = C.ink; g.font = `40px ${display}`; g.fillText('TAP TO PLAY', cx, 452);
  g.fillStyle = C.yellow; g.font = `30px ${display}`; g.fillText('CaughtLookingGame.com', cx, 560);
  return new Promise((res) => c.toBlob((b) => res(b), 'image/jpeg', 0.85));
}
