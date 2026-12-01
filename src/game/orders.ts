import { FACTIONS } from './factions';
import { NODE_DEF, controller, hasPresence, reachable } from './map';
import type { CommandResult, FactionId, GameState, NodeId, Order, OrderKind } from './types';
import { FACTION_IDS } from './types';
import { breakPact, deed, pacted, reputation, tension, trust } from './util';

/**
 * Orders: the grand-strategy layer. Every faction issues two orders in
 * secret; they resolve simultaneously in a fixed order (diplomacy → economy
 * → expansion → sabotage → strikes) so nobody gains by being faster.
 */
export interface OrderDef {
  kind: OrderKind;
  name: string;
  cost: number;
  target: 'node' | 'faction';
  hint: string;
}

export const ORDER_DEFS: Record<OrderKind, OrderDef> = {
  expand: { kind: 'expand', name: 'EXPAND', cost: 1, target: 'node', hint: 'Grow your influence on a world you can reach.' },
  fortify: { kind: 'fortify', name: 'FORTIFY', cost: 2, target: 'node', hint: 'Station a fleet. Strong, but everyone gets nervous.' },
  trade: { kind: 'trade', name: 'TRADE', cost: 0, target: 'faction', hint: 'Open trade with a power. Better if they trade back.' },
  pact: { kind: 'pact', name: 'PACT', cost: 0, target: 'faction', hint: 'Offer non-aggression. Only binds if they offer too.' },
  sabotage: { kind: 'sabotage', name: 'SABOTAGE', cost: 2, target: 'node', hint: 'Quietly erode everyone else\'s influence on a world.' },
  strike: { kind: 'strike', name: 'STRIKE', cost: 3, target: 'node', hint: 'Destroy every other fleet there. The world remembers.' },
};

export const ORDER_KINDS: OrderKind[] = ['expand', 'fortify', 'trade', 'pact', 'sabotage', 'strike'];

/** Why an order is invalid for this faction right now (null if fine). */
export function orderProblem(s: GameState, f: FactionId, o: Order, alreadyQueued: Order[] = []): string | null {
  const def = ORDER_DEFS[o.kind];
  const spent = alreadyQueued.reduce((a, q) => a + ORDER_DEFS[q.kind].cost, 0);
  if (s.factions[f].credits - spent < def.cost) return 'Not enough credits.';
  if (def.target === 'faction') {
    if (!o.target || o.target === f) return 'Choose another power.';
    if (o.kind === 'pact' && pacted(s, f, o.target)) return 'Already in a pact.';
    return null;
  }
  if (!o.node) return 'Choose a world.';
  const n = s.nodes[o.node];
  if (n.lost) return 'That world is gone.';
  if (!reachable(s.nodes, f).includes(o.node)) return 'Out of reach.';
  if (o.kind === 'fortify' && !hasPresence(n, f)) return 'Need a presence there first.';
  if (o.kind === 'strike') {
    const near = n.garrison[f] > 0 || n.links.some((l) => s.nodes[l].garrison[f] > 0) || s.latticeHolder === f;
    if (!near) return 'Need a fleet there or next door.';
    if (s.lattice === 'dark' && n.garrison[f] === 0) return 'The sky is dark. Your fleet must be there.';
    if (!FACTION_IDS.some((o2) => o2 !== f && n.garrison[o2] > 0)) return 'No enemy fleets there.';
  }
  return null;
}

/** Resolve every faction's orders simultaneously. */
export function resolveOrders(s: GameState, all: Record<FactionId, Order[]>, era: number): CommandResult {
  const log: CommandResult['log'] = [];
  const strikes: NodeId[] = [];
  const say = (faction: FactionId | null, text: string, tone: CommandResult['log'][number]['tone'] = 'neutral') => log.push({ faction, text, tone });
  const N = (f: FactionId) => FACTIONS[f].short;

  // Pay (invalid orders are dropped)
  const valid = {} as Record<FactionId, Order[]>;
  for (const f of FACTION_IDS) {
    valid[f] = [];
    for (const o of all[f] ?? []) {
      if (orderProblem(s, f, o, valid[f]) === null) valid[f].push(o);
    }
    for (const o of valid[f]) s.factions[f].credits -= ORDER_DEFS[o.kind].cost;
  }
  const by = (k: OrderKind) => FACTION_IDS.flatMap((f) => valid[f].filter((o) => o.kind === k).map((o) => ({ f, o })));

  // 1. Diplomacy: pacts bind only when mutual
  const pacts = by('pact');
  for (const { f, o } of pacts) {
    const t = o.target!;
    const mutual = pacts.some((p) => p.f === t && p.o.target === f);
    if (mutual && f < t && !pacted(s, f, t)) {
      s.pacts.push([f, t]);
      trust(s, f, t, 2, true);
      say(f, `${N(f)} and ${N(t)} sign a pact of non-aggression.`, 'good');
    } else if (!mutual) {
      trust(s, t, f, 1);
      say(f, `${N(f)} offers ${N(t)} a pact. No answer.`);
    }
  }

  // 2. Economy: trade
  const trades = by('trade');
  for (const { f, o } of trades) {
    const t = o.target!;
    const mutual = trades.some((p) => p.f === t && p.o.target === f);
    if (mutual) {
      if (f < t) {
        s.factions[f].credits += 3; s.factions[t].credits += 3; trust(s, f, t, 1, true);
        say(f, `${N(f)} and ${N(t)} open a trade corridor. Both profit.`, 'good');
      }
    } else {
      s.factions[f].credits += 1; s.factions[t].credits += 1; trust(s, t, f, 1);
      say(f, `${N(f)} sends traders to ${N(t)}.`);
    }
  }

  // 3. Expansion and fortification
  for (const { f, o } of by('expand')) {
    const n = s.nodes[o.node!];
    n.influence[f] = Math.min(12, n.influence[f] + 2);
    say(f, `${N(f)} expands into ${n.name}.`);
  }
  for (const { f, o } of by('fortify')) {
    const n = s.nodes[o.node!];
    n.garrison[f] += 1;
    tension(s, 1);
    for (const other of FACTION_IDS) if (other !== f && hasPresence(n, other)) trust(s, other, f, -1);
    say(f, `${N(f)} stations a fleet at ${n.name}.`, 'bad');
  }

  // 4. Sabotage: secret unless the sky can see
  for (const { f, o } of by('sabotage')) {
    const n = s.nodes[o.node!];
    const victims = FACTION_IDS.filter((x) => x !== f && n.influence[x] > 0);
    for (const v of victims) n.influence[v] = Math.max(0, n.influence[v] - 3);
    const seen = s.lattice === 'web' || (s.lattice === 'held' && s.latticeHolder !== f);
    if (seen) {
      for (const v of victims) { trust(s, v, f, -2); if (pacted(s, f, v)) { breakPact(s, f, v); deed(s, f, 'betrayed'); } }
      say(f, `${N(f)} was caught sabotaging ${n.name}.`, 'alarm');
      deed(s, f, 'saboteur');
    } else say(null, `Someone sabotaged ${n.name}. Nobody saw who.`, 'alarm');
  }

  // 5. Strikes
  for (const { f, o } of by('strike')) {
    const n = s.nodes[o.node!];
    const victims = FACTION_IDS.filter((x) => x !== f && (n.garrison[x] > 0 || n.influence[x] > 0));
    for (const v of victims) {
      n.garrison[v] = 0;
      n.influence[v] = Math.max(0, n.influence[v] - 4);
      trust(s, v, f, -3);
      if (pacted(s, f, v)) { breakPact(s, f, v); deed(s, f, 'betrayed'); reputation(s, f, -2); say(f, `${N(f)} broke its pact with ${N(v)}.`, 'alarm'); }
    }
    n.scarred = true;
    tension(s, 3);
    s.harm += 1;
    reputation(s, f, -1);
    deed(s, f, 'struck');
    strikes.push(n.id);
    say(f, `${N(f)} strikes ${n.name}. Fleets burn.`, 'alarm');
  }

  // Income: base + controlled worlds (scarred worlds yield half)
  for (const f of FACTION_IDS) {
    let inc = 2;
    for (const n of Object.values(s.nodes)) if (controller(n) === f) inc += n.scarred ? Math.floor(NODE_DEF[n.id].value / 2) : NODE_DEF[n.id].value;
    if (s.flags.mireDrained && (f === 'halcyon' || s.flags[`drill_${f}`])) inc += 1;
    if (s.flags.sharedBrine && s.flags[`share_${f}`]) inc += 1;
    if (s.lattice === 'dark') inc -= 1;
    s.factions[f].credits = Math.max(0, s.factions[f].credits + inc);
  }

  // Tension slowly cools if nobody armed up this round
  if (!by('fortify').length && !by('strike').length) tension(s, -1);

  if (!log.length) say(null, 'A quiet decade.', 'neutral');
  return { era, orders: valid, log, strikes };
}
