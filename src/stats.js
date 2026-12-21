// Pitch Stats page (stats.html): which pitches fans call right or wrong most often.
// Totals come from Supabase (pitch_stats, password-protected); pitch details are rebuilt here from the
// day's date with the same generator the game uses, so nothing about players ever leaves the database.
import { generateInning, etDateKey, inningNumber, replayState } from './daily.js';
import { BOARD_URL, BOARD_KEY } from './config.js';
import { zoneSvg, drawStatGraphic, callWord, otherCall, edgeWords } from './statscard.js';

const SITE = 'CaughtLookingGame.com';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const KEY_LS = 'cl:stats-key';
const SHOW_LS = 'cl:stats-show-fans';
const showFans = () => $('showfans').checked;

const ERRORS = {
  bad: 'Wrong password.',
  locked: 'Too many wrong tries. Wait an hour and try again.',
  no_password: 'No stats password is set yet. See supabase/STATS.md, step 2.',
  bad_range: 'That date range doesn\u2019t work.',
  network: 'Couldn\u2019t reach the database. If you just ran the SQL, wait a minute and try again.',
};

function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
function prettyDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

async function fetchStats(secret, from, to, includeGuide) {
  try {
    const res = await fetch(`${BOARD_URL.replace(/\/$/, '')}/rest/v1/rpc/pitch_stats`, {
      method: 'POST',
      headers: { apikey: BOARD_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_secret: secret, p_from: from, p_to: to, p_include_guide: includeGuide }),
    });
    if (!res.ok) return { ok: false, error: 'network' };
    return await res.json();
  } catch { return { ok: false, error: 'network' }; }
}

// Join the database totals with the day's pitches.
function buildRows(data) {
  const rows = [];
  for (const day of data.days || []) {
    let inning;
    try { inning = generateInning(day.day); } catch { continue; }
    for (const s of day.pitches || []) {
      const pitch = inning.pitches[s.i];
      if (!pitch) continue;
      const batter = inning.batters[pitch.batter];
      const st = replayState(inning, s.i);
      const calls = s.right + s.wrong;
      rows.push({
        day: day.day, players: day.players, inning, inningNo: inningNumber(day.day), dateText: prettyDate(day.day),
        i: s.i, pitch, batter, count: `${st.balls}-${st.strikes}`, outs: st.outs,
        total: s.total, right: s.right, wrong: s.wrong, none: s.none, calls,
        wrongPct: calls ? Math.round((100 * s.wrong) / calls) : 0,
        rightPct: calls ? Math.round((100 * s.right) / calls) : 0,
        nonePct: s.total ? Math.round((100 * s.none) / s.total) : 0,
        site: SITE,
      });
    }
  }
  return rows;
}

function postText(r) {
  if (!r.showStats) return `Ball or strike? \u{1F440}\n\nThink you'd get it right? Play today's inning \u{1F447}\ncaughtlookinggame.com`;
  return `${r.wrongPct}% of ${r.calls.toLocaleString('en-US')} fans called this a ${callWord(otherCall(r.pitch.call)).toLowerCase()}. It was a ${callWord(r.pitch.call).toLowerCase()}.\n\nThink you'd get it right? \u{1F447}\ncaughtlookinggame.com`;
}

function clipHref(r) {
  return `clip.html?day=${r.day}&pitch=${r.i + 1}` + (showFans() ? `&calls=${r.calls}&wrong=${r.wrong}` : '');
}

function rowHtml(r, idx, showDate) {
  const p = r.pitch, b = r.batter;
  const framing = p.frame ? (p.frame.kind === 'frame' ? '<span class="chip frame">\u{1F9E4} framed</span>' : '<span class="chip">\u{1F9E4} stuck it</span>') : '';
  const small = r.calls < 30 ? '<span class="chip warn">small sample</span>' : '';
  return `<article class="row">
    <div class="rank">${idx + 1}</div>
    ${zoneSvg(p, b)}
    <div class="info">
      <div class="top">
        <span class="truth ${p.call === 'S' ? 's' : 'b'}">${callWord(p.call)}</span>
        <strong>Pitch ${r.i + 1}</strong> <span class="muted">· ${r.count} count, ${r.outs} out${r.outs === 1 ? '' : 's'}${showDate ? ' · ' + esc(r.dateText) : ''}</span>
        ${framing}${small}
      </div>
      <div class="line">${p.mph} mph ${esc(p.typeName)} · ${esc(p.where)} · ${esc(edgeWords(p.edgeIn))}</div>
      <div class="line muted">${esc(b.name)} (${b.hand}HB) vs. ${esc(r.inning.pitcher.name)} (${r.inning.pitcher.hand}HP)</div>
      <div class="bar" title="right / wrong / no call">
        <i class="r" style="width:${r.total ? (100 * r.right) / r.total : 0}%"></i><i class="w" style="width:${r.total ? (100 * r.wrong) / r.total : 0}%"></i><i class="n" style="width:${r.total ? (100 * r.none) / r.total : 0}%"></i>
      </div>
      <div class="nums"><b class="wr">${r.wrongPct}% wrong</b> · ${r.rightPct}% right · of ${r.calls.toLocaleString('en-US')} calls${r.none ? ` · ${r.none} no call` : ''}</div>
    </div>
    <div class="acts">
      <button class="make" data-idx="${idx}">Make graphic</button>
      <a class="make vid" data-idx="${idx}" href="${clipHref(r)}" target="_blank" rel="noopener">Make video</a>
    </div>
  </article>`;
}

let shown = [];

async function load() {
  const secret = $('secret').value.trim();
  if (!secret) { $('msg').textContent = 'Enter the stats password.'; return; }
  const view = document.querySelector('input[name=view]:checked').value;
  const day = $('day').value || etDateKey();
  const from = view === 'week' ? addDays(day, -6) : day;
  const includeGuide = $('guide').checked;
  $('msg').textContent = 'Loading\u2026'; $('go').disabled = true;
  const data = await fetchStats(secret, from, day, includeGuide);
  $('go').disabled = false;
  if (!data || !data.ok) { $('msg').textContent = ERRORS[data && data.error] || 'Something went wrong.'; $('list').innerHTML = ''; $('summary').innerHTML = ''; return; }
  try {
    if ($('remember').checked) localStorage.setItem(KEY_LS, secret); else localStorage.removeItem(KEY_LS);
    sessionStorage.setItem(KEY_LS, secret);
  } catch { /* private mode */ }

  let rows = buildRows(data);
  const players = (data.days || []).reduce((s, d) => s + d.players, 0);
  const allCalls = rows.reduce((s, r) => s + r.calls, 0), allRight = rows.reduce((s, r) => s + r.right, 0);
  const minCalls = view === 'week' ? Number($('min').value) || 0 : 0;
  rows = rows.filter((r) => r.calls >= minCalls && r.calls > 0);
  rows.sort((a, b) => b.wrongPct - a.wrongPct || b.calls - a.calls);
  if (view === 'week') rows = rows.slice(0, 25);
  shown = rows;

  const title = view === 'week' ? `Most missed, ${prettyDate(from)} \u2013 ${prettyDate(day)}` : `Inning #${inningNumber(day)} \u00b7 ${prettyDate(day)}`;
  $('summary').innerHTML = `<h2>${esc(title)}</h2>
    <p>${players.toLocaleString('en-US')} player result${players === 1 ? '' : 's'}${view === 'week' ? ` over ${(data.days || []).length} day(s)` : ''} \u00b7 fans called ${allCalls ? Math.round((100 * allRight) / allCalls) : 0}% of pitches right${includeGuide ? ' \u00b7 zone-guide players included' : ''}</p>`;
  $('msg').textContent = rows.length ? '' : (players ? 'No pitches match.' : 'No results for this date yet.');
  $('list').innerHTML = rows.map((r, i) => rowHtml(r, i, view === 'week')).join('');
}

async function makeGraphic(idx) {
  const base = shown[idx];
  if (!base) return;
  const r = { ...base, showStats: showFans() };
  $('modal').hidden = false;
  $('preview').removeAttribute('src');
  $('post').value = postText(r);
  $('modal-msg').textContent = 'Drawing\u2026';
  const blob = await drawStatGraphic(r);
  const file = new File([blob], `caught-looking-${r.day}-pitch-${r.i + 1}.png`, { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  $('preview').src = url;
  $('download').href = url; $('download').download = file.name;
  $('modal-msg').textContent = r.showStats && r.calls < 30 ? 'Heads up: fewer than 30 calls on this pitch, so the percentage can swing a lot.' : '';
  $('share').hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
  $('share').onclick = async () => {
    try { await navigator.share({ files: [file], text: $('post').value }); } catch { /* cancelled */ }
  };
}

function init() {
  $('day').value = etDateKey();
  $('day').max = etDateKey();
  let saved = null;
  try { saved = sessionStorage.getItem(KEY_LS) || localStorage.getItem(KEY_LS); $('remember').checked = !!localStorage.getItem(KEY_LS); } catch { /* private mode */ }
  if (saved) $('secret').value = saved;
  const syncView = () => { $('min-wrap').hidden = document.querySelector('input[name=view]:checked').value !== 'week'; };
  document.querySelectorAll('input[name=view]').forEach((el) => el.addEventListener('change', () => { syncView(); if ($('secret').value) load(); }));
  syncView();
  $('form').addEventListener('submit', (e) => { e.preventDefault(); load(); });
  $('list').addEventListener('click', (e) => {
    const vid = e.target.closest('a.vid');
    if (vid) { const r = shown[Number(vid.dataset.idx)]; if (r) vid.href = clipHref(r); return; }
    const btn = e.target.closest('button.make[data-idx]');
    if (btn) makeGraphic(Number(btn.dataset.idx));
  });
  try { $('showfans').checked = localStorage.getItem(SHOW_LS) === '1'; } catch { /* */ }
  $('showfans').addEventListener('change', () => {
    try { localStorage.setItem(SHOW_LS, showFans() ? '1' : '0'); } catch { /* */ }
    document.querySelectorAll('a.vid').forEach((a) => { const r = shown[Number(a.dataset.idx)]; if (r) a.href = clipHref(r); });
  });
  $('close').addEventListener('click', () => { $('modal').hidden = true; });
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('post').value); $('copy').textContent = 'Copied'; } catch { $('post').select(); }
    setTimeout(() => { $('copy').textContent = 'Copy text'; }, 1500);
  });
  $('forget').addEventListener('click', () => {
    try { localStorage.removeItem(KEY_LS); sessionStorage.removeItem(KEY_LS); } catch { /* */ }
    $('secret').value = ''; $('remember').checked = false; $('list').innerHTML = ''; $('summary').innerHTML = '';
    $('msg').textContent = 'Password forgotten on this device.';
  });
  if (saved) load();
}

init();
