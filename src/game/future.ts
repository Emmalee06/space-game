import { AGENDAS } from './agendas';
import { FACTIONS } from './factions';
import type { FactionId, GameState } from './types';
import { FACTION_IDS } from './types';

/**
 * The thousand-year jump. The shared fate of the system comes from what
 * everyone did together; each power's legacy comes from what it did alone;
 * and each envoy's secret agenda is finally revealed.
 */

export type SkyFate = 'web' | 'cage' | 'iron' | 'dark' | 'kite';

export interface Future {
  sky: SkyFate;
  mire: 'drained' | 'thriving' | 'closed';
  foundry: 'scar' | 'empire' | 'reserve';
  lunaGone: boolean;
  sela: 'home' | 'gone' | 'titan';
}

export interface Ending { id: string; title: string; epigraph: string }

export const ENDINGS: Record<string, Ending> = {
  ashfall: { id: 'ashfall', title: 'Ashfall', epigraph: 'There has not been a war in a thousand years. Everyone remembers why.' },
  iron: { id: 'iron', title: 'The Iron Peace', epigraph: 'Nobody has died in a war for nine centuries. Nobody has voted, either.' },
  cage: { id: 'cage', title: 'The Quiet Cage', epigraph: 'The peace held. The watchers never blinked. Neither did anyone else.' },
  dark: { id: 'dark', title: 'The Long Dark', epigraph: 'Nobody could aim at anybody. Nobody could find anybody, either.' },
  ledger: { id: 'ledger', title: 'The Ledger', epigraph: 'Peace became a contract. Every breath has a price, and every price is fair.' },
  choir: { id: 'choir', title: 'The Choir', epigraph: 'The ones you took in became the many. They sing about you. Mostly kindly.' },
  crowded: { id: 'crowded', title: 'The Crowded Sky', epigraph: 'Everyone has a key. Everyone has a gun. Every morning, everyone decides not to use it.' },
  caretaker: { id: 'caretaker', title: 'The Caretaker', epigraph: 'Nobody wanted the keys, so the machine kept them. It was kind. That was the problem.' },
};

export function computeFuture(s: GameState): Future {
  const sky: SkyFate = s.lattice === 'dark' ? 'dark' : s.lattice === 'web' ? 'web' : s.lattice === 'held' ? (s.latticeHolder === 'vanta' ? 'iron' : 'cage') : s.lattice === 'kite' ? 'kite' : 'web';
  return {
    sky,
    mire: s.flags.mireDrained ? 'drained' : s.flags.mireProtected || s.flags.sharedBrine ? 'thriving' : 'closed',
    foundry: s.flags.foundryBurned ? 'scar' : s.flags.mireDrained ? 'empire' : 'reserve',
    lunaGone: !!s.flags.lunaLost,
    sela: s.flags.selaSettled ? 'home' : s.flags.selaTitan ? 'titan' : 'gone',
  };
}

export function pickEnding(s: GameState, fu: Future): Ending {
  if (s.harm >= 5 || fu.lunaGone || s.flags.foundryBurned) return ENDINGS.ashfall;
  if (fu.sky === 'iron') return ENDINGS.iron;
  if (fu.mire === 'drained' && fu.foundry === 'empire') return ENDINGS.ledger;
  if (fu.sela === 'home' && fu.mire === 'thriving' && s.harm <= 1) return ENDINGS.choir;
  if (fu.sky === 'cage') return ENDINGS.cage;
  if (fu.sky === 'dark') return ENDINGS.dark;
  if (fu.sky === 'kite') return ENDINGS.caretaker;
  return ENDINGS.crowded;
}

/** Short lines describing the year 3300. */
export function vignettes(fu: Future): { scene: string; text: string }[] {
  const sky: Record<SkyFate, string> = {
    web: 'The Lattice is a commons. Children learn the constellations from its lights.',
    cage: 'The Lattice still watches every ship. It has forgotten who it was protecting.',
    iron: 'Vanta\'s sky. Nothing moves without permission. Nothing has burned in nine hundred years.',
    dark: 'The sky stayed dark. Ships steer by the stars again. Most worlds stopped visiting each other.',
    kite: 'KITE still runs the sky. It writes letters to people who have been dead for centuries.',
  };
  const mire = {
    drained: 'Mire is a salt flat. The Mirrow are a word in a museum. Admission is free on Tuesdays.',
    thriving: 'The Mirrow sing on forty worlds. Their seed-ships carry swamps between the stars.',
    closed: 'Mire kept its ocean and closed its doors. The Mirrow no longer sing to strangers.',
  };
  const foundry = {
    scar: 'The Foundry still glows. A thousand years, and the ground has not cooled.',
    empire: 'Halcyon owns the asteroid belt, three moons and, technically, the sun.',
    reserve: 'Halcyon went bankrupt in 2420. The Foundry is a nature reserve. The irony has been noted.',
  };
  const out = [{ scene: 'future', text: sky[fu.sky] }];
  if (fu.lunaGone) out.push({ scene: 'future', text: 'Luna is a ring of dust. Every child learns why.' });
  out.push({ scene: 'mire', text: mire[fu.mire] }, { scene: 'foundry', text: foundry[fu.foundry] });
  if (fu.sela === 'home') out.push({ scene: 'future', text: 'The Sela outnumber everyone now. They still leave a light on over Europa.' });
  return out;
}

export interface Reckoning {
  faction: FactionId;
  agenda: string;
  agendaTitle: string;
  agendaBrief: string;
  met: boolean;
  kept: number;
  broken: number;
  sabotaged: FactionId[];
  /** A rough sense of how it went for them (agenda 3, each kept pledge 1, each broken pledge -1). */
  score: number;
  legacy: string;
}

/** Each envoy's secret agenda, pledges and sabotage, laid bare. */
export function reckoning(s: GameState): Reckoning[] {
  const all = s.outcomes.flatMap((o) => o.alliances);
  return FACTION_IDS.map((f) => {
    const ag = AGENDAS[s.secret.agendas[f]];
    const met = ag ? ag.met(s, f) : false;
    const kept = all.filter((a) => a.status === 'kept' && (a.from === f || a.to === f)).length;
    const broken = all.filter((a) => a.status === 'broken' && a.breakers?.includes(f)).length;
    const sabotaged = s.secret.tamperLog.filter((t) => t.by === f).map((t) => t.target);
    const score = (met ? 3 : 0) + kept - (ag?.id === 'knife' ? 0 : broken);
    return { faction: f, agenda: ag?.id ?? '', agendaTitle: ag?.title ?? '?', agendaBrief: ag?.brief ?? '', met, kept, broken, sabotaged, score, legacy: legacy(s, f) };
  }).sort((a, b) => b.score - a.score);
}

/** How history remembers one power, from its own deeds. */
function legacy(s: GameState, f: FactionId): string {
  const d = new Set(s.deeds[f]);
  const name = FACTIONS[f].short;
  if (d.has('burned the Foundry')) return `${name} fired first at the Foundry. Its historians still argue whether it was courage.`;
  if (d.has('fired on refugees')) return `${name} fired on the Sela at Europa. The Sela have a word for that. It is also their word for winter.`;
  if (d.has('broke a pledge') && d.has('saboteur')) return `${name} broke its word and cut other people's wires. Treaties in 3300 still include a clause named after it.`;
  if (d.has('broke a pledge')) return `${name} broke its word in the council. Nobody remembers the vote. Everybody remembers that.`;
  if (d.has('drained Mire')) return `${name} helped drain Mire. It was, we are told, a very good price.`;
  if (d.has('held the keys')) return `${name} held the keys to the sky. Some say it never put them down.`;
  if (d.has('shut down the sky')) return `${name} turned out the lights to stop a war. Eleven ships never came home.`;
  if (d.has('welcomed the Sela')) return `${name} opened the door to strangers. It is the first thing Sela children learn about it.`;
  if (d.has('protected Mire')) return `${name} stood between Mire and the pumps. The Mirrow sing its name at every tide.`;
  if (d.has('shared the sky')) return `${name} gave away the keys. Half of history calls it naive. The other half is still alive.`;
  if (d.has('picked up the phone')) return `${name} picked up the phone when everyone else reached for the trigger.`;
  if (d.has('saboteur')) return `${name} was seen in the dark, cutting other people's wires.`;
  if (d.has('kept a pledge')) return `${name} kept its word. It is remembered as boring, which is a kind of compliment.`;
  if (d.has('fired wide')) return `${name} fired at the Foundry and missed. Everyone saw. Nobody forgot.`;
  return `${name}? The archives mention it. Briefly.`;
}

/** Things nobody knew until now. */
export function truths(s: GameState): string[] {
  const out: string[] = [];
  if (s.outcomes.some((o) => o.era === 4)) out.push(s.flags.launchWasWeapon
    ? 'The launch from the Foundry was a real warhead. Quill never knew. A mining crew fired it. They hadn\'t been paid in a year.'
    : 'The launch from the Foundry was a mining charge with a broken guidance chip. It was never aimed at anything.');
  for (const t of s.secret.tamperLog) out.push(`In the ${['', 'first', 'second', 'third', 'fourth'][t.era]} council, ${FACTIONS[t.by].envoyName} opened the relay and silenced ${FACTIONS[t.target].short}'s vote.`);
  return out;
}
