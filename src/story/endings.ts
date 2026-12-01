import { launchIsWeapon } from './script';
import type { Civ, StoryState } from './types';

/**
 * The thousand-year jump. Converts the four decisions into the shape of the
 * system in the year 3291: which worlds survived, who owns the sky, and how
 * each civilisation remembers you. No ending is "good". Each one gets
 * something right and pays for it.
 */

export type LatticeFate = 'web' | 'cage' | 'vanta' | 'dark';
export type MireFate = 'thriving' | 'drained' | 'empty' | 'closed';
export type FoundryFate = 'scar' | 'empire' | 'reserve';

export interface Future {
  lattice: LatticeFate;
  mire: MireFate;
  foundry: FoundryFate;
  lunaGone: boolean;
}

export interface Ending {
  id: string;
  title: string;
  epigraph: string;
}

export const ENDINGS: Record<string, Ending> = {
  ashfall: { id: 'ashfall', title: 'Ashfall', epigraph: 'There has not been a war in a thousand years. Everyone remembers why.' },
  iron: { id: 'iron', title: 'The Iron Peace', epigraph: 'No one has died in a war for nine centuries. No one has voted, either.' },
  cage: { id: 'cage', title: 'The Quiet Cage', epigraph: 'The peace held. The watchers never blinked. Neither did anyone else.' },
  dark: { id: 'dark', title: 'The Long Dark', epigraph: 'Nobody could aim at anybody. Nobody could find anybody, either.' },
  ledger: { id: 'ledger', title: 'The Ledger', epigraph: 'Peace became a contract. Every breath has a price, and every price is fair.' },
  choir: { id: 'choir', title: 'The Choir', epigraph: 'Humanity is a minority in the sky it built. The new majority sings about you. Mostly kindly.' },
  crowded: { id: 'crowded', title: 'The Crowded Sky', epigraph: 'Everyone has a key. Everyone has a gun. Every morning, everyone decides not to use it.' },
};

export function computeFuture(s: StoryState): Future {
  const f = s.flags;
  const lattice: LatticeFate = f.skyShut || f.keysBurned ? 'dark' : f.keysVanta ? 'vanta' : f.keysKept ? 'cage' : 'web';
  const mire: MireFate = f.mireSold || f.mireTaken ? 'drained'
    : f.firedOnMirrow && !f.mireProtected ? 'empty'
    : f.mireProtected || f.mireShared ? 'thriving' : 'closed';
  const foundry: FoundryFate = f.struck || f.vantaStruck ? 'scar' : s.trust.halcyon >= 2 ? 'empire' : 'reserve';
  return { lattice, mire, foundry, lunaGone: !!f.lunaLost };
}

export function pickEnding(s: StoryState, fu: Future): Ending {
  if (s.flags.struck || s.flags.lunaLost) return ENDINGS.ashfall;
  if (fu.lattice === 'vanta' || s.flags.vantaStruck) return ENDINGS.iron;
  if (fu.mire === 'drained' && fu.foundry === 'empire') return ENDINGS.ledger;
  if (fu.mire === 'thriving' && s.trust.mirrow >= 4) return ENDINGS.choir;
  if (fu.lattice === 'cage') return ENDINGS.cage;
  if (fu.lattice === 'dark') return ENDINGS.dark;
  if (fu.mire === 'thriving') return ENDINGS.choir;
  return ENDINGS.crowded;
}

/** Short lines describing the future, shown over the future scenes. */
export function vignettes(fu: Future): { scene: 'future' | 'mire' | 'world:foundry'; lines: string[] }[] {
  const sky: Record<LatticeFate, string> = {
    web: 'The Lattice is a commons. Children learn the constellations from its lights.',
    cage: 'The Lattice still watches every ship. It has forgotten who it was protecting.',
    vanta: 'Vanta\'s sky. Nothing moves without permission. Nothing has burned in nine hundred years.',
    dark: 'The sky stayed dark. Ships learned to steer by the stars again. Most worlds stopped visiting each other.',
  };
  const mire: Record<MireFate, string> = {
    thriving: 'The Mirrow sing on forty worlds. Their seed-ships carry swamps between the stars.',
    drained: 'Mire is a salt flat. The Mirrow are a word in a Halcyon museum. Admission is free on Tuesdays.',
    empty: 'The Mirrow left Mire. No one knows where they went. Some nights, Europa hears singing.',
    closed: 'Mire kept its ocean and closed its doors. The Mirrow no longer sing to strangers.',
  };
  const foundry: Record<FoundryFate, string> = {
    scar: 'The Foundry still glows. A thousand years, and the ground has not cooled.',
    empire: 'Halcyon owns the asteroid belt, three moons and, technically, the sun.',
    reserve: 'Halcyon went bankrupt in 2420. The Foundry is a nature reserve now. The irony has been noted.',
  };
  return [
    { scene: 'future', lines: [sky[fu.lattice], ...(fu.lunaGone ? ['Luna is a ring of dust. Every child learns why.'] : [])] },
    { scene: 'mire', lines: [mire[fu.mire]] },
    { scene: 'world:foundry', lines: [foundry[fu.foundry]] },
  ];
}

/**
 * How each civilisation's historians remember the Warden. The same four
 * decisions, read through three ideologies.
 */
export function chronicle(s: StoryState): Record<Civ, string> {
  const f = s.flags;
  const first = (pairs: [boolean | undefined, string][], fallback: string) => pairs.find(([c]) => c)?.[1] ?? fallback;
  return {
    mirrow: first([
      [f.firedOnMirrow, 'The Warden fired on our seed-ships at the cold moon. We still name storms after them.'],
      [f.mireSold, 'The Warden sold our ocean in a single afternoon. It was, we are told, a very good price.'],
      [f.mireTaken, 'The Warden took our water with their own hands. At least they did not send someone else.'],
      [f.mireProtected, 'The Warden stood between our water and the drinkers. We sing their name at every turning tide.'],
      [f.mireShared, 'The Warden asked us. We remember the asking more than anything that came after.'],
      [f.welcomed, 'The Warden opened the cold moon to strangers. It is the first thing our children learn about humans.'],
    ], 'A Warden? We do not remember a Warden.'),
    vanta: first([
      [f.struck, 'The Warden struck first. Our academies still argue about whether it was courage.'],
      [f.keysVanta, 'The Warden understood strength, briefly, and handed it to those who could hold it.'],
      [f.keysBurned || f.skyShut, 'The Warden blinded the sky. A sentimental act in an age that could not afford one.'],
      [f.keysShared, 'The Warden armed every faction at once and called it trust.'],
      [f.firedOnMirrow, 'The Warden showed promise at Europa. Then they lost their nerve.'],
    ], 'An administrator. Our records are incomplete.'),
    halcyon: first([
      [f.struck || f.vantaStruck, 'Asset loss, Foundry: total. Responsible party is listed as "Warden" and "Weather".'],
      [f.called && s.trust.halcyon >= 0, 'Note in file: the Warden called. Profits improved. Nobody can explain the connection.'],
      [f.mireSold, 'The Warden was an excellent partner. Our museum on Mire is named after them.'],
      [f.mireTaken, 'The Warden nationalised Mire\'s brine. Our lawsuit is in its ninth century.'],
      [f.mireProtected, 'The Warden chose frogs over the economy. The economy survived. So did the frogs. We are still annoyed.'],
    ], 'The Warden\'s term is recorded in Appendix Q. Appendix Q has been archived.'),
  };
}

/** Things the player never found out, revealed at the very end. */
export function truths(s: StoryState): string[] {
  const out: string[] = [];
  if (s.picks.launch) out.push(launchIsWeapon(s)
    ? 'The launch from the Foundry was a real warhead. Quill never knew. It was fired by a mining crew that hadn\'t been paid in a year.'
    : 'The launch from the Foundry was a mining charge with a broken guidance chip. It was never aimed at anything.');
  if (s.flags.firedOnMirrow) out.push('The ship destroyed at Europa carried the Mirrow\'s oldest seed-bank.');
  else if (s.flags.vantaEuropa) out.push('Vanta kept the Mirrow fleet in "holding orbit" for eleven years.');
  return out;
}
