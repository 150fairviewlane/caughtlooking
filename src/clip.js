// Pitch video clip (clip.html): recreates one pitch from a past daily inning in the 3D park and records it
// to an MP4 for posting. Runs on its own page, so the game itself is never touched.
//
// URL: clip.html?day=2026-12-21&pitch=12&calls=1722&wrong=1291
//   day    the inning's date (Eastern)        pitch  1-based pitch number
//   calls  fans who made a call (optional)    wrong  how many of them got it wrong (optional)
//
// The clip is rendered frame by frame on a fixed clock (not in real time), so it comes out smooth even on a
// slow device. Encoding uses WebCodecs (Safari 16.4+, Chrome); older browsers fall back to recording live.
import { generateInning, inningNumber, replayState } from './daily.js?v=20261216b';
import { RELEASE_AT } from './scene/players.js?v=20261216b';

const W = 1080, H = 1350, FPS = 30;
const C = { bg: '#2a1307', yellow: '#fdb913', cream: '#f6efdf', ink: '#10181c', red: '#e5432f', gold: '#ffd25e' };
const DISPLAY = '"Bungee", Impact, "Arial Black", sans-serif';
const BODY = '"Inter Variable", Inter, "Helvetica Neue", Arial, sans-serif';
const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const scale = Math.min(1, Math.max(0.25, Number(q.get('scale')) || 1)); // for quick test renders only

// ---------- what to show ----------
const day = q.get('day') || '';
const pitchNo = Math.round(Number(q.get('pitch')) || 0);
const calls = Math.max(0, Math.round(Number(q.get('calls')) || 0));
const wrong = Math.min(calls, Math.max(0, Math.round(Number(q.get('wrong')) || 0)));
const wrongPct = calls ? Math.round((100 * wrong) / calls) : null;

function prettyDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
const word = (c) => (c === 'S' ? 'STRIKE' : 'BALL');

// ---------- timeline (seconds of video) ----------
// intro: still scene + title | pitch at full speed | "ball or strike?" pause | slow-mo replay | reveal
const T_INTRO = 1.0;
const T_PAUSE = 2.2;
const SLOW = 0.3, LEAD = 0.55;
const T_REVEAL = 3.6;

function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

function pill(g, text, x, y, font, bg, fg, padX = 28, h = 64, rot = 0) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.font = font; const w = g.measureText(text).width + padX * 2;
  g.fillStyle = bg; rr(g, -w / 2, -h / 2, w, h, h * 0.3); g.fill();
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 2);
  g.restore();
}

// Overlay drawn on top of the 3D frame. ph = phase name, k = 0..1 progress through it.
function drawOverlay(g, s, ph, k, info) {
  g.save();
  // top label
  pill(g, `INNING #${info.inningNo}  ·  PITCH ${info.pitchNo}  ·  ${info.count} COUNT`, W / 2, 70, `800 30px ${BODY}`, 'rgba(16,24,28,0.82)', C.cream, 26, 62);

  if (ph === 'intro' || ph === 'pitch') {
    const a = ph === 'intro' ? ease(k * 2) : 1 - ease(k * 3);
    if (a > 0.01) {
      g.globalAlpha = a;
      pill(g, 'YOU MAKE THE CALL', W / 2, 160, `44px ${DISPLAY}`, C.yellow, C.ink, 34, 84, -0.02);
      g.globalAlpha = 1;
    }
  }
  if (ph === 'pause') {
    g.fillStyle = `rgba(10,6,3,${0.45 * ease(k * 4)})`; g.fillRect(0, 0, W, H);
    const a = ease(k * 4);
    g.globalAlpha = a;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillStyle = C.cream; g.font = `112px ${DISPLAY}`;
    g.fillText('BALL', W / 2, H / 2 - 70);
    g.fillStyle = C.gold; g.font = `56px ${DISPLAY}`; g.fillText('OR', W / 2, H / 2);
    g.fillStyle = C.yellow; g.font = `112px ${DISPLAY}`; g.fillText('STRIKE?', W / 2, H / 2 + 120);
    // countdown bar
    const bw = 520, bx = (W - bw) / 2, by = H / 2 + 190;
    g.fillStyle = 'rgba(246,239,223,0.25)'; rr(g, bx, by, bw, 16, 8); g.fill();
    g.fillStyle = C.yellow; rr(g, bx, by, Math.max(16, bw * (1 - k)), 16, 8); g.fill();
    g.fillStyle = 'rgba(246,239,223,0.85)'; g.font = `700 36px ${BODY}`;
    g.fillText('Make your call\u2026', W / 2, by + 74);
    g.globalAlpha = 1;
  }
  if (ph === 'replay') {
    pill(g, 'SLOW-MO', 150, 160, `34px ${DISPLAY}`, 'rgba(16,24,28,0.82)', C.yellow, 24, 64);
  }
  if (ph === 'reveal') {
    // truth stamp
    const a = ease(k * 5), sc = 1.35 - 0.35 * ease(k * 5);
    g.save(); g.globalAlpha = a; g.translate(W / 2, 250); g.scale(sc, sc);
    pill(g, `${word(info.call)}!`, 0, 0, `104px ${DISPLAY}`, info.call === 'S' ? C.yellow : C.cream, C.ink, 46, 150, -0.04);
    g.restore();
    // stats panel
    const b = ease((k - 0.18) * 4);
    if (b > 0) {
      const hasStats = info.wrongPct != null;
      const ph2 = hasStats ? 330 : 250, py = H - 40 - ph2 + (1 - b) * 120;
      const off = hasStats ? 0 : -80; // footer lines move up when there's no stats line
      g.globalAlpha = b;
      g.fillStyle = 'rgba(42,19,7,0.93)'; rr(g, 40, py, W - 80, ph2, 34); g.fill();
      g.lineWidth = 6; g.strokeStyle = C.yellow; rr(g, 40, py, W - 80, ph2, 34); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      if (info.wrongPct != null) {
        g.fillStyle = C.cream; g.font = `86px ${DISPLAY}`;
        const pct = `${info.wrongPct}%`;
        const pw = g.measureText(pct).width;
        g.font = `700 38px ${BODY}`;
        const rest = ` of ${info.calls.toLocaleString('en-US')} fans called it a `;
        const rw = g.measureText(rest).width;
        g.font = `64px ${DISPLAY}`; const ww = g.measureText(word(info.call === 'S' ? 'B' : 'S')).width;
        const total = pw + rw + ww;
        if (total < W - 140) {
          let x = (W - total) / 2; const y = py + 118;
          g.textAlign = 'left';
          g.fillStyle = C.cream; g.font = `86px ${DISPLAY}`; g.fillText(pct, x, y); x += pw;
          g.fillStyle = 'rgba(246,239,223,0.85)'; g.font = `700 38px ${BODY}`; g.fillText(rest, x, y - 6); x += rw;
          g.fillStyle = C.red; g.font = `64px ${DISPLAY}`; g.fillText(word(info.call === 'S' ? 'B' : 'S'), x, y);
        } else {
          g.fillStyle = C.cream; g.font = `86px ${DISPLAY}`; g.fillText(pct, W / 2, py + 100);
          g.fillStyle = 'rgba(246,239,223,0.85)'; g.font = `700 36px ${BODY}`;
          g.fillText(`of ${info.calls.toLocaleString('en-US')} fans called it a ${word(info.call === 'S' ? 'B' : 'S').toLowerCase()}`, W / 2, py + 150);
        }
        g.textAlign = 'center';
        g.fillStyle = 'rgba(246,239,223,0.8)'; g.font = `600 34px ${BODY}`;
        g.fillText(info.detail, W / 2, py + 188);
      } else {
        g.fillStyle = C.cream; g.font = `600 38px ${BODY}`;
        g.fillText(info.detail, W / 2, py + 82);
      }
      g.fillStyle = 'rgba(246,239,223,0.8)'; g.font = `600 32px ${BODY}`;
      g.fillText('Think you\u2019d get it right?', W / 2, py + 250 + off);
      g.fillStyle = C.yellow; g.font = `46px ${DISPLAY}`;
      g.fillText('CaughtLookingGame.com', W / 2, py + 302 + off);
      g.globalAlpha = 1;
    }
  }
  g.restore();
  void s;
}

// ---------- encoders ----------
async function makeWebCodecsEncoder() {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window)) return null;
  const vw = Math.round(W * scale / 2) * 2, vh = Math.round(H * scale / 2) * 2;
  const candidates = ['avc1.640028', 'avc1.4d0028', 'avc1.42002a'];
  let config = null;
  for (const codec of candidates) {
    const c = { codec, width: vw, height: vh, bitrate: 8_000_000 * scale * scale, framerate: FPS, avc: { format: 'avc' } };
    try { const s = await VideoEncoder.isConfigSupported(c); if (s.supported) { config = c; break; } } catch { /* try next */ }
  }
  if (!config) return null;
  const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer/mp4-muxer.mjs');
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: vw, height: vh, frameRate: FPS }, fastStart: 'in-memory' });
  let failed = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = e; } });
  enc.configure(config);
  let n = 0;
  return {
    kind: 'mp4',
    async add(canvas) {
      if (failed) throw failed;
      const frame = new VideoFrame(canvas, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(frame, { keyFrame: n % (FPS * 2) === 0 });
      frame.close(); n++;
      if (enc.encodeQueueSize > 8) await new Promise((r) => { const t = () => (enc.encodeQueueSize > 2 ? setTimeout(t, 5) : r()); t(); });
    },
    async finish() {
      await enc.flush(); enc.close(); muxer.finalize();
      if (failed) throw failed;
      return new Blob([muxer.target.buffer], { type: 'video/mp4' });
    },
  };
}

// Fallback: record the canvas live while frames are drawn at real speed.
function makeLiveRecorder(canvas) {
  if (!('MediaRecorder' in window) || !canvas.captureStream) return null;
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  const type = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 8_000_000 } : undefined);
  const parts = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
  rec.start(250);
  return {
    kind: type.includes('mp4') ? 'mp4' : 'webm',
    live: true,
    async add() { await new Promise((r) => setTimeout(r, 1000 / FPS)); },
    async finish() {
      await new Promise((r) => { rec.onstop = r; rec.stop(); });
      return new Blob(parts, { type: rec.mimeType || 'video/webm' });
    },
  };
}

// ---------- main ----------
function setStatus(t) { $('status').textContent = t; }

async function run() {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || pitchNo < 1) { setStatus('Open this from the Pitch Stats page (it needs a day and a pitch number).'); return; }
  let inning;
  try { inning = generateInning(day); } catch { setStatus('Couldn\u2019t build that day\u2019s inning.'); return; }
  const idx = pitchNo - 1;
  const p = inning.pitches[idx];
  if (!p) { setStatus(`That inning only has ${inning.pitches.length} pitches.`); return; }
  const batter = inning.batters[p.batter];
  const st = replayState(inning, idx);
  const info = {
    inningNo: inningNumber(day), pitchNo, count: `${st.balls}-${st.strikes}`, call: p.call, calls, wrongPct,
    detail: `${p.mph} mph ${p.typeName}  \u00b7  ${p.where}`,
  };
  $('title').textContent = `Inning #${info.inningNo} \u00b7 Pitch ${pitchNo} \u00b7 ${prettyDate(day)}`;
  $('post').value = wrongPct != null
    ? `Ball or strike? \u{1F440}\n\n${wrongPct}% of ${calls.toLocaleString('en-US')} fans called this a ${word(p.call === 'S' ? 'B' : 'S').toLowerCase()}. Would you have rung him up?\n\ncaughtlookinggame.com`
    : `Ball or strike? \u{1F440}\n\nThink you'd get it right? caughtlookinggame.com`;

  setStatus('Building the ballpark\u2026');
  try { await Promise.all([document.fonts.load('100px Bungee'), document.fonts.load('700 40px "Inter Variable"')]); } catch { /* fallback fonts */ }
  const { Stage } = await import('./scene/stage.js?v=20261216b');
  const gl = $('gl');
  const stage = new Stage(gl);
  // fixed 4:5 frame, whatever the window size
  const rw = Math.round(W * scale), rh = Math.round(H * scale);
  stage.resize = function () {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(rw, rh, false);
    this.look.setSize(rw, rh);
    this.camera.aspect = rw / rh;
    const hfov = (74 * Math.PI) / 180;
    const vfov = (2 * Math.atan(Math.tan(hfov / 2) / this.camera.aspect) * 180) / Math.PI;
    this.camera.fov = Math.min(70, Math.max(56, vfov));
    this.camera.updateProjectionMatrix();
    this.lookY = 1.36 - 19.72 * Math.tan((9.4 * Math.PI) / 180);
    this.yawIn = (THREE_LERP(4, 7.5, Math.min(1, Math.max(0, (1.4 - this.camera.aspect) / 0.9))) * Math.PI) / 180;
  };
  stage.resize();
  stage.setFraming(true);
  stage.setMatchup(inning.pitcher, batter);
  const b = batter, pit = inning.pitcher;
  stage.updateBoard({ ...st, batter: `#${b.number} ${b.name}`, pitcher: `#${pit.number} ${pit.name}`, mph: idx ? inning.pitches[idx - 1].mph : null });

  // let the players, textures and sky arrive, and the camera settle on the batter's side
  await Promise.race([stage.athleteLoaded, new Promise((r) => setTimeout(r, 8000))]);
  const warmUntil = performance.now() + 1800;
  while (performance.now() < warmUntil) { stage.update(1 / FPS); await new Promise((r) => requestAnimationFrame(r)); }
  stage.camSide = stage.camSideTarget;

  const out = $('out');
  out.width = Math.round(W * scale / 2) * 2; out.height = Math.round(H * scale / 2) * 2;
  const g = out.getContext('2d');
  const enc = (await makeWebCodecsEncoder()) || makeLiveRecorder(out);
  if (!enc) { setStatus('This browser can\u2019t make videos. Try Safari on iPad (iOS 16.4+) or Chrome on the Mac.'); return; }

  const dt = 1 / FPS;
  const frame = async (ph, k) => {
    stage.update(dt);
    g.drawImage(gl, 0, 0, out.width, out.height);
    g.save(); g.scale(out.width / W, out.height / H);
    drawOverlay(g, stage, ph, k, info);
    g.restore();
    await enc.add(out);
  };

  // plan the frames
  const live = !!enc.live;
  const pitchLen = RELEASE_AT + p.T + 0.9; // windup, flight, catch + framing
  const plan = [['intro', T_INTRO], ['pitch', pitchLen], ['pause', T_PAUSE], ['replay', null], ['reveal', T_REVEAL]];
  const totalEst = T_INTRO + pitchLen + T_PAUSE + (LEAD + p.T + 0.3) / SLOW + 0.4 + T_REVEAL;
  let done = 0;
  const tick = () => { done++; if (done % 6 === 0) setStatus(`${live ? 'Recording' : 'Rendering'} video\u2026 ${Math.min(99, Math.round((100 * done) / (totalEst * FPS)))}%`); };

  for (const [ph, len] of plan) {
    if (ph === 'pitch') stage.throwPitch(p);
    if (ph === 'pause') { /* scene keeps idling with the ball in the mitt */ }
    if (ph === 'replay') {
      stage.endPitch();
      stage.throwPitch(p);
      stage.pitcher.t = RELEASE_AT - LEAD; stage.batter.t = RELEASE_AT - LEAD;
      stage.flight.t = -LEAD; stage.flight.replay = true; stage.onReplayDone = null;
      stage.slow = SLOW;
      stage.showZoneOnly();
      let n = 0;
      while (!stage.flight.caught && n < 30 * FPS) { await frame('replay', 0); tick(); n++; }
      stage.slow = 1;
      stage.showReplay(p, null);
      stage.marker.material.color.set(p.call === 'S' ? C.yellow : '#ffffff');
      for (let i = 0; i < Math.round(0.4 * FPS); i++) { await frame('replay', 1); tick(); }
      continue;
    }
    const nF = Math.round(len * FPS);
    for (let i = 0; i < nF; i++) { await frame(ph, i / nF); tick(); }
  }
  setStatus('Finishing\u2026');
  const blob = await enc.finish();
  const ext = enc.kind === 'mp4' ? 'mp4' : 'webm';
  const file = new File([blob], `caught-looking-${day}-pitch-${pitchNo}.${ext}`, { type: blob.type });
  const url = URL.createObjectURL(blob);
  $('video').src = url; $('video').hidden = false; out.hidden = true;
  $('download').href = url; $('download').download = file.name; $('download').hidden = false;
  $('share').hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
  $('share').onclick = async () => { try { await navigator.share({ files: [file], text: $('post').value }); } catch { /* cancelled */ } };
  setStatus(ext === 'mp4' ? `Done: ${(blob.size / 1e6).toFixed(1)} MB MP4, ready to post.` : 'Done. This browser made a WebM video; for X, an MP4 from Safari or Chrome is safer.');
  window.CLIP_DONE = { size: blob.size, type: blob.type, frames: done };
}

const THREE_LERP = (a, b, t) => a + (b - a) * t;

$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('post').value); $('copy').textContent = 'Copied'; } catch { $('post').select(); }
  setTimeout(() => { $('copy').textContent = 'Copy text'; }, 1500);
});
$('go').addEventListener('click', () => { $('go').hidden = true; run().catch((e) => { console.error(e); setStatus('Something went wrong: ' + (e && e.message)); window.CLIP_DONE = { error: String(e && e.message) }; }); });
if (q.get('auto') === '1') $('go').click();
