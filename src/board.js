// Talks to the leaderboard backend (Supabase functions in supabase/setup.sql).
// Every call is best-effort: if the network or backend is down, the game carries on without it.
import { BOARD_URL, BOARD_KEY } from './config.js?v=20261207h';

export const boardEnabled = !!(BOARD_URL && BOARD_KEY);

const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// A random id for this browser. It is the player's "key": never shown to anyone else.
export function deviceId() {
  let id = ls.get('cl:device');
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
    id = crypto.randomUUID ? crypto.randomUUID()
      : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    ls.set('cl:device', id);
  }
  return id;
}

async function rpc(fn, args, timeoutMs = 8000) {
  if (!boardEnabled) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BOARD_URL.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: BOARD_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: ctl.signal,
    });
    if (!res.ok) { console.warn('board', fn, res.status); return null; }
    return await res.json();
  } catch (e) {
    console.warn('board', fn, e && e.message);
    return null;
  } finally { clearTimeout(t); }
}

// The name this player claimed (kept in the browser so we don't ask again).
export function myName() { return ls.get('cl:name'); }

// Save today's finished inning (only once per day; repeats just return the standing).
export async function submitDay(day, sum, results) {
  const kinds = results.map((r) => (r.kind === 'fast' ? 'f' : r.kind === 'slow' ? 's' : r.kind === 'miss' ? 'm' : 'n')).join('');
  const out = await rpc('submit_score', {
    p_device: deviceId(), p_day: day, p_score: sum.score, p_correct: sum.correct, p_n: sum.n,
    p_avg_rt: sum.avgRt == null ? null : Math.round(sum.avgRt * 1000) / 1000,
    p_kinds: kinds, p_guide: results.some((r) => r.guide),
  });
  if (out && out.ok) ls.set('cl:standing:' + day, out);
  return out;
}

export function cachedStanding(day) { return ls.get('cl:standing:' + day); }

export async function standing(day) {
  const out = await rpc('day_standing', { p_device: deviceId(), p_day: day });
  if (out && out.ok && out.played) ls.set('cl:standing:' + day, out);
  return out;
}

export async function claimName(name, x) {
  const out = await rpc('set_name', { p_device: deviceId(), p_name: name, p_x: x || null });
  if (out && out.ok) ls.set('cl:name', { name: out.name, x: out.x });
  return out;
}

export function leaderboard(day, period) {
  return rpc('leaderboard', { p_day: day, p_period: period, p_device: deviceId() });
}

export const NAME_ERRORS = {
  bad_name: 'Use 2–18 letters, numbers, spaces, or . _ \' -',
  bad_x: 'X handles are up to 15 letters, numbers, or _',
  not_allowed: 'Let’s keep it clean. Try another name.',
  taken: 'That name is taken. Try another.',
  play_first: 'Finish today’s inning first, then claim your spot.',
};
