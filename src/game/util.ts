import type { FactionId, GameState } from './types';
import { FACTION_IDS } from './types';

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Deterministic RNG stored in the state (mulberry32). */
export function rand(s: GameState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function pick<T>(s: GameState, xs: readonly T[]): T {
  return xs[Math.floor(rand(s) * xs.length)];
}

export function trust(s: GameState, a: FactionId, b: FactionId, d: number, mutual = false) {
  if (a === b) return;
  s.trust[a][b] = clamp(s.trust[a][b] + d, -5, 5);
  if (mutual) s.trust[b][a] = clamp(s.trust[b][a] + d, -5, 5);
}

/** Everyone else's trust in `f` changes by d. */
export function reputation(s: GameState, f: FactionId, d: number) {
  for (const o of FACTION_IDS) if (o !== f) trust(s, o, f, d);
}

export const pacted = (s: GameState, a: FactionId, b: FactionId) =>
  s.pacts.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export function breakPact(s: GameState, a: FactionId, b: FactionId) {
  s.pacts = s.pacts.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)));
}

export const tension = (s: GameState, d: number) => { s.tension = clamp(s.tension + d, 0, 10); };

export function deed(s: GameState, f: FactionId, d: string) {
  if (!s.factions[f].deeds.includes(d)) s.factions[f].deeds.push(d);
}

export const list = (fs: string[]) => (fs.length <= 1 ? fs.join('') : `${fs.slice(0, -1).join(', ')} and ${fs[fs.length - 1]}`);
