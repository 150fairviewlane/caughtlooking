import { ATLANTA } from './atlanta.js?v=20261209d';

// Every park the game can show. Add a new park module next to atlanta.js and list it here.
export const PARKS = { atlanta: ATLANTA };
export const DEFAULT_PARK = 'atlanta';

export function parkConfig(id) { return PARKS[id] || PARKS[DEFAULT_PARK]; }
