// Which ballpark hosts each day's inning. The parks take turns, so everyone gets the same one on the same day.
// The parks themselves live in scene/parks/; the names here must match the ids there.
export const PARK_LABELS = { atlanta: 'Atlanta', boston: 'Boston' };
const ROTATION = ['atlanta', 'boston'];

// day = the inning's number. ?park=boston on the address shows a particular park instead.
export function parkForDay(day) {
  const ask = new URLSearchParams(window.location.search).get('park');
  return PARK_LABELS[ask] ? ask : ROTATION[(day + 1) % ROTATION.length];
}
