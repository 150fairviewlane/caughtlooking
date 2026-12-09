export const CALL_WINDOW = 2.5; // seconds after the ball crosses the plate
export const PAR = 0.8;          // "par" reaction time shown to players

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Points out of 10 for a single pitch:
//   7 for the right call (a wrong call or no call scores 0)
//   up to 3 for speed: full points at FAST seconds or quicker, fading to none at SLOW.
//   Tough pitches near the edge get extra time for full speed points (up to +EDGE_GRACE s),
//   so a borderline pitch is never "worth less" just because the inning had few of them.
export const FAST = 0.40, SLOW = 1.5, EDGE_GRACE = 0.20;
export function scorePitch(pitch, call, rt) {
  if (!call) return { pts: 0, correct: false, kind: 'none' };
  const correct = call === pitch.call;
  if (!correct) return { pts: 0, correct, kind: 'miss' };
  const close = pitch.swing ? 0 : clamp(1 - (Math.abs(pitch.edgeIn) - 1) / 3, 0, 1); // within 1in => full, 4in+ => none
  const full = FAST + EDGE_GRACE * close;
  const speed = clamp((SLOW - rt) / (SLOW - full), 0, 1);
  const pts = 7 + 3 * speed;
  return { pts, correct, kind: rt <= PAR ? 'fast' : 'slow' };
}

export const RANKS = [
  [99, 'Super Ump'],
  [94, 'The Show'],
  [88, 'Triple-A'],
  [80, 'Double-A'],
  [70, 'College'],
  [55, 'High School'],
  [35, 'Little League'],
  [0, 'Sandlot'],
];

export function rankFor(score) {
  return RANKS.find(([min]) => score >= min)[1];
}

export function summarize(inning, results) {
  const n = inning.pitches.length;
  const sum = results.reduce((s, r) => s + r.pts, 0);
  const score = Math.round((sum / (10 * n)) * 100);
  const correct = results.filter((r) => r.correct).length;
  const timed = results.filter((r) => r.call);
  const avgRt = timed.length ? timed.reduce((s, r) => s + r.rt, 0) / timed.length : null;
  let best = null;
  results.forEach((r, i) => {
    if (!r.correct || inning.pitches[i].swing) return;
    const e = Math.abs(inning.pitches[i].edgeIn);
    if (!best || e < best.edge) best = { i, edge: e };
  });
  return { score, rank: rankFor(score), correct, n, avgRt, best };
}

export function emojiLine(results) {
  return results.map((r) => (r.kind === 'fast' ? '🟩' : r.kind === 'slow' ? '🟨' : r.kind === 'miss' ? '🟥' : '⬛')).join('');
}
