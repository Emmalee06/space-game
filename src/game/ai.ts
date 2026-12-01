import { eventFor } from './events';
import { FACTIONS } from './factions';
import { NODE_DEF, controller, reachable, strength } from './map';
import { orderProblem } from './orders';
import type { FactionId, GameState, Order } from './types';
import { FACTION_IDS, ORDERS_PER_TURN } from './types';
import { pacted, rand } from './util';

/**
 * AI for empty seats. Utility-based with a dash of noise, driven by each
 * faction's personality. It plays the same rules as humans: no peeking at
 * hidden orders.
 */

export function aiEventChoice(s: GameState, f: FactionId): string {
  const p = FACTIONS[f].ai;
  const ev = eventFor(currentEra(s));
  const score: Record<string, number> = {};
  const n = () => rand(s) * 0.6;
  switch (ev.era) {
    case 1:
      score.welcome = p.care + p.openness * 0.5 + n();
      score.intercept = p.aggression * 1.3 + n();
      score.identify = 0.55 + n();
      score.ignore = 0.25 + (1 - p.openness) * 0.3 + n();
      break;
    case 2:
      score.claim = p.aggression * 0.9 + p.greed * 0.4 + n();
      score.share = p.openness * 0.9 + p.care * 0.2 + n();
      score.burn = p.care * 0.6 - p.aggression * 0.3 + n();
      score.abstain = 0.3 + n();
      break;
    case 3:
      score.drill = f === 'mirrow' ? -9 : p.greed * 1.1 + (f === 'halcyon' ? 1 : 0) - p.care * 0.5 + n();
      score.protect = f === 'mirrow' ? 3 : p.care + s.trust[f].mirrow * 0.15 + n();
      score.ask = p.openness * 0.7 + p.care * 0.3 + n();
      score.abstain = 0.3 + n();
      break;
    default:
      score.strike = p.aggression * 1.2 + s.tension * 0.06 - p.care * 0.3 + (f === 'halcyon' ? -9 : 0) + n();
      score.call = p.openness + (s.trust[f].halcyon > 0 ? 0.3 : 0) + (f === 'halcyon' ? 3 : 0) + n();
      score.wait = 0.4 + n();
      score.dark = p.care * 0.6 + n() - 0.2;
  }
  return Object.entries(score).sort((a, b) => b[1] - a[1])[0][0];
}

export function aiOrders(s: GameState, f: FactionId): Order[] {
  const p = FACTIONS[f].ai;
  const reach = reachable(s.nodes, f);
  const others = FACTION_IDS.filter((o) => o !== f);
  const cands: { o: Order; v: number }[] = [];
  const n = () => rand(s) * 0.8;

  for (const id of reach) {
    const node = s.nodes[id];
    const mine = strength(node, f);
    const best = Math.max(...others.map((o) => strength(node, o)));
    const ctrl = controller(node);
    const value = NODE_DEF[id].value;
    // Expand where it's close or valuable
    cands.push({ o: { kind: 'expand', node: id }, v: (ctrl === f ? 0.4 : 1.2) + value * 0.4 + (best - mine > 0 && best - mine < 6 ? 0.6 : 0) + p.greed * 0.3 + n() });
    // Fortify contested ground you hold a stake in
    if (mine > 0) cands.push({ o: { kind: 'fortify', node: id }, v: p.aggression * 1.2 + (best >= mine - 1 ? 0.6 : 0) + (id === FACTIONS[f].home ? 0.3 : 0) - s.tension * 0.05 + n() });
    // Sabotage a world a rival is about to take
    if (best > mine && ctrl !== f) cands.push({ o: { kind: 'sabotage', node: id }, v: p.aggression * 0.6 + (1 - p.care) * 0.4 - 0.4 + n() });
    // Strike: only aggressive powers, only when enemy fleets are there
    const enemyFleets = others.some((o) => node.garrison[o] > 0 && !pacted(s, f, o));
    if (enemyFleets) cands.push({ o: { kind: 'strike', node: id }, v: p.aggression * 1.5 + s.tension * 0.05 - p.care - 0.6 + n() });
  }
  for (const o of others) {
    const t = s.trust[f][o];
    cands.push({ o: { kind: 'trade', target: o }, v: 0.6 + p.greed * 0.6 + t * 0.15 + n() });
    if (!pacted(s, f, o)) cands.push({ o: { kind: 'pact', target: o }, v: 0.3 + p.care * 0.5 + t * 0.2 + (s.tension > 5 ? 0.4 : 0) + n() });
  }
  cands.sort((a, b) => b.v - a.v);
  const out: Order[] = [];
  for (const c of cands) {
    if (out.length >= ORDERS_PER_TURN) break;
    if (out.some((o) => o.kind === c.o.kind && o.node === c.o.node && o.target === c.o.target)) continue;
    if (orderProblem(s, f, c.o, out) === null) out.push(c.o);
  }
  return out;
}

export function currentEra(s: GameState): number {
  return 'era' in s.phase ? s.phase.era : 1;
}

