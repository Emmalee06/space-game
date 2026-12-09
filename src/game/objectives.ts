import type { DecisionId, FactionId, GameState, OptionId } from './types';
import { FACTION_IDS } from './types';
import { rand } from './util';

/**
 * Sealed orders. At the start each faction's government quietly hands its
 * envoy one objective. They pull against each other, so the table is full of
 * hidden intentions: the envoy arguing hardest for peace may be under orders
 * to make sure there is a reckoning. Nobody sees anyone else's until the end,
 * when each one met is worth +4 influence.
 */
export interface Objective {
  id: string;
  title: string;
  /** The government's words. */
  brief: string;
  /** The option this objective wants, where it is about one decision. */
  wants?: { decisions: DecisionId[]; option: OptionId };
  met: (s: GameState, f: FactionId) => boolean;
}

export const OBJECTIVE_BONUS = 4;

const kept = (s: GameState, f: FactionId) => s.outcomes.flatMap((o) => o.alliances).filter((a) => a.status === 'kept' && (a.from === f || a.to === f)).length;
const broke = (s: GameState, f: FactionId) => s.outcomes.some((o) => o.alliances.some((a) => a.status === 'broken' && a.breakers?.includes(f)));
/** Last public stance a faction took before a step's vote. */
export const lastStance = (s: GameState, f: FactionId, step: number) => [...s.stances].reverse().find((x) => x.by === f && x.step === step)?.option ?? null;

const want = (decisions: DecisionId[], option: OptionId) => ({ decisions, option });
const chose = (s: GameState, o: OptionId) => s.outcomes.some((x) => x.result === o);

export const OBJECTIVES: Record<string, Objective> = {
  welcome: { id: 'welcome', title: 'Open the door', brief: 'Humanity must accept the aliens. We will not be remembered as the ones who turned them away.', wants: want(['contact'], 'accept'), met: (s) => chose(s, 'accept') },
  border: { id: 'border', title: 'Close the door', brief: 'The aliens must be rejected. We do not let what we cannot understand into our home.', wants: want(['contact'], 'reject'), met: (s) => chose(s, 'reject') },
  equals: { id: 'equals', title: 'Equal under the law', brief: 'If the aliens come in, they must become our equals. Nothing less will hold.', wants: want(['rights'], 'equal'), met: (s) => chose(s, 'equal') },
  reins: { id: 'reins', title: 'Hold the reins', brief: 'If the aliens come in, humanity must stay in charge of them.', wants: want(['rights'], 'control'), met: (s) => chose(s, 'control') },
  treaty: { id: 'treaty', title: 'Draw the lines', brief: 'If the factions go out into space, they must go by agreement. We have no use for a war.', wants: want(['space'], 'cooperate'), met: (s) => chose(s, 'cooperate') },
  crown: { id: 'crown', title: 'Take the crown', brief: 'If the factions go out into space, let them compete. We intend to win.', wants: want(['space'], 'compete'), met: (s) => chose(s, 'compete') },
  justice: { id: 'justice', title: 'A reckoning', brief: 'If it ever comes to violence, somebody must be made to answer for it.', wants: want(['final1', 'final3'], 'punish'), met: (s) => chose(s, 'punish') },
  calm: { id: 'calm', title: 'No more blood', brief: 'If it ever comes to violence, keep the peace. Whatever it costs.', wants: want(['final1', 'final3'], 'peace'), met: (s) => chose(s, 'peace') },
  kingmaker: { id: 'kingmaker', title: 'Never lose a vote', brief: 'Be on the winning side of every decision the council makes.', met: (s, f) => s.outcomes.length > 1 && s.outcomes.every((o) => o.votes[f] === o.result) },
  heard: { id: 'heard', title: 'Be heard', brief: 'Say out loud what the council should do, and have it do exactly that, at least twice.', met: (s, f) => s.outcomes.filter((o) => lastStance(s, f, o.step) === o.result).length >= 2 },
  friends: { id: 'friends', title: 'Friends in every port', brief: 'Make promises and keep them: at least two pledges honoured.', met: (s, f) => kept(s, f) >= 2 },
  knife: { id: 'knife', title: 'The knife in the dark', brief: 'Promise someone your vote, then break that promise. Let them learn what we are.', met: (s, f) => broke(s, f) },
};

/** Which orders each government might send (its nature, with a few surprises). */
const POOL: Record<FactionId, string[]> = {
  concord: ['welcome', 'equals', 'treaty', 'calm', 'friends', 'kingmaker'],
  vanta: ['border', 'reins', 'crown', 'justice', 'knife', 'kingmaker'],
  halcyon: ['welcome', 'reins', 'treaty', 'crown', 'knife', 'heard'],
  freehold: ['border', 'crown', 'treaty', 'justice', 'friends', 'heard'],
  archive: ['welcome', 'equals', 'calm', 'justice', 'heard', 'friends'],
};

/** Deal objectives: from each faction's pool, avoiding duplicates where possible. */
export function dealObjectives(s: { rng: number }): Record<FactionId, string> {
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
