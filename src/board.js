// Talks to the leaderboard backend (Supabase functions in supabase/setup.sql).
// Every call is best-effort: if the network or backend is down, the game carries on without it.
import { BOARD_URL, BOARD_KEY, SIGN_IN } from './config.js?v=20261208g';

export const boardEnabled = !!(BOARD_URL && BOARD_KEY);
export const signInProviders = boardEnabled ? (SIGN_IN || []) : [];
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';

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

// ---------- sign-in (Supabase Auth; only loaded when SIGN_IN lists a provider) ----------
let authClient = null;
let authReady = null;
let session = null;

export function initAuth(onSignedIn) {
  if (!signInProviders.length) return Promise.resolve(null);
  if (authReady) return authReady;
  authReady = (async () => {
    try {
      const { createClient } = await import(SUPABASE_JS);
      authClient = createClient(BOARD_URL, BOARD_KEY, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
      const { data } = await authClient.auth.getSession();
      session = data.session;
      authClient.auth.onAuthStateChange((event, s) => {
        session = s;
        if (event === 'SIGNED_IN' && s) linkAccount().then((r) => onSignedIn && onSignedIn(r));
      });
      // came back from the sign-in page: tidy the address bar
      if (/[?&](code|error)=/.test(location.search)) history.replaceState(null, '', location.pathname);
      if (session && !ls.get('cl:linked')) onSignedIn && onSignedIn(await linkAccount());
      return authClient;
    } catch (e) { console.warn('auth', e && e.message); return null; }
  })();
  return authReady;
}

export function signedIn() { return !!session; }
export function signedInWith() { return session ? (session.user.app_metadata && session.user.app_metadata.provider) || 'account' : null; }

export async function signIn(provider, after) {
  const c = await initAuth();
  if (!c) return false;
  ls.set('cl:after-login', after || null);
  const { error } = await c.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname } });
  if (error) { console.warn('signin', error.message); return false; }
  return true;
}

export async function signOut() {
  if (authClient) await authClient.auth.signOut().catch(() => {});
  session = null;
  ls.set('cl:linked', null);
}

export function takeAfterLogin() { const a = ls.get('cl:after-login'); ls.set('cl:after-login', null); return a; }

// tie the signed-in account to this device's scores; the server may hand back the account's own id
async function linkAccount() {
  const out = await rpc('link_account', { p_device: deviceId() });
  if (out && out.ok) {
    if (out.device && out.device !== deviceId()) {
      // scores for today moved to the account: forget the cached standing
      ls.set('cl:device', out.device);
    }
    ls.set('cl:name', { name: out.name, x: out.x });
    ls.set('cl:linked', true);
  }
  return out;
}

async function rpc(fn, args, timeoutMs = 8000) {
  if (!boardEnabled) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const headers = { apikey: BOARD_KEY, 'Content-Type': 'application/json' };
    if (session && session.access_token) headers.Authorization = 'Bearer ' + session.access_token;
    const res = await fetch(`${BOARD_URL.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args),
      signal: ctl.signal,
    });
    if (res.status === 401 && headers.Authorization && fn !== 'link_account') {
      // sign-in expired: carry on as a guest rather than failing
      session = null;
      return rpc(fn, args, timeoutMs);
    }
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

// ---------- daily email reminders (supabase/setup.sql: remind_*) ----------
export async function remindSubscribe(email) {
  const out = await rpc('remind_subscribe', { p_email: email, p_device: deviceId() });
  if (out && out.ok) ls.set('cl:remind', { status: out.status, email });
  return out;
}
export async function remindConfirm(token) {
  const out = await rpc('remind_confirm', { p_token: token });
  if (out && out.ok) ls.set('cl:remind', { ...(ls.get('cl:remind') || {}), status: 'on' });
  return out;
}
export async function remindUnsubscribe(token) {
  const out = await rpc('remind_unsubscribe', { p_token: token });
  if (out && out.ok) ls.set('cl:remind', null);
  return out;
}
export function remindState() { return ls.get('cl:remind'); }

export const REMIND_ERRORS = {
  bad_email: 'That email doesn’t look right. Check it and try again.',
  full: 'Email reminders are full for now. Add a calendar reminder below instead.',
  busy: 'Too many sign-ups today. Try again tomorrow, or add a calendar reminder below.',
  too_many: 'Too many tries. Try again tomorrow.',
  not_ready: 'Email reminders aren’t switched on yet. Add a calendar reminder below for now.',
};

