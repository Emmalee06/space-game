import { describe, expect, it } from 'vitest';
import { act, createGame, privateView, publicView, start, type Action } from '../src/game/game';
import { ENDINGS, computeFuture, pickEnding, reckoning, truths } from '../src/game/future';
import { SCENARIOS, scenarioFor } from '../src/game/scenarios';
import type { FactionId, GameState, Seat } from '../src/game/types';
import { FACTION_IDS } from '../src/game/types';

type Script = (s: GameState, f: FactionId) => Action[];

/** Play a whole game. Humans choose randomly unless a script says what they do in each phase. */
export function play(seed: number, humanSeats: FactionId[], opts: { vote?: (s: GameState, f: FactionId, era: number) => string; explore?: Script } = {}) {
  const seats: Seat[] = humanSeats.map((f) => ({ faction: f, playerId: 'p-' + f, name: f }));
  const s = createGame(seats, seed);
  start(s);
  let r = seed;
  const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let guard = 0; guard < 100 && s.phase.kind !== 'epilogue'; guard++) {
    const ph = s.phase;
    for (const f of humanSeats) {
      if (ph.kind === 'explore') { for (const a of opts.explore?.(s, f) ?? []) act(s, f, a); act(s, f, { type: 'seat', on: true }); }
      else if (ph.kind === 'council') {
        const o = scenarioFor(ph.era).options;
        act(s, f, { type: 'vote', choice: opts.vote ? opts.vote(s, f, ph.era) : o[Math.floor(rnd() * o.length)].id });
      } else act(s, f, { type: 'ready' });
      if (s.phase !== ph) break;
    }
  }
  return s;
}

describe('flow', () => {
  it('plays a solo game through all four scenarios to the epilogue', () => {
    const s = play(1, ['concord']);
    expect(s.phase.kind).toBe('epilogue');
    expect(s.outcomes.map((o) => o.era)).toEqual([1, 2, 3, 4]);
    expect(reckoning(s)).toHaveLength(5);
  });

  it('a game with no humans runs straight through', () => {
    const s = createGame([], 3);
    start(s);
    expect(s.phase.kind).toBe('epilogue');
  });

  it('never moves on without the players: no clocks', () => {
    const s = createGame([{ faction: 'vanta', playerId: 'a', name: 'A' }, { faction: 'mirrow', playerId: 'b', name: 'B' }], 5);
    start(s);
    expect(s.phase.kind).toBe('intro');
    act(s, 'vanta', { type: 'ready' });
    expect(s.phase.kind).toBe('intro');
    act(s, 'mirrow', { type: 'ready' });
    expect(s.phase).toEqual({ kind: 'explore', era: 1 });
    act(s, 'vanta', { type: 'seat', on: true });
    act(s, 'vanta', { type: 'seat', on: false });
    act(s, 'mirrow', { type: 'seat', on: true });
    expect(s.phase.kind).toBe('explore');
    act(s, 'vanta', { type: 'seat', on: true });
    expect(s.phase.kind).toBe('council');
    act(s, 'vanta', { type: 'vote', choice: 'intercept' });
    expect(s.phase.kind).toBe('council');
    act(s, 'mirrow', { type: 'vote', choice: 'welcome' });
    expect(s.phase.kind).toBe('consequence');
    expect(JSON.stringify(s)).not.toMatch(/until|timer|deadline/);
  });

  it('is deterministic', () => {
    const a = play(9, ['concord', 'vanta', 'mirrow']);
    const b = play(9, ['concord', 'vanta', 'mirrow']);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('has no strategy state: no maps, credits, fleets or orders', () => {
    const s = play(2, ['drift']);
    const keys = Object.keys(s);
    for (const k of ['nodes', 'factions', 'pacts', 'orders', 'credits']) expect(keys).not.toContain(k);
  });

  it('every ending is reachable', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 3000 && seen.size < Object.keys(ENDINGS).length; seed++) {
      // Each table follows a loose plan: most players back the planned option, some stray.
      let r = seed * 9973;
      const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      const plan = [0, 1, 2, 3, 4].map(() => Math.floor(rnd() * 4));
      const loyal = 0.5 + rnd() * 0.5;
      const s = play(seed, ['concord', 'mirrow', 'vanta', 'halcyon', 'drift'], {
        vote: (_st, _f, era) => scenarioFor(era).options[rnd() < loyal ? plan[era] : Math.floor(rnd() * 4)].id,
      });
      seen.add(pickEnding(s, computeFuture(s)).id);
    }
    expect([...seen].sort()).toEqual(Object.keys(ENDINGS).sort());
  });
});

describe('secrets', () => {
  it('broadcasts no votes, agendas or alliances until the epilogue', () => {
    const s = createGame([{ faction: 'concord', playerId: 'a', name: 'A' }, { faction: 'vanta', playerId: 'b', name: 'B' }], 4);
    start(s);
    act(s, 'concord', { type: 'ready' }); act(s, 'vanta', { type: 'ready' });
    act(s, 'concord', { type: 'ally', target: 'vanta', choice: 'welcome' });
    act(s, 'concord', { type: 'seat', on: true }); act(s, 'vanta', { type: 'seat', on: true });
    act(s, 'concord', { type: 'vote', choice: 'welcome' });
    const pub = publicView(s);
    expect(pub.secret.votes).toEqual({});
    expect(pub.secret.agendas).toEqual({});
    expect(pub.secret.alliances).toEqual([]);
    expect(pub.voted).toEqual(['concord']);
    const mine = privateView(s, 'vanta');
    expect(mine.alliances.filter((a) => a.from === 'concord')).toHaveLength(1);
    expect(mine.agenda).toBeTruthy();
    expect(mine.myVote).toBeNull();
  });

  it('deals every power an agenda', () => {
    const s = createGame([], 11);
    for (const f of FACTION_IDS) expect(s.secret.agendas[f]).toBeTruthy();
  });
});

describe('alliances', () => {
  const two = () => {
    const s = createGame([{ faction: 'concord', playerId: 'a', name: 'A' }, { faction: 'mirrow', playerId: 'b', name: 'B' }], 7);
    start(s);
    act(s, 'concord', { type: 'ready' }); act(s, 'mirrow', { type: 'ready' });
    return s;
  };

  it('a kept pledge builds trust', () => {
    const s = two();
    act(s, 'concord', { type: 'ally', target: 'mirrow', choice: 'welcome' });
    const id = privateView(s, 'mirrow').alliances.find((a) => a.from === 'concord')!.id;
    act(s, 'mirrow', { type: 'allyReply', id, accept: true });
    const before = s.trust.mirrow.concord;
    act(s, 'concord', { type: 'seat', on: true }); act(s, 'mirrow', { type: 'seat', on: true });
    act(s, 'concord', { type: 'vote', choice: 'welcome' }); act(s, 'mirrow', { type: 'vote', choice: 'welcome' });
    const al = s.outcomes[0].alliances.find((a) => a.from === 'concord' && a.to === 'mirrow')!;
    expect(al.status).toBe('kept');
    expect(s.trust.mirrow.concord).toBeGreaterThan(before);
  });

  it('a broken pledge is exposed at the reveal', () => {
    const s = two();
    act(s, 'concord', { type: 'ally', target: 'mirrow', choice: 'welcome' });
    const id = privateView(s, 'mirrow').alliances.find((a) => a.from === 'concord')!.id;
    act(s, 'mirrow', { type: 'allyReply', id, accept: true });
    act(s, 'concord', { type: 'seat', on: true }); act(s, 'mirrow', { type: 'seat', on: true });
    act(s, 'concord', { type: 'vote', choice: 'intercept' }); act(s, 'mirrow', { type: 'vote', choice: 'welcome' });
    const al = s.outcomes[0].alliances.find((a) => a.from === 'concord' && a.to === 'mirrow')!;
    expect(al.status).toBe('broken');
    expect(al.breakers).toEqual(['concord']);
    expect(s.deeds.concord).toContain('broke a pledge');
    expect(s.trust.mirrow.concord).toBeLessThan(0);
  });

  it('AI envoys answer offers at once', () => {
    const s = two();
    act(s, 'concord', { type: 'ally', target: 'vanta', choice: 'intercept' });
    const a = privateView(s, 'concord').alliances.find((x) => x.to === 'vanta')!;
    expect(['sealed', 'declined']).toContain(a.status);
  });
});

describe('sabotage', () => {
  it('a tampered vote never arrives, witnesses see who did it, and the epilogue tells all', () => {
    const s = createGame([{ faction: 'concord', playerId: 'a', name: 'A' }, { faction: 'vanta', playerId: 'b', name: 'B' }, { faction: 'drift', playerId: 'c', name: 'C' }], 8);
    start(s);
    for (const f of ['concord', 'vanta', 'drift'] as FactionId[]) act(s, f, { type: 'ready' });
    expect(act(s, 'vanta', { type: 'tamper', target: 'concord' }, { areas: { drift: 'engineering', concord: 'bridge' } })).toBe(true);
    expect(act(s, 'vanta', { type: 'tamper', target: 'drift' })).toBe(false); // once per game
    expect(privateView(s, 'drift').intel[0]).toMatch(/Halloran/);
    expect(privateView(s, 'concord').intel).toHaveLength(0);
    for (const f of ['concord', 'vanta', 'drift'] as FactionId[]) act(s, f, { type: 'seat', on: true });
    act(s, 'concord', { type: 'vote', choice: 'welcome' });
    act(s, 'vanta', { type: 'vote', choice: 'identify' });
    act(s, 'drift', { type: 'vote', choice: 'identify' });
    const o = s.outcomes[0];
    expect(o.jammed).toContain('concord');
    expect(o.choices.concord).toBe(scenarioFor(1).fallback);
    while (s.phase.kind !== 'epilogue') {
      const ph = s.phase;
      for (const f of ['concord', 'vanta', 'drift'] as FactionId[]) {
        if (ph.kind === 'explore') act(s, f, { type: 'seat', on: true });
        else if (ph.kind === 'council') act(s, f, { type: 'vote', choice: scenarioFor(ph.era).options[0].id });
        else act(s, f, { type: 'ready' });
      }
    }
    expect(truths(s).join(' ')).toMatch(/Halloran opened the relay and silenced CONCORD/);
  });

  it('interception reveals an agenda privately', () => {
    const s = createGame([{ faction: 'halcyon', playerId: 'a', name: 'A' }], 2);
    start(s);
    act(s, 'halcyon', { type: 'ready' });
    act(s, 'halcyon', { type: 'intercept', target: 'mirrow' });
    expect(privateView(s, 'halcyon').intel[0]).toMatch(/Intercepted orders to Oru/);
  });
});

describe('council', () => {
  it('AI envoys speak when the session opens; players get two statements each', () => {
    const s = createGame([{ faction: 'concord', playerId: 'a', name: 'A' }], 3);
    start(s);
    act(s, 'concord', { type: 'ready' });
    act(s, 'concord', { type: 'seat', on: true });
    expect(s.statements.filter((x) => x.era === 1)).toHaveLength(4);
    expect(act(s, 'concord', { type: 'state', kind: 'back', option: 'welcome' })).toBe(true);
    expect(act(s, 'concord', { type: 'state', kind: 'distrust', target: 'vanta' })).toBe(true);
    expect(act(s, 'concord', { type: 'state', kind: 'plead' })).toBe(false);
  });

  it('every scenario has four options and a fallback among them', () => {
    for (const sc of SCENARIOS) {
      expect(sc.options).toHaveLength(4);
      expect(sc.options.map((o) => o.id)).toContain(sc.fallback);
    }
  });
});
