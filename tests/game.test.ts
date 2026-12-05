import { describe, expect, it } from 'vitest';
import { aiOrders } from '../src/game/ai';
import { EVENTS } from '../src/game/events';
import { act, createGame, start, tick } from '../src/game/game';
import { ENDINGS, computeFuture, pickEnding, standings, truths, vignettes } from '../src/game/future';
import { orderProblem } from '../src/game/orders';
import type { FactionId, GameState, Seat } from '../src/game/types';
import { FACTION_IDS } from '../src/game/types';

/** Play a whole game; human seats choose randomly (orders via the AI planner). */
export function play(seed: number, humanSeats: FactionId[], timed = false, pickEvent?: (s: GameState, f: FactionId, era: number) => string) {
  const seats: Seat[] = humanSeats.map((f) => ({ faction: f, playerId: 'p-' + f, name: f }));
  const s = createGame(seats, seed, timed);
  let now = 0;
  start(s, now);
  let r = seed;
  const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let guard = 0; guard < 200 && s.phase.kind !== 'future'; guard++) {
    const ph = s.phase;
    for (const f of humanSeats) {
      if (ph.kind === 'event') {
        const opts = EVENTS[ph.era - 1].options;
        act(s, f, { type: 'event', choice: pickEvent ? pickEvent(s, f, ph.era) : opts[Math.floor(rnd() * opts.length)].id }, now);
      } else if (ph.kind === 'command') act(s, f, { type: 'orders', orders: aiOrders(s, f) }, now);
      else act(s, f, { type: 'ready' }, now);
      if (s.phase !== ph) break;
    }
    now += 1000;
    tick(s, now);
  }
  return s;
}

describe('game', () => {
  it('plays a full single-player game to the future', () => {
    const s = play(1, ['concord']);
    expect(s.phase.kind).toBe('future');
    expect(s.lastEvent?.era).toBe(4);
    expect(standings(s)).toHaveLength(5);
  });

  it('finishes a timed multiplayer game even if players go silent', () => {
    const s = createGame([{ faction: 'vanta', playerId: 'a', name: 'A' }, { faction: 'mirrow', playerId: 'b', name: 'B' }, { faction: 'drift', playerId: 'c', name: 'C' }], 5, true);
    let now = 0;
    start(s, now);
    for (let i = 0; i < 200 && s.phase.kind !== 'future'; i++) { now += 10_000; tick(s, now); }
    expect(s.phase.kind).toBe('future');
  });

  it('is deterministic', () => {
    const a = play(9, ['concord', 'vanta', 'mirrow']);
    const b = play(9, ['concord', 'vanta', 'mirrow']);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('rejects invalid orders', () => {
    const s = createGame([], 1, false);
    expect(orderProblem(s, 'mirrow', { kind: 'strike', node: 'terra' })).not.toBeNull();
    expect(orderProblem(s, 'concord', { kind: 'expand', node: 'titan' })).toBe('Out of reach.');
    expect(orderProblem(s, 'concord', { kind: 'expand', node: 'luna' })).toBeNull();
  });

  it('can reach the Iron Peace and the Caretaker with deliberate play', () => {
    // Vanta alone claims the keys and nobody burns them → Iron Peace (if no catastrophe)
    const calm = (_s: GameState, f: FactionId, era: number) => era === 1 ? 'identify' : era === 2 ? (f === 'vanta' ? 'claim' : 'abstain') : era === 3 ? 'ask' : 'call';
    const iron = play(11, [...FACTION_IDS], false, calm);
    expect(pickEnding(iron, computeFuture(iron)).id).toBe('iron');
    // Nobody wants the keys → the Caretaker
    const kite = play(12, [...FACTION_IDS], false, (s, f, era) => (era === 2 ? 'abstain' : calm(s, f, era)));
    expect(pickEnding(kite, computeFuture(kite)).id).toBe('caretaker');
  });

  it('every game reaches an ending with a future and legacies; endings vary', () => {
    const counts: Record<string, number> = {};
    for (let seed = 1; seed <= 400; seed++) {
      const s = play(seed, FACTION_IDS.slice(0, 1 + (seed % 5)));
      const fu = computeFuture(s);
      const e = pickEnding(s, fu);
      counts[e.id] = (counts[e.id] ?? 0) + 1;
      expect(vignettes(fu).length).toBeGreaterThan(2);
      expect(standings(s).every((x) => x.legacy.length > 5)).toBe(true);
      void truths(s);
    }
    console.log('ending distribution', JSON.stringify(counts));
    expect(Object.keys(counts).length).toBeGreaterThanOrEqual(6);
    for (const id of Object.keys(counts)) expect(ENDINGS[id]).toBeDefined();
  });
});

describe('lobbying', () => {
  it('lets a player lobby an AI power once per crisis, never a human one', () => {
    const s = createGame([{ faction: 'concord', playerId: 'a', name: 'a' }, { faction: 'vanta', playerId: 'b', name: 'b' }], 7, false);
    start(s, 0);
    act(s, 'concord', { type: 'ready' }, 0);
    act(s, 'vanta', { type: 'ready' }, 0);
    expect(s.phase.kind).toBe('event');
    // a human seat can't be lobbied
    expect(act(s, 'concord', { type: 'persuade', target: 'vanta', choice: 'welcome' }, 0)).toBe(false);
    // an AI seat can, once
    expect(act(s, 'concord', { type: 'persuade', target: 'drift', choice: 'welcome' }, 0)).toBe(true);
    const key = 'lobby:1:concord:drift';
    expect(key in s.flags).toBe(true);
    if (s.flags[key]) expect(s.pending.event.drift).toBe('welcome');
    expect(act(s, 'concord', { type: 'persuade', target: 'drift', choice: 'ignore' }, 0)).toBe(false);
    // unknown options are refused
    expect(act(s, 'concord', { type: 'persuade', target: 'mirrow', choice: 'nonsense' }, 0)).toBe(false);
  });

  it('never talks the Mirrow into draining their own ocean', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = createGame([{ faction: 'halcyon', playerId: 'a', name: 'a' }], seed, false);
      start(s, 0);
      s.phase = { kind: 'event', era: 3, until: Number.MAX_SAFE_INTEGER };
      s.pending.event.mirrow = 'protect';
      s.trust.mirrow.halcyon = 5;
      act(s, 'halcyon', { type: 'persuade', target: 'mirrow', choice: 'drill' }, 0);
      expect(s.pending.event.mirrow).toBe('protect');
    }
  });
});
