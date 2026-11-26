import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  canPerform,
  createNewGame,
  endTurn,
  FACTION_IDS,
  performAction,
  resolveDecision,
  type ActionContext,
  type GameState,
} from '../src/core';
import { nextRandom } from '../src/core/rng';

/**
 * A tiny random "playtester": the seed of the AI-agent playtesting the design
 * doc mentions. It plays whole games headless to catch crashes and broken
 * invariants. Later: strategy-specific bots (hawk, dove, erratic) and balance reports.
 */
function randomContext(s: GameState): ActionContext {
  const locs = Object.keys(s.locations);
  const rivals = FACTION_IDS.filter((f) => f !== s.playerFactionId);
  return {
    locationId: locs[Math.floor(nextRandom(s) * locs.length)],
    factionId: rivals[Math.floor(nextRandom(s) * rivals.length)],
    treatyId: s.treaties[0]?.id,
    clauses: ['equal_access', 'non_aggression'],
  };
}

function playRandomGame(seed: number, faction = FACTION_IDS[seed % 4]) {
  const s = createNewGame(faction, seed);
  let guard = 0;
  while (!s.gameOver && guard++ < 200) {
    while (s.pendingDecisions.length) resolveDecision(s, s.pendingDecisions[0].id, Math.floor(nextRandom(s) * 2));
    for (let i = 0; i < 6 && s.actionPoints > 0; i++) {
      const a = ACTIONS[Math.floor(nextRandom(s) * ACTIONS.length)];
      const ctx = randomContext(s);
      if (!canPerform(s, a.id, ctx)) performAction(s, a.id, ctx);
    }
    endTurn(s);
  }
  return s;
}

describe('simulation', () => {
  it('creates a valid new game', () => {
    const s = createNewGame('terran', 42);
    expect(Object.keys(s.locations).length).toBeGreaterThan(5);
    expect(s.treaties[0].name).toMatch(/Lunar Commons/);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s); // fully serialisable
  });

  it('is deterministic for a given seed', () => {
    const a = playRandomGame(7);
    const b = playRandomGame(7);
    expect(a.turn).toBe(b.turn);
    expect(a.news.map((n) => n.headline)).toEqual(b.news.map((n) => n.headline));
  });

  it('plays 40 random games to completion without breaking invariants', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = playRandomGame(seed);
      expect(s.gameOver).not.toBeNull();
      for (const v of Object.values(s.blocs)) expect(v).toBeGreaterThanOrEqual(0);
      expect(s.tension).toBeLessThanOrEqual(100);
      for (const l of Object.values(s.locations))
        for (const v of Object.values(l.influence)) expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('delayed consequences fire on later turns', () => {
    const s = createNewGame('martian', 3);
    const res = performAction(s, 'sabotage_satellites', { factionId: 'terran' });
    expect(res.ok).toBe(true);
    expect(res.pending.length).toBeGreaterThan(0);
    expect(s.factions.terran.satelliteNetwork).toBe(false);
    const before = s.scheduled.length;
    s.pendingDecisions = [];
    endTurn(s);
    expect(s.scheduled.length).toBeLessThan(before);
  });
});
