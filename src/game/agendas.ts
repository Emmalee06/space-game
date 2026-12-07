import type { FactionId, GameState } from './types';
import { FACTION_IDS } from './types';
import { rand } from './util';

/**
 * Secret agendas. At the start each power is quietly handed one: something
 * its government wants out of this decade and would rather nobody knew.
 * Agendas pull against each other, so the table is full of hidden intentions:
 * the envoy arguing hardest for mercy may be under orders to drain an ocean.
 * They are revealed in the epilogue, with whether each was achieved.
 */
export interface Agenda {
  id: string;
  title: string;
  /** What your government wants, in its own words. */
  brief: string;
  met: (s: GameState, f: FactionId) => boolean;
}

const kept = (s: GameState, f: FactionId) => s.outcomes.flatMap((o) => o.alliances).filter((a) => a.status === 'kept' && (a.from === f || a.to === f)).length;
const broke = (s: GameState, f: FactionId) => s.outcomes.flatMap((o) => o.alliances).some((a) => a.status === 'broken' && a.breakers?.includes(f));

export const AGENDAS: Record<string, Agenda> = {
  shelter: { id: 'shelter', title: 'Open the door', brief: 'The Sela must find a home among us. We were refugees once.', met: (s) => !!s.flags.selaSettled },
  border: { id: 'border', title: 'Close the door', brief: 'The Sela must not settle in our sky. Whatever it takes.', met: (s) => !s.flags.selaSettled },
  keys: { id: 'keys', title: 'Hold the sky', brief: 'When the decade ends, our power alone holds the Lattice keys.', met: (s, f) => s.lattice === 'held' && s.latticeHolder === f },
  commons: { id: 'commons', title: 'Share the sky', brief: 'The Lattice must end the decade shared by everyone, or held by nobody.', met: (s) => s.lattice === 'web' || s.lattice === 'kite' },
  blind: { id: 'blind', title: 'Blind the sky', brief: 'A sky that can aim will one day fire. Make sure the Lattice goes dark.', met: (s) => s.lattice === 'dark' },
  pumps: { id: 'pumps', title: 'Keep the lights on', brief: 'Our reactors need Mire\'s brine. Mire must be drilled.', met: (s) => !!s.flags.mireDrained },
  shallows: { id: 'shallows', title: 'Protect the shallows', brief: 'Mire\'s ocean must not be drained. It is older than all of us.', met: (s) => !s.flags.mireDrained },
  nobody: { id: 'nobody', title: 'No one dies', brief: 'Get through the decade without blood on anyone\'s hands.', met: (s) => s.harm === 0 },
  example: { id: 'example', title: 'Make an example', brief: 'Someone must be seen to pay. Make sure there is a strike before the decade ends.', met: (s) => !!(s.flags.selaFired || s.flags.foundryBurned) },
  friends: { id: 'friends', title: 'Friends in every port', brief: 'Make promises and keep them: at least two alliances honoured.', met: (s, f) => kept(s, f) >= 2 },
  knife: { id: 'knife', title: 'The knife in the dark', brief: 'Promise someone your vote, then break it. Let them learn what we are.', met: (s, f) => broke(s, f) },
};

/** Which agendas each government might hand its envoy (its nature, with a few surprises). */
const POOL: Record<FactionId, string[]> = {
  concord: ['shelter', 'commons', 'nobody', 'friends', 'keys', 'border'],
  mirrow: ['shallows', 'shelter', 'nobody', 'blind', 'friends', 'knife'],
  vanta: ['keys', 'example', 'border', 'pumps', 'knife'],
  halcyon: ['pumps', 'keys', 'friends', 'knife', 'commons'],
  drift: ['shelter', 'blind', 'shallows', 'commons', 'example'],
};

/** Deal agendas: from each power's pool, avoiding duplicates where possible. */
export function dealAgendas(s: { rng: number }): Record<FactionId, string> {
  const out = {} as Record<FactionId, string>;
  const taken = new Set<string>();
  for (const f of FACTION_IDS) {
    const free = POOL[f].filter((a) => !taken.has(a));
    const from = free.length ? free : POOL[f];
    const a = from[Math.floor(rand(s) * from.length)];
    out[f] = a; taken.add(a);
  }
  return out;
}
