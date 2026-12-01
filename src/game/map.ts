import type { FactionId, MapNode, NodeId } from './types';
import { FACTION_IDS } from './types';

/** Static description of the system map (positions in the 480x270 viewport). */
export interface NodeDef {
  id: NodeId;
  name: string;
  x: number;
  y: number;
  links: NodeId[];
  /** Extra credits per round to whoever controls it. */
  value: number;
  blurb: string;
  start: Partial<Record<FactionId, number>>;
}

export const NODE_DEFS: NodeDef[] = [
  { id: 'terra', name: 'Terra', x: 92, y: 150, links: ['luna', 'vanta', 'ceres'], value: 1, blurb: 'Home of the Concord. Still the most crowded rock in the sky.', start: { concord: 6, vanta: 1, halcyon: 1 } },
  { id: 'luna', name: 'Luna', x: 132, y: 88, links: ['terra', 'ceres', 'vanta'], value: 1, blurb: 'The Lattice relay. Twelve thousand people. One very important antenna.', start: { concord: 3, vanta: 2, halcyon: 1 } },
  { id: 'vanta', name: 'Vanta Prime', x: 176, y: 206, links: ['terra', 'luna', 'foundry', 'ceres'], value: 1, blurb: 'A city the size of a planet. The lights never go off.', start: { vanta: 6, concord: 1 } },
  { id: 'foundry', name: 'The Foundry', x: 262, y: 226, links: ['vanta', 'ceres', 'titan'], value: 1, blurb: 'Halcyon\'s moon. Mines, smelters, and very small print.', start: { halcyon: 6, vanta: 1 } },
  { id: 'ceres', name: 'Ceres Exchange', x: 232, y: 130, links: ['terra', 'luna', 'vanta', 'foundry', 'mire', 'europa'], value: 2, blurb: 'Everybody trades here. Nobody owns it. Yet.', start: { concord: 2, halcyon: 2, vanta: 1, mirrow: 1, drift: 1 } },
  { id: 'mire', name: 'Mire', x: 308, y: 68, links: ['ceres', 'europa', 'titan'], value: 1, blurb: 'A swamp world with an ocean of brine. Every reactor in the system wants it.', start: { mirrow: 6, halcyon: 1 } },
  { id: 'europa', name: 'Europa', x: 330, y: 150, links: ['ceres', 'mire', 'deep'], value: 1, blurb: 'Ice, an ocean underneath, and ninety thousand nervous people.', start: { concord: 2, drift: 1, mirrow: 1 } },
  { id: 'deep', name: 'The Deep', x: 404, y: 112, links: ['europa', 'titan'], value: 1, blurb: 'The cloud-ocean of Jupiter, where the Drift have dreamed for a million years.', start: { drift: 7 } },
  { id: 'titan', name: 'Titan', x: 412, y: 212, links: ['deep', 'foundry', 'mire'], value: 1, blurb: 'Methane seas. Frontier towns. Nobody\'s, for now.', start: { drift: 1, halcyon: 1 } },
];

export const NODE_DEF: Record<NodeId, NodeDef> = Object.fromEntries(NODE_DEFS.map((n) => [n.id, n])) as Record<NodeId, NodeDef>;

export function buildNodes(): Record<NodeId, MapNode> {
  const out = {} as Record<NodeId, MapNode>;
  for (const d of NODE_DEFS) {
    const influence = {} as Record<FactionId, number>;
    const garrison = {} as Record<FactionId, number>;
    for (const f of FACTION_IDS) { influence[f] = d.start[f] ?? 0; garrison[f] = 0; }
    out[d.id] = { id: d.id, name: d.name, x: d.x, y: d.y, links: d.links, influence, garrison, scarred: false, lost: false };
  }
  // Every faction starts with a garrison at home.
  out.terra.garrison.concord = 2; out.mire.garrison.mirrow = 1; out.vanta.garrison.vanta = 3; out.foundry.garrison.halcyon = 2; out.deep.garrison.drift = 1;
  return out;
}

/** Strength = influence + 2 per ship. */
export const strength = (n: MapNode, f: FactionId) => (n.lost ? 0 : n.influence[f] + n.garrison[f] * 2);

/** Controlling faction: strictly strongest, by a margin of 2. */
export function controller(n: MapNode): FactionId | null {
  if (n.lost) return null;
  const s = FACTION_IDS.map((f) => [f, strength(n, f)] as const).sort((a, b) => b[1] - a[1]);
  return s[0][1] > 0 && s[0][1] - s[1][1] >= 2 ? s[0][0] : null;
}

export const hasPresence = (n: MapNode, f: FactionId) => !n.lost && (n.influence[f] > 0 || n.garrison[f] > 0);

/** Nodes a faction may act on: where it's present, or adjacent to presence. */
export function reachable(nodes: Record<NodeId, MapNode>, f: FactionId): NodeId[] {
  const out = new Set<NodeId>();
  for (const n of Object.values(nodes)) {
    if (!hasPresence(n, f)) continue;
    out.add(n.id);
    for (const l of n.links) if (!nodes[l].lost) out.add(l);
  }
  return [...out];
}
