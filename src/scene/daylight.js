import * as THREE from 'three';

// The ballpark's time of day follows the player's own clock: morning, afternoon, golden hour, dusk or a night game.
// Only the lighting changes. The pitches are the same for everyone whatever time it is where they are.

const PHOTO = (f) => new URL('../../assets/env/' + f, import.meta.url).href;

// sun: [degrees round from behind home plate (- = third-base side), degrees up]. photo: a sky picture, with sunU = where
// the sun sits across it; without one the sky is drawn from top / mid / low colours. lamps: how strongly lights glow.
export const LIGHT = {
  morning: {
    label: 'Morning', photo: PHOTO('sky-morning.jpg'), sunU: 0.6128, sky: 0.80, rich: 1.35, haze: [1.10, 0.97, 0.84],
    sun: [38, 17], key: ['#ffd9ae', 3.7], fill: ['#dfe9ff', 0.3], hemi: ['#cfdcf0', '#5d5138', 0.42], env: 0.62, exposure: 0.86, fog: '#c9c3c4', lamps: 0.55, dust: 0.8, bench: 0.62, glow: 0.9,
  },
  day: {
    label: 'Afternoon', photo: PHOTO('sky-day.jpg'), sunU: 0.5947, sky: 1.18, rich: 1.45, haze: [1.0, 1.02, 1.04],
    sun: [-52, 54], key: ['#fff3e0', 4.3], fill: ['#e8f0ff', 0.3], hemi: ['#bcd4f4', '#6b5a3e', 0.55], env: 0.66, exposure: 0.80, fog: '#bccadb', lamps: 0.16, dust: 0.25, bench: 0.8, glow: 0.7,
  },
  golden: {
    label: 'Golden hour', photo: PHOTO('sky-golden.jpg'), sunU: 0.5957, sky: 0.82, rich: 1.45, haze: [1.10, 0.98, 0.86],
    sun: [-36, 15], key: ['#ffc98f', 4.2], fill: ['#e8f0ff', 0.25], hemi: ['#c3d2ea', '#5d4a33', 0.3], env: 0.55, exposure: 0.84, fog: '#b9b4bd', lamps: 1, dust: 1, bench: 0.62, glow: 1,
  },
  dusk: {
    label: 'Dusk', top: '#14265a', mid: '#4b5a98', low: '#c98f8c', burn: '#ff8a4a', stars: 0.35, sky: 0.62,
    sun: [-34, 46], glowAt: [-140, 1], key: ['#e6ecff', 2.5], fill: ['#ffc7a0', 0.75], hemi: ['#98a3d2', '#4a453c', 0.85], env: 0.75, exposure: 0.92, fog: '#6d6688', lamps: 1.5, dust: 0.35, bench: 0.6, glow: 1.5,
  },
  night: {
    label: 'Night', top: '#040918', mid: '#0b1834', low: '#26365c', burn: '#33343f', stars: 1, sky: 0.75,
    sun: [-34, 50], glowAt: [160, 0], key: ['#f2f5ff', 3.3], fill: ['#dfe8ff', 1.25], hemi: ['#b8c6e6', '#3c3a30', 0.62], env: 0.9, exposure: 0.88, fog: '#10172a', lamps: 1.8, dust: 0.4, bench: 0.72, glow: 1.7,
  },
};

// Sunrise and sunset by the clock on this device, close enough for a ballpark: worked out from the date and, from the way
// its clocks change in summer, which half of the world it is in. No location is asked for or used.
export function sunTimes(now = new Date()) {
  const y = now.getFullYear(), jan = new Date(y, 0, 1).getTimezoneOffset(), jul = new Date(y, 6, 1).getTimezoneOffset();
  const south = jan < jul, changes = jan !== jul, summerClock = changes && now.getTimezoneOffset() === Math.min(jan, jul);
  const lat = ((south ? -34 : changes ? 39 : 24) * Math.PI) / 180, day = (now - new Date(y, 0, 0)) / 86400000;
  const tilt = ((23.44 * Math.PI) / 180) * Math.sin((2 * Math.PI * (284 + day)) / 365);
  const half = (Math.acos(Math.max(-1, Math.min(1, -Math.tan(lat) * Math.tan(tilt)))) * 12) / Math.PI + 0.1, noon = 12.15 + (summerClock ? 1 : 0);
  return { rise: noon - half, set: noon + half };
}
export function phaseNow(now = new Date()) {
  // ?time=night (or day, golden, dusk, morning, or an hour such as 21.5) for trying them out
  const ask = new URLSearchParams(location.search).get('time');
  if (ask && LIGHT[ask]) return ask;
  const h = ask && !isNaN(+ask) ? +ask : now.getHours() + now.getMinutes() / 60, { rise, set } = sunTimes(now);
  if (h < rise - 0.5 || h >= set + 0.75) return 'night';
  if (h < rise + 1.75) return 'morning';
  if (h < set - 1.75) return 'day';
  return h < set + 0.1 ? 'golden' : 'dusk';
}
export const towards = ([round, up]) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - up), THREE.MathUtils.degToRad(round));
