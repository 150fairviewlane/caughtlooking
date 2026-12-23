import { ATLANTA } from './atlanta.js?v=20261223c';
import { BOSTON } from './boston.js?v=20261223c';

// Every park the game can show. Add a new park module next to atlanta.js, list it here, and add
// it to the rotation in ../../parkday.js.
export const PARKS = { atlanta: ATLANTA, boston: BOSTON };
export const DEFAULT_PARK = 'atlanta';

export function parkConfig(id) { return PARKS[id] || PARKS[DEFAULT_PARK]; }
