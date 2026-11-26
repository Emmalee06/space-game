import type { GameState } from './types';

/**
 * Deterministic RNG (mulberry32). The RNG state lives inside GameState so a
 * save file + the same inputs always replays to the same outcome. Essential
 * for debugging, automated AI playtesting and (one day) lockstep multiplayer.
 */
export function nextRandom(state: GameState): number {
  let t = (state.rngState = (state.rngState + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function chance(state: GameState, p: number): boolean {
  return nextRandom(state) < p;
}

export function randInt(state: GameState, min: number, max: number): number {
  return min + Math.floor(nextRandom(state) * (max - min + 1));
}

export function pick<T>(state: GameState, items: readonly T[]): T {
  return items[Math.floor(nextRandom(state) * items.length)];
}

export function weightedPick<T>(state: GameState, items: readonly { item: T; weight: number }[]): T | null {
  const total = items.reduce((s, i) => s + Math.max(0, i.weight), 0);
  if (total <= 0) return null;
  let r = nextRandom(state) * total;
  for (const i of items) {
    r -= Math.max(0, i.weight);
    if (r <= 0) return i.item;
  }
  return items[items.length - 1].item;
}

/** Stateless seeded RNG for cosmetic things (portraits, starfields). */
export function seededRandom(seed: number): () => number {
  let s = seed | 0;
  return () => {
    let t = (s = (s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
