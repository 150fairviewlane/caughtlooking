// Shared movement helpers: smooth playback of keyed poses, a walk / jog cycle, and small deterministic choices.

export const ease = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

// The same text always gives the same sequence, on every device. Used for looks and mannerisms only, never for pitches.
export function chooser(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pickFrom = (r, pairs) => { let x = r() * pairs.reduce((s, p) => s + p[1], 0); for (const [v, w] of pairs) if ((x -= w) <= 0) return v; return pairs[0][0]; };

// Keyed poses ([[seconds, pose], ...]) joined by curves that keep their speed through each key instead of stopping at it,
// and never swing past a key. Worked out once per track, then cheap to read.
const ready = new WeakMap();
function prepare(track) {
  const names = new Set(); for (const [, p] of track) for (const k in p) names.add(k);
  const n = track.length, T = track.map((k) => k[0]), ch = [];
  for (const name of names) for (let c = 0; c < 3; c++) {
    const v = track.map(([, p]) => (p[name] ? p[name][c] : 0));
    const d = []; for (let i = 0; i < n - 1; i++) d.push((v[i + 1] - v[i]) / (T[i + 1] - T[i]));
    const m = v.map((_, i) => {
      if (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0) return 0;
      const a = T[i] - T[i - 1], b = T[i + 1] - T[i], w1 = 2 * b + a, w2 = b + 2 * a;
      return (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    });
    ch.push([name, c, v, m]);
  }
  const out = { T, ch }; ready.set(track, out); return out;
}
export function play(track, t) {
  const { T, ch } = ready.get(track) || prepare(track), n = T.length, out = {};
  t = Math.min(T[n - 1], Math.max(T[0], t));
  let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
  const h = T[i + 1] - T[i], u = (t - T[i]) / h, u2 = u * u, u3 = u2 * u;
  const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = 3 * u2 - 2 * u3, d = (u3 - u2) * h;
  for (const [name, k, v, m] of ch) (out[name] || (out[name] = [0, 0, 0]))[k] = a * v[i] + b * m[i] + c * v[i + 1] + d * m[i + 1];
  return out;
}

// One frame of walking (run = 0) to jogging (run = 1); phase goes up by 2 pi for every two steps.
export function gait(phase, run) {
  const s = Math.sin(phase), c = Math.cos(phase), A = lerp(0.40, 0.74, run), swing = lerp(0.34, 0.75, run), el = lerp(-0.4, -1.45, run);
  const leg = (sn, cs) => [-(lerp(0.06, 0.24, run) + A * sn), 0, 0];
  const knee = (cs) => [lerp(0.10, 0.34, run) + lerp(0.75, 1.35, run) * Math.pow(Math.max(0, cs), 1.3), 0, 0];
  return {
    hips: [lerp(0.02, 0.1, run), 0.12 * s, 0], torso: [lerp(0.05, 0.12, run), -0.22 * s, 0], neck: [-lerp(0.04, 0.16, run), 0.1 * s, 0],
    hipL: leg(s, c), knL: knee(c), hipR: leg(-s, -c), knR: knee(-c),
    shL: [swing * s + 0.05, 0, 0.12], elL: [el - 0.2 * Math.max(0, -s), 0, 0], shR: [-swing * s + 0.05, 0, -0.12], elR: [el - 0.2 * Math.max(0, s), 0, 0],
    root: [0, lerp(-0.035, -0.07, run) + lerp(0.02, 0.05, run) * Math.abs(c), 0],
  };
}
export const stepRate = (speed) => (Math.PI * speed) / Math.min(1.5, 0.52 + speed * 0.19); // radians of phase per second
export const turnTo = (yaw, want, k) => { let d = (want - yaw) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return yaw + d * k; };
