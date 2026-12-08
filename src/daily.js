// Daily inning generator. Same date (Eastern time) => same inning for everyone.
// Units: meters. Home plate at origin, pitcher toward -z, first base toward +x.

export const BALL_R = 0.0366;          // baseball radius (2.88 in diameter)
export const PLATE_HALF = 0.2159;      // 17 in plate / 2
export const IN = 0.0254;              // meters per inch
export const FIRST_INNING_DATE = '2026-12-07';

export function etDateKey(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

export function inningNumber(key) {
  const a = Date.UTC(...FIRST_INNING_DATE.split('-').map((v, i) => i === 1 ? v - 1 : +v));
  const b = Date.UTC(...key.split('-').map((v, i) => i === 1 ? v - 1 : +v));
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

function seedFrom(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export function makeRng(key) {
  let a = seedFrom('caughtlooking:' + key);
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const range = (rng, a, b) => a + (b - a) * rng();
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
function weighted(rng, pairs) {
  const total = pairs.reduce((s, p) => s + p[1], 0);
  let r = rng() * total;
  for (const [v, w] of pairs) { if ((r -= w) <= 0) return v; }
  return pairs[pairs.length - 1][0];
}

// h = horizontal break toward pitcher's arm side (in), ivb = induced vertical break (in)
export const PITCH_TYPES = {
  FF: { name: 'Four-Seam', v: [93, 99], h: 7, ivb: 16 },
  SI: { name: 'Sinker', v: [91, 97], h: 15, ivb: 7 },
  FC: { name: 'Cutter', v: [88, 93], h: -3, ivb: 9 },
  SL: { name: 'Slider', v: [84, 89], h: -5, ivb: 2 },
  SW: { name: 'Sweeper', v: [80, 85], h: -15, ivb: 0 },
  CU: { name: 'Curveball', v: [76, 82], h: -8, ivb: -13 },
  CH: { name: 'Changeup', v: [83, 88], h: 14, ivb: 5 },
  FS: { name: 'Splitter', v: [85, 90], h: 9, ivb: 2 },
};

const ARSENALS = [
  [['FF', 45], ['SL', 25], ['CH', 15], ['CU', 15]],
  [['SI', 40], ['SW', 30], ['CH', 15], ['FF', 15]],
  [['FF', 50], ['FS', 30], ['SL', 20]],
  [['SI', 35], ['FC', 25], ['CU', 20], ['CH', 20]],
  [['FF', 40], ['FC', 20], ['SW', 25], ['FS', 15]],
];

const FIRST = ['Cal', 'Dante', 'Eli', 'Gus', 'Hank', 'Jace', 'Kip', 'Luis', 'Mack', 'Nico', 'Ozzie', 'Pete', 'Rafa', 'Sully', 'Tate', 'Wes', 'Yuki', 'Zeke', 'Bo', 'Remy', 'Teo', 'Cash', 'Abe', 'Quinn'];
const LAST = ['Calloway', 'Brannigan', 'Okafor', 'Delgado', 'Whitfield', 'Marsh', 'Kowalski', 'Tanaka', 'Rourke', 'Haddox', 'Pruitt', 'Vance', 'Ibarra', 'Lindqvist', 'Mabry', 'Coltrane', 'Fairley', 'Booker', 'Esparza', 'Gatlin', 'Holloway', 'Nakamura', 'Strand', 'Whitlock'];

export function zoneFor(heightM) {
  // 2026-style automated zone: 27% to 53.5% of batter height.
  return { bottom: 0.27 * heightM, top: 0.535 * heightM, half: PLATE_HALF };
}

// Signed distance (m) of ball *center* from the "touching" boundary.
// > 0 => strike (some part of ball touches zone), < 0 => ball.
export function signedEdge(x, y, zone) {
  const L = -zone.half - BALL_R, R = zone.half + BALL_R;
  const B = zone.bottom - BALL_R, T = zone.top + BALL_R;
  const dx = Math.max(L - x, 0, x - R);
  const dy = Math.max(B - y, 0, y - T);
  if (dx > 0 || dy > 0) return -Math.hypot(dx, dy);
  return Math.min(x - L, R - x, y - B, T - y);
}

export function describeLocation(x, y, zone, batterHand) {
  const insideSign = batterHand === 'R' ? -1 : 1; // RHB stands at -x
  const mid = (zone.top + zone.bottom) / 2;
  const v = y > zone.top - 0.05 ? 'high' : y < zone.bottom + 0.05 ? 'low' : (y > mid ? 'up' : 'down');
  const side = Math.abs(x) < PLATE_HALF * 0.45 ? 'middle' : (Math.sign(x) === insideSign ? 'inside' : 'away');
  if (side === 'middle') return v === 'up' || v === 'down' ? 'heart of the plate' : `${v}, over the middle`;
  return `${v} & ${side}`;
}

function placeTarget(rng, zone, call) {
  const L = -zone.half - BALL_R, R = zone.half + BALL_R;
  const B = zone.bottom - BALL_R, T = zone.top + BALL_R;
  if (call === 'S') {
    const band = weighted(rng, [['paint', 14], ['near', 36], ['any', 50]]);
    if (band === 'any') return { x: range(rng, L + 0.08, R - 0.08), y: range(rng, B + 0.08, T - 0.08) };
    const d = band === 'paint' ? range(rng, 0.012, 0.035) : range(rng, 0.035, 0.09);
    const edge = pick(rng, ['L', 'R', 'B', 'T', 'L', 'R']);
    if (edge === 'L') return { x: L + d, y: range(rng, B + d, T - d) };
    if (edge === 'R') return { x: R - d, y: range(rng, B + d, T - d) };
    if (edge === 'B') return { x: range(rng, L + d, R - d), y: B + Math.max(d, 0.05) };
    return { x: range(rng, L + d, R - d), y: T - d };
  }
  const band = weighted(rng, [['paint', 16], ['near', 48], ['far', 36]]);
  const d = band === 'paint' ? range(rng, 0.012, 0.035) : band === 'near' ? range(rng, 0.035, 0.11) : range(rng, 0.11, 0.165);
  const edge = pick(rng, ['L', 'R', 'B', 'T', 'L', 'R', 'B']);
  if (edge === 'L') return { x: L - d, y: range(rng, B + 0.02, T - 0.02) };
  if (edge === 'R') return { x: R + d, y: range(rng, B + 0.02, T - 0.02) };
  // low balls: clearly below the knees (3.5in to 7in)
  if (edge === 'B') return { x: range(rng, L + 0.02, R - 0.02), y: Math.max(0.2, B - range(rng, 0.09, 0.18)) };
  return { x: range(rng, L + 0.02, R - 0.02), y: T + Math.min(d, 0.2) };
}

function plateAppearance(rng, outcome) {
  const seq = [];
  if (outcome === 'K') {
    const balls = weighted(rng, [[0, 28], [1, 34], [2, 26], [3, 12]]);
    const pre = ['S', 'S', ...Array(balls).fill('B')];
    for (let i = pre.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pre[i], pre[j]] = [pre[j], pre[i]]; }
    seq.push(...pre, 'S');
  } else {
    const strikes = weighted(rng, [[0, 30], [1, 40], [2, 30]]);
    const pre = ['B', 'B', 'B', ...Array(strikes).fill('S')];
    for (let i = pre.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pre[i], pre[j]] = [pre[j], pre[i]]; }
    seq.push(...pre, 'B');
  }
  return seq;
}

function makePitch(rng, pitcher, batter, call) {
  const zone = zoneFor(batter.height);
  const typeKey = weighted(rng, pitcher.arsenal);
  const t = PITCH_TYPES[typeKey];
  const mph = Math.round(range(rng, t.v[0], t.v[1]));
  // some strikes are swings and misses: always a strike, often on a chase pitch out of the zone
  const swing = false; // swings disabled: every pitch is taken
  const target = placeTarget(rng, zone, swing && rng() < 0.55 ? 'B' : call);
  const armSign = pitcher.hand === 'R' ? -1 : 1; // RHP throwing arm at -x
  const release = { x: armSign * range(rng, 0.45, 0.62), y: range(rng, 1.68, 1.88), z: -16.6 };
  const dist = -release.z;
  const T = dist / (mph * 0.44704 * 0.93);
  const hb = armSign * t.h * IN * range(rng, 0.8, 1.15);
  const vb = t.ivb * IN * range(rng, 0.8, 1.15);
  const acc = { x: (2 * hb) / (T * T), y: -9.81 + (2 * vb) / (T * T) };
  const edge = signedEdge(target.x, target.y, zone);
  return {
    type: typeKey, typeName: t.name, mph, call, swing, release, T, acc,
    x: target.x, y: target.y,
    edgeIn: edge / IN,
    where: describeLocation(target.x, target.y, zone, batter.hand),
  };
}

function person(rng, used) {
  let n;
  do { n = `${pick(rng, FIRST)} ${pick(rng, LAST)}`; } while (used.has(n));
  used.add(n);
  return n;
}

export function generateInning(key) {
  const rng = makeRng(key);
  for (let attempt = 0; attempt < 50; attempt++) {
    const used = new Set();
    const pitcher = {
      name: person(rng, used), hand: rng() < 0.7 ? 'R' : 'L',
      number: 10 + Math.floor(rng() * 89), arsenal: pick(rng, ARSENALS),
    };
    const batters = [];
    let outs = 0, walks = 0, total = 0;
    while (outs < 3) {
      const walk = walks < 3 && rng() < 0.27;
      const seq = plateAppearance(rng, walk ? 'BB' : 'K');
      const b = {
        name: person(rng, used), hand: rng() < 0.6 ? 'R' : 'L',
        number: 1 + Math.floor(rng() * 98),
        height: range(rng, 68, 78) * IN, outcome: walk ? 'BB' : 'K',
      };
      b.pitches = seq.map((c) => makePitch(rng, pitcher, b, c));
      batters.push(b);
      total += seq.length;
      if (walk) walks++; else outs++;
    }
    if (total >= 12 && total <= 24) {
      const pitches = [];
      batters.forEach((b, bi) => b.pitches.forEach((p) => pitches.push({ ...p, batter: bi })));
      addFraming(key, batters, pitches);
      return { key, pitcher, batters, pitches };
    }
  }
  throw new Error('Could not build inning');
}

// Pitch framing (always on). Uses its own random stream so tuning it never changes
// the day's pitches; it only decides what the catcher does with the mitt after close pitches.
// frame = { kind, dx, dy } in meters: how far the mitt moves after the catch.
//   'frame': close ball pulled toward the zone (sell it as a strike)      - a trick
//   'stab':  close strike yanked out of the zone (a clumsy catch)          - a trick
//   'stick': close strike pulled deeper into the zone (keeps it a strike)  - honest
//   'drift': close ball allowed to drift farther out                       - honest
// The honest moves mean the mitt's direction never gives the call away.
const MIN_TRICKS = 3; // every inning has at least this many real framing attempts
function addFraming(key, batters, pitches) {
  const rng = makeRng(key + ':framing');
  // unit vector from the ball to the nearest zone edge, pointing out of the zone, plus the distance
  const outward = (p) => {
    const zone = zoneFor(batters[p.batter].height);
    const L = -zone.half - BALL_R, R = zone.half + BALL_R, B = zone.bottom - BALL_R, T = zone.top + BALL_R;
    if (p.call === 'B') {
      const nx = Math.min(R, Math.max(L, p.x)), ny = Math.min(T, Math.max(B, p.y));
      const dx = p.x - nx, dy = p.y - ny, d = Math.hypot(dx, dy) || 1;
      return [dx / d, dy / d, d];
    }
    const [d, ux, uy] = [[p.x - L, -1, 0], [R - p.x, 1, 0], [p.y - B, 0, -1], [T - p.y, 0, 1]].sort((a, b) => a[0] - b[0])[0];
    return [ux, uy, d];
  };
  const trick = (p, amt) => {
    const [ux, uy, d] = outward(p);
    if (p.call === 'B') { const pull = Math.min(0.11, d + 0.015 + amt * 0.025); p.frame = { kind: 'frame', dx: -ux * pull, dy: -uy * pull }; }
    else { const push = Math.min(0.1, d + 0.03 + amt * 0.03); p.frame = { kind: 'stab', dx: ux * push, dy: uy * push }; }
  };
  const honest = (p, amt) => {
    const [ux, uy] = outward(p), m = 0.04 + amt * 0.03; // 1.6 to 2.8 inches, big enough to see
    p.frame = p.call === 'B' ? { kind: 'drift', dx: ux * m, dy: uy * m } : { kind: 'stick', dx: -ux * m, dy: -uy * m };
  };
  for (const p of pitches) {
    const roll = rng(), amt = rng();
    p.amt = amt;
    const close = p.call === 'B' ? p.edgeIn > -4.5 : p.edgeIn < 3;
    if (!close) continue;
    if (p.call === 'B') { if (roll < 0.5) trick(p, amt); else if (roll < 0.66) honest(p, amt); }
    else { if (roll < 0.36) honest(p, amt); else if (roll < 0.54) trick(p, amt); }
  }
  // make sure the catcher actually tries something every inning: top up with the closest pitches
  let n = pitches.filter((p) => p.frame && (p.frame.kind === 'frame' || p.frame.kind === 'stab')).length;
  const spare = pitches.filter((p) => !p.frame || p.frame.kind === 'drift' || p.frame.kind === 'stick')
    .sort((a, b) => Math.abs(a.edgeIn) - Math.abs(b.edgeIn));
  for (const p of spare) { if (n >= MIN_TRICKS) break; trick(p, p.amt); n++; }
  for (const p of pitches) delete p.amt;
}

// Walk-the-bases bookkeeping using the TRUE calls.
export function replayState(inning, upto) {
  let balls = 0, strikes = 0, outs = 0, runs = 0, bases = [false, false, false];
  let bi = 0;
  for (let i = 0; i < upto; i++) {
    const p = inning.pitches[i];
    if (p.call === 'S') strikes++; else balls++;
    if (strikes === 3) { outs++; balls = strikes = 0; bi++; }
    else if (balls === 4) {
      if (bases[0] && bases[1] && bases[2]) runs++;
      else if (bases[0] && bases[1]) bases[2] = true;
      else if (bases[0]) bases[1] = true;
      bases[0] = true; balls = strikes = 0; bi++;
    }
  }
  return { balls, strikes, outs, runs, bases, batterIndex: Math.min(bi, inning.batters.length - 1) };
}
