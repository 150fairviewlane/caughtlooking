import { generateInning, etDateKey, inningNumber, replayState } from './daily.js?v=20261223d';
import { parkForDay, PARK_LABELS } from './parkday.js?v=20261223d';
import { scorePitch, summarize, CALL_WINDOW, PAR } from './scoring.js?v=20261223d';
import { Sound } from './audio.js?v=20261223d';
import { drawShareCard, drawLinkPreview } from './sharecard.js?v=20261223d';
import { SHARE_LINK_URL, EMAIL_REMINDERS } from './config.js?v=20261223d';
import * as board from './board.js?v=20261223d';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

const sound = new Sound();
sound.setMuted(!!store.get('cl:muted'));
let stage = null;

const today = etDateKey();
const todaysPark = parkForDay(inningNumber(today));
const S = {
  mode: 'daily', inning: null, idx: 0, results: [], phase: 'idle',
  crossAt: 0, timer: null, pitchToken: 0, menuOpen: false, paused: false, menuPending: false, advanceTimer: null, lastBatter: -1,
};

// ---------- boot ----------
const inAppQuery = new URLSearchParams(window.location.search);
const inAppReferrer = document.referrer;
if (
  /Twitter|TwitterAndroid|FBAN|FBAV|Instagram|LinkedInApp/i.test(navigator.userAgent) ||
  ['x', 'fb', 'ig', 'social'].includes((inAppQuery.get('from') || '').toLowerCase()) ||
  /t\.co|x\.com|twitter\.com/i.test(inAppReferrer) ||
  inAppQuery.get('inapp') === '1'
) {
  document.documentElement.classList.add('inapp');
}
if (inAppQuery.get('debug') === 'ua') {
  toast(`UA: ${navigator.userAgent} | Referrer: ${inAppReferrer || '(none)'}`, 30000);
}
// iPad Safari ignores user-scalable=no, so a pinch or double-tap could zoom the whole game and leave it stuck.
// Block those gestures, and if the page ever loads or ends up zoomed, snap it back to normal size.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
function unzoom() {
  const vv = window.visualViewport;
  if (!vv || vv.scale <= 1.01) return;
  const m = document.querySelector('meta[name=viewport]');
  const c = m.getAttribute('content');
  m.setAttribute('content', c.replace(/maximum-scale=[\d.]+/, 'maximum-scale=1.0001'));
  setTimeout(() => m.setAttribute('content', c), 50);
}
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => setTimeout(unzoom, 400));
window.addEventListener('pageshow', unzoom);

// Older iPhones/iPads (before iOS 16.4) can't use the import map that finds the 3D library, so index.html
// loads es-module-shims for them; go through it there (waiting up to 15s for it to arrive).
async function loadModule(path) {
  if (!window.CL_NEEDS_SHIM) return import(path);
  for (let i = 0; i < 150 && !window.importShim; i++) await new Promise((r) => setTimeout(r, 100));
  if (!window.importShim) throw new Error('helper for older iOS did not load');
  return window.importShim(new URL(path, import.meta.url).href);
}

async function boot() {
  const daily = generateInning(today);
  $('intro-date').textContent = new Date(today + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  $('intro-no').textContent = `Inning #${inningNumber(today)}`;
  const p = daily.pitcher;
  $('intro-matchup').innerHTML = `On the mound: <b>#${p.number} ${p.name}</b> (${p.hand}HP) · ${PARK_LABELS[todaysPark]}-style park`;
  syncSoundBtn();
  syncGuide();
  syncFraming();

  const done = store.get('cl:day:' + today);
  if (done && done.finished) $('btn-play').textContent = 'SEE TODAY’S RESULT';
  renderStreakChip(!!(done && done.finished));
  if (board.boardEnabled) show('btn-board-intro');
  setupSignIn();
  handleReminderLink();
  // already played today: go straight to the result and the countdown to the next inning
  if (done && done.finished && done.results) { S.mode = 'daily'; showResults(done.results); }

  loadStage();
}

// Build the 3D park. If it fails (a flaky connection, or a browser that blocks a file), try once more on its
// own; after that, tapping Play tries again.
let stageLoading = false;
async function loadStage(attempt = 1) {
  if (stage || stageLoading) return;
  stageLoading = true;
  stageFailed = false;
  $('loading').classList.remove('hidden');
  $('loading').style.color = '';
  $('loading').textContent = 'Building the ballpark…';
  try {
    const { Stage } = await loadModule('./scene/stage.js?v=20261223d');
    stage = new Stage($('view'), { park: todaysPark });
    stage.on('cross', onCross);
    stage.on('catch', () => sound.pop());
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      stage.update(dt * (stage.timeScale ?? 1));
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    syncGuide();
    syncFraming();
    stageLoading = false;
    $('loading').classList.add('hidden');
    if (wantStart && !$('intro').classList.contains('hidden')) { const m = wantStart; wantStart = null; startGame(m); }
  } catch (e) {
    console.error(e);
    stageLoading = false;
    if (attempt < 2) { setTimeout(() => loadStage(attempt + 1), 1500); return; }
    stageFailed = true;
    wantStart = null;
    // Say what went wrong (and the iOS version) so a screenshot tells us why.
    const m = navigator.userAgent.match(/OS (\d+)_(\d+)/);
    const ios = m ? `iOS ${m[1]}.${m[2]}, ` : '';
    $('loading').textContent = `Couldn’t load the 3D ballpark (${ios}${e.message}). Tap PLAY BALL to try again.`;
  }
}

let guideOn = !!store.get('cl:guide');
function syncGuide() {
  $('btn-guide').setAttribute('aria-pressed', guideOn);
  if (stage) stage.setGuide(guideOn);
}
function toggleGuide() { guideOn = !guideOn; store.set('cl:guide', guideOn); syncGuide(); }

// Pitch framing is always on: the catcher sometimes moves the mitt after the catch to fool you.
const framingOn = true;
function syncFraming() { if (stage) stage.setFraming(true); }
// an inning is under way (pitches left and the game screen is up)
function inningLive() {
  return !!S.inning && !$('hud').classList.contains('hidden') && S.idx < S.inning.pitches.length && S.phase !== 'done';
}

// ---------- daily streak ----------
// The streak counts while the last played day is today or yesterday (Eastern time).
function currentStreak() {
  const st = store.get('cl:streak');
  if (!st || !st.last) return 0;
  const y = etDateKey(new Date(Date.now() - 86400000));
  return st.last === today || st.last === y ? st.count : 0;
}
function renderStreakChip(playedToday) {
  const n = currentStreak();
  const el = $('intro-streak');
  el.classList.toggle('cold', !n);
  el.innerHTML = playedToday
    ? `🔥 <b>${n}-day streak</b> · done for today, see you tomorrow`
    : n ? `🔥 <b>${n}-day streak</b> · play today to keep it alive`
      : '🔥 Play every day to build a streak';
}

function syncSoundBtn() { $('btn-sound').classList.toggle('muted', sound.muted); $('set-sound').setAttribute('aria-pressed', !sound.muted); }
function toggleSound() {
  sound.init(); sound.setMuted(!sound.muted); store.set('cl:muted', sound.muted); syncSoundBtn();
  if (!sound.muted) sound.good(); // a quick chime so you can hear that sound works
}
// Any tap or key anywhere wakes the sound (iPad only allows it to start from a real tap, and some taps
// on the game buttons happen on pointerdown, which iPad doesn't count)
for (const ev of ['touchend', 'click', 'keydown']) {
  document.addEventListener(ev, () => { if (sound.ctx) sound.init(); }, { capture: true, passive: true });
}

// ---------- pause + settings ----------
// Opening the menu mid-inning pauses the game. To keep calls fair, a pitch that's already been
// released finishes first (the menu opens right after you call it); before release the pitch is
// simply held and thrown fresh when you resume.
function openMenu() {
  if (S.menuOpen) return;
  const live = inningLive();
  if (live && (S.phase === 'await' || (S.phase === 'delivery' && stage && stage.flight && stage.flight.t >= 0))) {
    S.menuPending = true;
    toast('Menu opens after this pitch');
    return;
  }
  S.menuOpen = true;
  S.paused = false;
  if (live && (S.phase === 'delivery' || S.phase === 'idle' || S.phase === 'starting')) {
    S.paused = 'pitch';
    S.phase = 'paused';
    S.pitchToken++;
    if (stage) stage.endPitch();
    hide('controls');
  } else if (live && S.phase === 'feedback') {
    S.paused = 'feedback';
    S.phase = 'paused';
  }
  $('settings-title').textContent = S.paused ? 'Paused' : 'Settings';
  $('btn-resume').classList.toggle('hidden', !S.paused);
  $('btn-quit').classList.toggle('hidden', !S.paused);
  $('btn-quit').textContent = S.mode === 'daily' ? 'Leave this inning (your calls so far are saved)' : 'Quit practice inning';
  $('settings-note').classList.toggle('hidden', !S.paused);
  $('settings-note').textContent = S.paused ? `Pitch ${Math.min(S.idx + 1, S.inning.pitches.length)} of ${S.inning.pitches.length} · take your time` : '';
  syncSoundBtn(); syncGuide(); syncFraming();
  show('settings');
}
function closeMenu() {
  hide('settings');
  S.menuOpen = false;
  const how = S.paused; S.paused = false;
  if (how === 'pitch') { S.phase = 'idle'; show('controls'); setTimeout(nextPitch, 500); }
  else if (how === 'feedback') { S.phase = 'feedback'; }
}
function quitInning() {
  hide('settings');
  S.menuOpen = false; S.paused = false; S.menuPending = false;
  S.pitchToken++;
  clearTimeout(S.timer);
  S.phase = 'idle';
  if (stage) { stage.endPitch(); stage.setRunners([null, null, null]); }
  for (const id of ['hud', 'controls', 'feedback', 'banner', 'btn-next', 'btn-replay']) hide(id);
  show('intro');
  syncFraming();
}

// ---------- game flow ----------
function startGame(mode) {
  sound.init();
  sound.unlockVoice();
  S.mode = mode;
  stage.syncClock(); // the park is lit for the time on the player's own clock
  S.phase = 'starting'; S.menuPending = false; S.paused = false; S.pitchToken++;
  const key = mode === 'daily' ? today : 'practice-' + Date.now();
  S.inning = generateInning(key);
  S.idx = 0; S.results = []; S.lastBatter = -1;
  if (mode === 'daily') {
    const saved = store.get('cl:day:' + today);
    if (saved && saved.finished) { showResults(saved.results); return; }
    if (saved && saved.results) {
      S.results = saved.results; S.idx = saved.results.length;
    }
  }
  $('intro').classList.add('hidden');
  $('results').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('controls').classList.remove('hidden');
  renderCount();
  setTimeout(nextPitch, 900);
}

function nextPitch() {
  clearTimeout(S.advanceTimer);
  if (S.menuOpen) { S.paused = 'pitch'; S.phase = 'paused'; return; } // resumes when the menu closes
  hide('feedback'); hide('banner'); hide('btn-next'); hide('btn-replay'); show('matchup'); show('controls');
  S.replaying = false;
  stage.endPitch();
  if (S.idx >= S.inning.pitches.length) return finish();
  const p = S.inning.pitches[S.idx];
  const b = S.inning.batters[p.batter];
  let delay = 700;
  if (p.batter !== S.lastBatter) {
    S.lastBatter = p.batter;
    stage.setMatchup(S.inning.pitcher, b);
    delay = 1300;
  }
  renderCount();
  stage.setRunners(runnersAt(S.idx));
  S.phase = 'delivery';
  const token = ++S.pitchToken;
  setTimeout(() => { if (S.phase === 'delivery' && token === S.pitchToken) stage.throwPitch(p); }, delay);
}

// Who is standing on first, second and third before pitch `idx` (everyone on base got there by a walk).
function runnersAt(idx) {
  const { pitches, batters } = S.inning, on = replayState(S.inning, idx).bases, walked = [];
  let last = -1;
  for (let i = 0; i < idx; i++) { const p = pitches[i], done = i + 1 >= pitches.length || pitches[i + 1].batter !== p.batter; if (done && p.batter !== last) { last = p.batter; if (batters[p.batter].outcome === 'BB') walked.unshift(batters[p.batter]); } }
  return on.map((yes) => (yes ? walked.shift() : null));
}

function onCross() {
  if (S.phase !== 'delivery') return;
  S.phase = 'await';
  S.crossAt = performance.now();
  for (const id of ['btn-ball', 'btn-strike']) { $(id).disabled = false; $(id).classList.add('armed'); }
  S.timer = setTimeout(() => makeCall(null), CALL_WINDOW * 1000);
}

function makeCall(call) {
  if (S.phase !== 'await') return;
  clearTimeout(S.timer);
  S.phase = 'feedback';
  const rt = (performance.now() - S.crossAt) / 1000;
  const p = S.inning.pitches[S.idx];
  const r = scorePitch(p, call, rt);
  S.results.push({ call, rt: call ? rt : null, pts: r.pts, correct: r.correct, kind: r.kind, guide: guideOn, framing: framingOn, framed: framingOn && p.frame ? p.frame.kind : null });
  for (const id of ['btn-ball', 'btn-strike']) { $(id).disabled = true; $(id).classList.remove('armed'); }
  if (S.mode === 'daily') store.set('cl:day:' + today, { results: S.results, finished: false });
  stage.showReplay(p, call ? r.correct : null);
  showFeedback(p, call, rt, r);
  S.idx++;
  const st = renderCount();
  const prev = replayState(S.inning, S.idx - 1);
  const ended = st.outs > prev.outs ? 'k' : (st.batterIndex > prev.batterIndex || st.runs > prev.runs || S.idx >= S.inning.pitches.length) ? 'walk' : null;
  stage.afterCall({ result: ended || (p.call === 'S' ? 'strike' : 'ball'), bases: runnersAt(S.idx), over: S.idx >= S.inning.pitches.length });
  if (ended === 'k' && call === 'S') stage.punchOut(prev.outs); // only a real strike three, along with the umpire's voice
  let wait = 5200;
  if (st.outs > prev.outs) { banner(p.swing ? 'STRUCK HIM OUT' : 'RUNG UP!', 'k'); sound.swell(0.35, 2, call === 'S' ? 0.6 : 0); stage.cheer(); wait = 6000; }
  else if (st.batterIndex > prev.batterIndex || st.runs > prev.runs) { banner(st.runs > prev.runs ? 'RUN SCORES' : 'BALL FOUR', 'walk'); sound.swell(0.18, 1.4); wait = 6000; }
  // wait for the player: swap the call buttons for a big Next button
  void wait;
  $('next-label').textContent = S.idx >= S.inning.pitches.length ? 'SEE RESULTS ▶' : 'NEXT PITCH ▶';
  hide('controls');
  show('btn-next');
  show('btn-replay');
  playCallSound(p, call, r, prev);
  if (S.menuPending) { S.menuPending = false; setTimeout(openMenu, 700); }
}

// A correct strike-three call gets the umpire's voice instead of the chime (a different call for each out).
// Audio is a bonus: any failure here is caught so the game can never freeze on it.
const UMP_CALLS = [['Steeeee-rike!', { rate: 0.8, pitch: 0.65 }], ['Strike three!', { rate: 0.95, pitch: 0.7 }], ['Rye!!', { rate: 0.85, pitch: 0.6 }]];
function playCallSound(p, call, r, prev) {
  try {
    const after = replayState(S.inning, S.idx);
    const strikeThree = after.outs > prev.outs;
    if (strikeThree && call === 'S' && typeof sound.umpCall === 'function') {
      const i = Math.min(prev.outs, 2);
      const [line, opts] = UMP_CALLS[i];
      if (sound.umpCall(i, line, opts)) return;
    }
    if (r.correct) sound.good(); else sound.bad();
  } catch (e) { console.warn('sound skipped', e); }
}

function finish() {
  S.phase = 'done';
  hide('controls'); hide('hud'); hide('btn-next'); hide('btn-replay');
  if (S.mode === 'daily') {
    store.set('cl:day:' + today, { results: S.results, finished: true });
    const st = store.get('cl:streak') || { last: null, count: 0 };
    if (st.last !== today) {
      const y = etDateKey(new Date(Date.now() - 86400000));
      st.count = st.last === y ? st.count + 1 : 1;
      st.last = today;
      store.set('cl:streak', st);
    }
  }
  showResults(S.results);
}

// ---------- UI rendering ----------
function renderCount() {
  const st = replayState(S.inning, S.idx);
  const dots = (sel, n) => document.querySelectorAll(sel + ' i').forEach((el, i) => el.classList.toggle('on', i < n));
  dots('.count-line:nth-child(1)', st.balls);
  dots('.count-line.strikes', st.strikes);
  dots('.count-line.outs', st.outs);
  ['b1', 'b2', 'b3'].forEach((c, i) => document.querySelector('.' + c).classList.toggle('on', st.bases[i]));
  $('runs').textContent = st.runs;
  const b = S.inning.batters[st.batterIndex];
  const pit = S.inning.pitcher;
  $('matchup').innerHTML = `#${b.number} ${b.name} <em>· ${b.hand === 'R' ? 'RHB' : 'LHB'} · ${fmtHeight(b.height)}</em>`;
  const n = S.inning.pitches.length;
  $('pitch-no').innerHTML = `PITCH<b>${Math.min(S.idx + 1, n)}</b>`;
  const p = S.inning.pitches[Math.max(0, S.idx - 1)];
  stage && stage.updateBoard({ ...st, batter: `#${b.number} ${b.name}`, pitcher: `#${pit.number} ${pit.name}`, mph: S.idx ? p.mph : null });
  return st;
}

function fmtHeight(m) { const inches = Math.round(m / 0.0254); return `${Math.floor(inches / 12)}'${inches % 12}"`; }

function showFeedback(p, call, rt, r) {
  const fb = $('feedback');
  fb.className = 'feedback ' + (r.kind === 'none' ? 'none' : r.correct ? 'good' : 'bad');
  $('fb-icon').textContent = r.kind === 'none' ? '…' : r.correct ? '✓' : '✕';
  $('fb-title').textContent = r.kind === 'none' ? 'TOO SLOW' : p.swing ? (r.correct ? 'HE SWUNG!' : 'HE SWUNG') : r.correct ? (Math.abs(p.edgeIn) < 1 ? 'PAINTED IT' : 'GOOD CALL') : 'MISSED IT';
  $('fb-pts').textContent = `+${r.pts.toFixed(1)}`;
  const truth = p.call === 'S' ? 'STRIKE' : 'BALL';
  const why = p.swing ? ' (swing and miss)' : '';
  $('fb-sub').textContent = call ? `You called ${call === 'S' ? 'strike' : 'ball'} · It was ${truth.toLowerCase()}${why}` : `No call · It was ${truth.toLowerCase()}${why}`;
  const e = Math.abs(p.edgeIn);
  $('fb-edge').textContent = `${e.toFixed(1)} in`;
  $('fb-edge2').textContent = `${p.edgeIn >= 0 ? 'in' : 'off'} · ${p.where}`;
  $('fb-time').textContent = call ? `${rt.toFixed(2)} s` : '—';
  const d = rt - PAR;
  $('fb-time2').textContent = call ? `${d <= 0 ? '' : '+'}${d.toFixed(2)} vs par` : 'no call';
  $('fb-time2').className = call ? (d <= 0 ? 'fast' : 'slow') : '';
  $('fb-pitch').textContent = `${p.mph} mph`;
  $('fb-pitch2').textContent = `${p.typeName} · ${S.inning.pitcher.hand}HP`;
  const fr = framingOn && p.frame ? p.frame.kind : null;
  if (fr) {
    const fooled = call && !r.correct;
    const MSG = {
      frame: ['🧤 He tried to frame that ball into a strike.', '🧤 FRAMED! He pulled a ball into the zone.', '🧤 Framing job resisted. He tried to steal that one.'],
      stick: ['🧤 He stuck that strike.', '🧤 He stuck it. That one really was a strike.', '🧤 He stuck it, and you had it.'],
    }[fr];
    $('fb-frame').textContent = !call ? MSG[0] : fooled ? MSG[1] : MSG[2];
  }
  $('fb-frame').classList.toggle('hidden', !fr);
  show('feedback');
  hide('matchup');
}

function banner(text, kind) {
  const b = $('banner');
  b.className = 'banner ' + kind;
  $('banner-text').textContent = text;
  // restart animation
  const t = $('banner-text'); t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(banner.t);
  banner.t = setTimeout(() => hide('banner'), 1700);
}

function showResults(results) {
  const inn = S.inning && S.inning.pitches.length === results.length ? S.inning : generateInning(today);
  S.inning = inn;
  const sum = summarize(inn, results);
  hide('intro'); hide('hud'); hide('controls'); hide('feedback'); hide('btn-next');
  $('results').classList.remove('hidden');
  $('res-label').textContent = S.mode === 'daily' ? `FINAL · INNING #${inningNumber(today)}` : 'PRACTICE INNING';
  countUp($('res-score'), sum.score);
  $('res-rank').textContent = sum.rank;
  $('res-grid').innerHTML = results.map((r, i) => {
    const st = replayState(inn, i + 1), pv = replayState(inn, i);
    return `<i class="${r.kind}${st.outs > pv.outs ? ' k' : ''}" title="Pitch ${i + 1}"></i>`;
  }).join('');
  $('res-correct').textContent = `${sum.correct}/${sum.n}`;
  $('res-time').textContent = sum.avgRt ? sum.avgRt.toFixed(2) + 's' : '—';
  const streak = currentStreak();
  $('res-streak').textContent = S.mode === 'daily' && streak ? `${streak}🔥` : '—';
  $('res-best').innerHTML = sum.best
    ? `Best call: pitch ${sum.best.i + 1}, a ${inn.pitches[sum.best.i].mph} mph ${inn.pitches[sum.best.i].typeName.toLowerCase()} only <b>${sum.best.edge.toFixed(1)} in</b> from the edge.`
    : 'Tough day behind the dish. Tomorrow’s a new inning.';
  const framed = results.filter((r) => r.framed === 'frame' || r.framed === 'stab');
  const fl = $('res-framing');
  if (framed.length) {
    const held = framed.filter((r) => r.correct).length;
    fl.innerHTML = `🧤 Framing: you resisted <b>${held} of ${framed.length}</b> catcher tricks.`;
    show('res-framing');
  } else if (results.some((r) => r.framing)) { fl.textContent = '🧤 The catcher played it straight today. No framing tricks.'; show('res-framing'); }
  else hide('res-framing');
  $('res-list').innerHTML = results.map((r, i) => {
    const p = inn.pitches[i];
    const truth = p.call === 'S' ? 'Strike' : 'Ball';
    const yours = r.call ? (r.call === 'S' ? 'strike' : 'ball') : 'no call';
    const where = (p.swing ? 'swinging' : `${Math.abs(p.edgeIn).toFixed(1)}in ${p.edgeIn >= 0 ? 'in' : 'off'}`) + (r.framed === 'frame' || r.framed === 'stab' ? ' 🧤' : '');
    return `<li><span class="${r.correct ? 'ok' : 'no'}">${r.correct ? '✓' : '✕'}</span> ${truth}, ${p.mph} ${p.typeName}, ${where}. You: ${yours}${r.call ? ` (${r.rt.toFixed(2)}s)` : ''}</li>`;
  }).join('');
  $('btn-share').onclick = () => share(sum, results);
  renderNextBlock();
  tickCountdown();
  showStanding(sum, results);
}

// ---------- leaderboard ----------
let standingNow = null; // today's {rank, total, better_than} once known

function pctLine(st) {
  if (!st) return null;
  if (st.better_than == null) return 'First ump in today!';
  if (st.rank === 1) return 'Top ump today!';
  return `Better than ${st.better_than}% of umps today`;
}

function renderStanding(st) {
  if (!st || !st.played) { hide('res-standing'); return; }
  standingNow = st;
  $('res-pct').textContent = pctLine(st);
  $('res-place').textContent = `#${st.rank} of ${st.total} ump${st.total === 1 ? '' : 's'}`;
  show('res-standing');
}

async function showStanding(sum, results) {
  lastResults = results;
  hide('res-standing'); hide('claim');
  standingNow = null;
  if (S.mode !== 'daily' || !board.boardEnabled) { hide('btn-board'); return; }
  show('btn-board');
  renderStanding(board.cachedStanding(today));
  if (!standingNow) {
    $('res-pct').textContent = 'Checking today’s board…'; $('res-place').textContent = '';
    show('res-standing');
  }
  // submit (the server keeps only the first result per device per day; later calls just report the standing)
  const st = await board.submitDay(today, sum, results);
  if (S.mode !== 'daily' || $('results').classList.contains('hidden')) return;
  if (!st || !st.ok) { if (!standingNow) hide('res-standing'); return; }
  renderStanding(st);
  if (!board.myName() && store.get('cl:claim-later') !== today) {
    const how = board.signInProviders.includes('x') ? ' Sign in with X to show your real @handle.' : '';
    openClaim('claim-slot', `You’d rank <b>#${st.rank}</b> today. Put your name on the leaderboard.${how}`);
  }
}

// ---------- sign-in ----------
const PROVIDERS = {
  x: { label: 'Sign in with X', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>' },
  google: { label: 'Sign in with Google', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9z"/></svg>' },
  discord: { label: 'Sign in with Discord', icon: '' },
};
let lastResults = null;

function setupSignIn() {
  const list = board.signInProviders.filter((p) => PROVIDERS[p]);
  if (!list.length) return;
  $('signin-row').innerHTML = list.map((p) => `<button type="button" class="signin-btn ${p}" data-provider="${p}">${PROVIDERS[p].icon}<span>${PROVIDERS[p].label}</span></button>`).join('');
  $('signin-row').querySelectorAll('button').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const ok = await board.signIn(b.dataset.provider, 'board');
    if (!ok) { b.disabled = false; $('claim-err').textContent = 'Sign-in isn’t available right now. You can still type a name.'; }
  }));
  board.initAuth(onSignedIn);
}

function onSignedIn(r) {
  if (!r || !r.ok) { toast('Sign-in didn’t finish. Try again or type a name.'); return; }
  hide('claim');
  toast(`Signed in · on the board as ${r.name}`);
  if (lastResults && !$('results').classList.contains('hidden')) showStanding(summarize(S.inning, lastResults), lastResults);
  if (board.takeAfterLogin() === 'board' || !$('board').classList.contains('hidden')) openBoard();
}

function openClaim(slotId, headHtml) {
  const f = $('claim');
  const canSignIn = board.signInProviders.length && !board.signedIn();
  $('signin-row').classList.toggle('hidden', !canSignIn);
  $('signin-or').classList.toggle('hidden', !canSignIn);
  $(slotId).appendChild(f);
  $('claim-head').innerHTML = headHtml;
  const mine = board.myName();
  $('claim-name').value = mine ? mine.name : '';
  $('claim-x').value = mine && mine.x ? mine.x : '';
  $('claim-err').textContent = '';
  $('claim-save').disabled = false;
  $('claim-save').textContent = mine ? 'SAVE NAME' : 'CLAIM MY SPOT';
  f.dataset.slot = slotId;
  show('claim');
}

async function saveClaim(e) {
  e.preventDefault();
  const name = $('claim-name').value.trim();
  const x = $('claim-x').value.trim().replace(/^@/, '');
  if (name.length < 2) { $('claim-err').textContent = 'Pick a name with at least 2 characters.'; return; }
  $('claim-save').disabled = true; $('claim-err').textContent = '';
  const out = await board.claimName(name, x);
  $('claim-save').disabled = false;
  if (!out) { $('claim-err').textContent = 'Couldn’t reach the leaderboard. Try again in a moment.'; return; }
  if (!out.ok) { $('claim-err').textContent = board.NAME_ERRORS[out.error] || 'Something went wrong. Try another name.'; return; }
  hide('claim');
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  toast(`You’re on the board as ${out.name}`);
  if ($('claim').dataset.slot === 'board-claim-slot' || !$('board').classList.contains('hidden')) loadBoard(boardPeriod);
}

let boardPeriod = 'day';
async function openBoard() {
  show('board');
  hide('claim');
  loadBoard(boardPeriod);
}

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function loadBoard(period) {
  boardPeriod = period;
  document.querySelectorAll('#board .tab').forEach((t) => t.setAttribute('aria-pressed', t.dataset.period === period));
  $('board-sub').textContent = 'Loading…';
  $('board-list').innerHTML = '';
  $('board-me').textContent = '';
  hide('board-edit');
  const data = await board.leaderboard(today, period);
  if (boardPeriod !== period) return;
  if (!data || !data.ok) { $('board-sub').textContent = 'Couldn’t load the leaderboard. Try again soon.'; return; }
  const fmtDay = (d) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  $('board-sub').textContent = period === 'week'
    ? `${fmtDay(data.from)} – ${fmtDay(data.to)} · total points · ${data.total} ump${data.total === 1 ? '' : 's'}`
    : `Inning #${inningNumber(today)} · ${data.total} ump${data.total === 1 ? '' : 's'} so far`;
  const rows = data.rows || [];
  $('board-list').innerHTML = rows.length ? rows.map((r) => {
    const handle = r.x ? `<a href="https://x.com/${encodeURIComponent(r.x)}" target="_blank" rel="noopener nofollow">@${esc(r.x)}</a>` : '';
    const tick = r.v ? '<span class="v" title="Signed in">✓</span>' : '';
    const detail = period === 'week' ? `<small>${r.days} day${r.days === 1 ? '' : 's'} · avg ${r.avg_score}</small>` : `<small>${r.correct}/${r.n}${r.rt != null ? ` · ${Number(r.rt).toFixed(2)}s` : ''}</small>`;
    return `<li class="${r.me ? 'me' : ''}"><span class="rk">${r.rank}</span><span class="who"><b>${esc(r.name)}${tick}</b>${handle}${handle ? ' ' : ''}${detail}</span><span class="pts">${r.score}</span></li>`;
  }).join('') : `<li class="empty">${data.total ? 'No names on the board yet. Be the first to claim a spot!' : period === 'week' ? 'Nobody has played this week yet.' : 'Nobody has played today yet.'}</li>`;
  const named = board.myName();
  if (data.me) {
    const inList = rows.some((r) => r.me);
    if (!inList) $('board-me').textContent = `You: #${data.me.rank} of ${data.total} · ${data.me.score} ${period === 'week' ? 'pts' : ''}`.trim();
    if (!named) openClaim('board-claim-slot', `You’re <b>#${data.me.rank}</b>. Add your name to show up here.`);
  } else if (period === 'day') {
    $('board-me').textContent = 'Play today’s inning to get on the board.';
  }
  if (named) show('board-edit');
  const via = board.signedInWith();
  if (via) {
    $('board-acct').innerHTML = `Signed in with ${via === 'x' || via === 'twitter' ? 'X' : via[0].toUpperCase() + via.slice(1)} · <button type="button" id="btn-signout">Sign out</button>`;
    show('board-acct');
    $('btn-signout').onclick = async () => { await board.signOut(); toast('Signed out'); loadBoard(boardPeriod); };
  } else if (named && data.me && board.signInProviders.length) {
    // already on the board with a typed name: offer sign-in to verify it
    const p = board.signInProviders[0];
    $('board-acct').innerHTML = `<button type="button" class="signin-btn ${p}" id="btn-board-signin">${PROVIDERS[p].icon}<span>${PROVIDERS[p].label}</span></button><span class="acct-why">${p === 'x' ? 'Shows your real @handle with a ✓ and keeps your scores on any device.' : 'Keeps your name and scores on any device.'}</span>`;
    show('board-acct');
    $('btn-board-signin').onclick = async (e) => {
      e.currentTarget.disabled = true;
      if (!(await board.signIn(p, 'board'))) { e.currentTarget.disabled = false; toast('Sign-in isn’t available right now.'); }
    };
  } else hide('board-acct');
}

function countUp(el, to) {
  const t0 = performance.now();
  const f = (now) => { const k = Math.min(1, (now - t0) / 900); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}

function renderNextBlock() {
  const n = currentStreak();
  const playedToday = !!(store.get('cl:day:' + today) || {}).finished;
  let msg;
  if (S.mode === 'daily' || playedToday) {
    msg = n >= 2 ? `Come back tomorrow to keep your <b>🔥 ${n}-day streak</b> going.`
      : n === 1 ? 'Day 1 of your streak <b>🔥</b> Come back tomorrow to make it 2.'
        : 'Come back tomorrow for a brand-new inning.';
  } else {
    msg = `Today’s real inning (<b>#${inningNumber(today)}</b>) is still waiting for you.`;
  }
  $('res-nudge').innerHTML = msg;
  const r = board.remindState();
  const on = EMAIL_REMINDERS && r && r.status === 'on';
  $('btn-remind').textContent = on ? '✓ Daily email is on · add to calendar' : '🔔 Remind me every day';
  $('btn-remind').classList.toggle('on', !!on);
}

function tickCountdown() {
  if (etDateKey() !== today) { showNewInningLive(); return; }
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  const g = (t) => +parts.find((p) => p.type === t).value;
  const left = 86400 - (g('hour') * 3600 + g('minute') * 60 + g('second'));
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
  $('res-countdown').textContent = `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  clearTimeout(tickCountdown.t);
  if (!$('results').classList.contains('hidden')) tickCountdown.t = setTimeout(tickCountdown, 1000);
}

// Midnight ET passed while the results were open: offer the new inning (a reload picks it up).
function showNewInningLive() {
  hide('next-wait'); show('next-live');
  $('btn-new-inning').textContent = `PLAY INNING #${inningNumber(etDateKey())} ▶`;
  $('res-nudge').textContent = 'A new inning just dropped.';
}

// ---------- daily reminders (email + calendar) ----------
let calTime = '8am';
const CAL_HOURS = { '8am': 8, noon: 12, '7pm': 19 };
function openRemind() {
  const r = board.remindState();
  const emailOk = EMAIL_REMINDERS && board.boardEnabled;
  $('remind-err').textContent = '';
  if (emailOk && r && (r.status === 'on' || r.status === 'pending')) {
    hide('remind-form');
    remindDone(r.status, r.email);
  } else {
    hide('remind-done');
    $('remind-form').classList.toggle('hidden', !emailOk);
    if (r && r.email) $('remind-email').value = r.email;
  }
  syncCal();
  show('remind');
}
function remindDone(status, email) {
  const who = email ? ` to <b>${esc(email)}</b>` : '';
  $('remind-done').innerHTML = status === 'on'
    ? `<b>✓ Daily email is on.</b> Look for it each morning${who}. Every email has a one-tap unsubscribe link.`
    : `<b>📬 Almost done!</b> We sent a confirm link${who}. Tap it and your daily reminder starts tomorrow. (Check spam if you don’t see it.) <button type="button" class="linkish" id="remind-change">Use a different email</button>`;
  show('remind-done');
  const c = $('remind-change');
  if (c) c.onclick = () => { hide('remind-done'); show('remind-form'); $('remind-email').focus(); };
}
async function saveRemind(e) {
  e.preventDefault();
  const email = $('remind-email').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { $('remind-err').textContent = board.REMIND_ERRORS.bad_email; return; }
  $('remind-save').disabled = true; $('remind-err').textContent = '';
  const out = await board.remindSubscribe(email);
  $('remind-save').disabled = false;
  if (!out) { $('remind-err').textContent = 'Couldn’t reach the server. Try again in a moment.'; return; }
  if (!out.ok) { $('remind-err').textContent = board.REMIND_ERRORS[out.error] || 'Something went wrong. Try again later.'; return; }
  document.activeElement && document.activeElement.blur && document.activeElement.blur();
  hide('remind-form');
  remindDone(out.status, email);
  renderNextBlock();
}
function syncCal() {
  document.querySelectorAll('#remind .chip').forEach((c) => c.setAttribute('aria-pressed', c.dataset.t === calTime));
  $('cal-apple').href = `assets/calendar/caught-looking-${calTime}.ics`;
  // Google Calendar: a daily repeating 10-minute event starting tomorrow, in the viewer's own time zone
  const d = new Date(Date.now() + 86400000);
  const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const hh = String(CAL_HOURS[calTime]).padStart(2, '0');
  const q = new URLSearchParams({
    action: 'TEMPLATE', text: '⚾ Caught Looking: today’s inning is up',
    dates: `${day}T${hh}0000/${day}T${hh}1000`, recur: 'RRULE:FREQ=DAILY',
    details: 'A new half-inning every day. Call balls and strikes at https://caughtlookinggame.com',
    location: 'https://caughtlookinggame.com',
  });
  $('cal-google').href = 'https://calendar.google.com/calendar/render?' + q.toString();
}

// Links in reminder emails: ?remind=<token> confirms, ?unsub=<token> unsubscribes.
async function handleReminderLink() {
  const q = new URLSearchParams(location.search);
  const conf = q.get('remind'), unsub = q.get('unsub');
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!conf && !unsub) return;
  history.replaceState(null, '', location.pathname);
  if (conf && uuid.test(conf)) {
    const out = await board.remindConfirm(conf);
    toast(out && out.ok ? '✓ Daily reminder is on. See you every morning!' : 'That confirm link didn’t work. Try signing up again.', 4000);
  } else if (unsub && uuid.test(unsub)) {
    const out = await board.remindUnsubscribe(unsub);
    toast(out && out.ok ? 'You’re unsubscribed. No more reminder emails.' : 'Couldn’t unsubscribe right now. Try the link again later.', 4500);
  }
  if (!$('results').classList.contains('hidden')) renderNextBlock();
}

const SITE = 'CaughtLookingGame.com';
let shareState = null;

// Share button: build the result card image, then show it with share / save / copy options
async function share(sum, results) {
  const sheet = $('share-sheet');
  show('share-sheet');
  $('share-img').removeAttribute('src');
  $('share-status').textContent = 'Making your card…';
  const inn = S.inning;
  const kinds = results.map((r) => r.kind);
  const ks = results.map((r, i) => replayState(inn, i + 1).outs > replayState(inn, i).outs);
  const blob = await drawShareCard({
    score: sum.score, rank: sum.rank, correct: sum.correct, n: sum.n, avgRt: sum.avgRt, kinds, ks,
    label: S.mode === 'daily' ? `Inning #${inningNumber(today)}` : 'Practice inning',
    dateText: new Date(today + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    guide: results.some((r) => r.guide), site: SITE,
    framing: results.some((r) => r.framing) ? { held: results.filter((r) => (r.framed === 'frame' || r.framed === 'stab') && r.correct).length, total: results.filter((r) => r.framed === 'frame' || r.framed === 'stab').length } : null,
    pct: S.mode === 'daily' && standingNow && standingNow.rank > 1 ? standingNow.better_than : null,
  });
  if (shareState && shareState.url) URL.revokeObjectURL(shareState.url);
  const file = new File([blob], 'caught-looking-result.jpg', { type: 'image/jpeg' });
  const st = shareState = { blob, file, url: URL.createObjectURL(blob), link: null };
  $('share-img').src = st.url;
  $('share-save').href = st.url;
  $('share-status').textContent = '';
  const canFiles = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  $('share-native').classList.toggle('hidden', !canFiles && !navigator.share);
  if (SHARE_LINK_URL) {
    const btn = $('share-native');
    btn.disabled = true; btn.textContent = 'MAKING LINK…';
    const title = `${sum.score}/100 · ${sum.rank} · ` + (S.mode === 'daily' ? `Caught Looking #${inningNumber(today)}` : 'Caught Looking practice');
    // one link per finished inning, even if the share sheet is opened again
    const key = `${title}|${kinds.join('')}`;
    if (share.cache && share.cache.key === key) st.link = share.cache.link;
    else { st.link = await makeShareLink(blob, title); if (st.link) share.cache = { key, link: st.link }; }
    if (shareState === st) { btn.disabled = false; btn.textContent = 'SHARE CARD'; }
  }
  void sheet;
}

// Upload a wide preview of the card; the link's preview picture is then the player's card, and tapping it opens the game.
// Gives up after 8 seconds (then SHARE just sends the picture).
async function makeShareLink(cardBlob, title) {
  try {
    const preview = await drawLinkPreview(cardBlob);
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`${SHARE_LINK_URL.replace(/\/$/, '')}/card?t=${encodeURIComponent(title)}`, {
      method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: preview, signal: ctl.signal,
    });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j.url === 'string' && j.url.startsWith('https://') ? j.url : null;
  } catch { return null; }
}

// With a share link: send only the link (its preview is the card, and it opens the game).
// Without one: send only the card picture, with no text, so apps don't add a second picture.
async function shareNative() {
  if (!shareState) return;
  const { file, link } = shareState;
  try {
    if (link && navigator.share) await navigator.share({ url: link });
    else if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else if (navigator.share) await navigator.share({ url: `https://${SITE}` });
    else throw new Error('no share');
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    $('share-status').textContent = 'Sharing isn’t available here. Press and hold the card to save it, or copy the link.';
  }
}

async function copyShareLink() {
  const link = (shareState && shareState.link) || `https://${SITE}`;
  try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { toast('Copy failed'); }
}

function toast(msg, ms = 1800) { const t = $('toast'); t.textContent = msg; show('toast'); clearTimeout(toast.t); toast.t = setTimeout(() => hide('toast'), ms); }
function show(id) { $(id).classList.remove('hidden'); }
function hide(id) { $(id).classList.add('hidden'); }

// ---------- input ----------
// pointerdown keeps reaction times honest; on touch screens the following touchend also unlocks audio/speech
const press = (id, fn) => {
  $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
  $(id).addEventListener('touchend', () => { sound.init(); sound.unlockVoice(); }, { passive: true });
};
press('btn-ball', () => makeCall('B'));
press('btn-strike', () => makeCall('S'));
$('btn-next').addEventListener('click', () => { if (S.phase === 'feedback') nextPitch(); });
$('btn-replay').addEventListener('click', async () => {
  if (S.phase !== 'feedback' || S.replaying) return;
  S.replaying = true;
  const b = $('btn-replay'); b.disabled = true; b.classList.add('playing');
  const p = S.inning.pitches[S.idx - 1], r = S.results[S.idx - 1];
  await stage.slowReplay(p, r.call ? r.correct : null, 0.3);
  b.disabled = false; b.classList.remove('playing');
  S.replaying = false;
});
// If the 3D park isn't ready yet, say so (a silent button looks broken) and start as soon as it is.
let stageFailed = false;
let wantStart = null;
function tryStart(mode) {
  if (stage) { startGame(mode); return; }
  wantStart = mode;
  if (stageFailed) loadStage();
  toast('Building the ballpark… one sec');
  $('loading').textContent = 'Building the ballpark… your inning starts as soon as it’s ready.';
}
$('btn-play').addEventListener('click', () => tryStart('daily'));
$('btn-practice').addEventListener('click', () => tryStart('practice'));
$('btn-again').addEventListener('click', () => {
  if (stage) { startGame('practice'); return; }
  toast('Building the ballpark…');
  const wait = setInterval(() => { if (stage) { clearInterval(wait); startGame('practice'); } }, 200);
});
$('btn-new-inning').addEventListener('click', () => location.reload());
$('btn-remind').addEventListener('click', openRemind);
$('remind-close').addEventListener('click', () => hide('remind'));
$('remind-form').addEventListener('submit', saveRemind);
document.querySelectorAll('#remind .chip').forEach((c) => c.addEventListener('click', () => { calTime = c.dataset.t; syncCal(); }));
$('btn-menu').addEventListener('click', openMenu);
$('btn-settings-intro').addEventListener('click', openMenu);
$('btn-gear').addEventListener('click', openMenu);
$('btn-settings-results').addEventListener('click', openMenu);
$('btn-resume').addEventListener('click', closeMenu);
$('btn-settings-close').addEventListener('click', closeMenu);
$('btn-quit').addEventListener('click', quitInning);
// Logo = home. A practice inning just ends. The daily inning opens the pause menu instead, which
// waits for a pitch in flight and offers "Leave this inning", so nobody can peek at a pitch and bail.
$('btn-home').addEventListener('click', () => {
  if (S.mode === 'daily' && inningLive()) { openMenu(); return; }
  quitInning();
});
$('set-sound').addEventListener('click', toggleSound);
// switching apps mid-inning pauses before the next pitch is released
document.addEventListener('visibilitychange', () => { if (document.hidden && inningLive() && !S.menuOpen) openMenu(); });
$('share-native').addEventListener('click', shareNative);
$('share-copy').addEventListener('click', copyShareLink);
$('share-close').addEventListener('click', () => hide('share-sheet'));
$('btn-guide').addEventListener('click', toggleGuide);
$('btn-board').addEventListener('click', openBoard);
$('btn-board-intro').addEventListener('click', openBoard);
$('board-close').addEventListener('click', () => { hide('board'); if ($('claim').dataset.slot === 'board-claim-slot') hide('claim'); });
document.querySelectorAll('#board .tab').forEach((t) => t.addEventListener('click', () => loadBoard(t.dataset.period)));
$('board-edit').addEventListener('click', () => { hide('board-edit'); openClaim('board-claim-slot', 'Change how your name shows on the board.'); });
$('claim').addEventListener('submit', saveClaim);
$('claim-later').addEventListener('click', () => { store.set('cl:claim-later', today); hide('claim'); });
$('btn-sound').addEventListener('click', toggleSound);
window.addEventListener('keydown', (e) => {
  if (e.repeat || (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) return;
  const k = e.key.toLowerCase();
  if (k === 'escape' || k === 'p') { if (S.menuOpen) closeMenu(); else if (inningLive() || k === 'escape') openMenu(); return; }
  if (S.menuOpen) return;
  if (k === 'arrowleft' || k === 'b') makeCall('B');
  else if (k === 'arrowright' || k === 's') makeCall('S');
  else if ((k === 'enter' || k === ' ') && S.phase === 'feedback') nextPitch();
  else if (k === 'r' && S.phase === 'feedback') $('btn-replay').click();
});

// expose for automated checks
window.__rhu = { S, makeCall, startGame, finish, get stage() { return stage; } };

boot();
window.CL_READY = true; // the start buttons are wired up (index.html's safety net stands down)
