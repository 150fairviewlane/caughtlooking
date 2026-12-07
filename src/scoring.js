export const CALL_WINDOW = 2.5; // seconds after the ball crosses the plate
export const PAR = 0.8;          // "par" reaction time shown to players

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Points out of 10 for a single pitch.
export function scorePitch(pitch, call, rt) {
  if (!call) return { pts: 0, correct: false, kind: 'none' };
  const correct = call === pitch.call;
  if (!correct) return { pts: 0, correct, kind: 'miss' };
  const speed = clamp(1 - (rt - 0.35) / 1.15, 0, 1);          // 0.35s => full, 1.5s => none
  const diff = pitch.swing ? 0.6 : clamp(1 - (Math.abs(pitch.edgeIn) - 0.5) / 3.5, 0, 1); // within 0.5in => full
  const pts = 6 + 2.5 * speed + 1.5 * diff;
  return { pts, correct, kind: rt <= PAR ? 'fast' : 'slow' };
}

export const RANKS = [
  [98, 'Super Ump'],
  [93, 'The Show'],
  [85, 'Triple-A'],
  [75, 'Double-A'],
  [62, 'College'],
  [48, 'High School'],
  [30, 'Little League'],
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
