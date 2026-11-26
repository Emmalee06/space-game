import type { LeadershipStyle } from './turn';
import { player, totalInfluence } from './state';
import type { Character, CoupType, GameState } from './types';

/**
 * NarrativeProvider: the seam where AI plugs in (design doc "Elysium AI pipeline").
 *
 *   PLAYER ACTION -> AI INTERPRETATION -> SIMULATION ENGINE -> GENERATED CONSEQUENCES
 *
 * The simulation decides WHAT happens (Effects). The narrator only decides how
 * it's TOLD: character dialogue, news copy, the ending chronicle. v1 uses
 * templates. A future LlmNarrator can implement the same interface (async,
 * with these templates as the offline fallback) and receive the character's
 * memories + traits as context, so characters genuinely "remember everything".
 */
export interface NarrativeProvider {
  characterLine(s: GameState, c: Character): string;
  coupSummary(s: GameState, type: CoupType, instigator: Character | null): string;
  ending(s: GameState, style: LeadershipStyle): { title: string; summary: string };
}

export const templateNarrator: NarrativeProvider = {
  characterLine(s, c) {
    const last = [...c.memories].reverse().find((m) => m.text);
    const mem = last ? ` I remember: ${last.text.charAt(0).toLowerCase()}${last.text.slice(1)}` : '';
    if (c.factionId !== s.playerFactionId) {
      if (c.opinion > 40) return `"Between us, I trust you more than my own council.${mem}"`;
      if (c.opinion > 10) return `"Our peoples could do great things together.${mem}"`;
      if (c.opinion > -20) return `"We are watching what you do, not what you say."`;
      if (c.opinion > -60) return `"Don't mistake my patience for weakness.${mem}"`;
      return `"One day, there will be a reckoning.${mem}"`;
    }
    if (c.plot > 50 && c.traits.honesty < 0.5) return `"Of course I'm loyal. Why would you ask?"`;
    const demands: Record<string, string> = {
      military: s.blocs.military < 40 ? 'The fleet thinks you are weak. So do our enemies.' : 'The fleet stands ready. Use it wisely.',
      citizens: s.blocs.citizens < 40 ? 'People are scared. Ration queues are getting longer.' : 'The people are calm, for now.',
      corporations: s.blocs.corporations < 40 ? 'The boards are restless. Profits are down.' : 'The markets like stability. Give them more.',
      scientists: s.blocs.scientists < 40 ? 'My people are being turned into weapons engineers. They will leave.' : 'The labs are humming. Let us work.',
    };
    if (c.bloc) return `"${demands[c.bloc]}${c.opinion < -20 && mem ? mem : ''}"`;
    if (c.role === 'spymaster') return `"Everyone has secrets. Currently tracking ${s.secrets.length > 2 ? 'many' : 'a few'} of theirs."`;
    if (c.role === 'governor') return c.opinion < 0 ? `"The colonies feel forgotten, and someone is paying them to remember it."` : `"The colonies are loyal. Mostly."`;
    return `"..."`;
  },

  coupSummary(s, type, who) {
    const name = player(s).name;
    const by = who ? `${who.name}, your own ${who.title},` : 'Your own people';
    const lines: Record<CoupType, string> = {
      'Military coup': `${by} ordered the fleet to seize the capital. The ${name} is under military rule.`,
      "People's revolution": `${by} led millions into the corridors. The habitats chose a new leader without you.`,
      'Corporate takeover': `${by} called in the debts. The boardrooms now run the ${name} directly.`,
      'Colony uprising': `${by} declared the colonies independent. The ${name} fractured overnight.`,
    };
    return `${lines[type]} You governed for ${s.turn - 1} year${s.turn - 1 === 1 ? '' : 's'}. You weren't just fighting other factions. You were fighting the consequences of your own leadership.`;
  },

  ending(s, style) {
    const ruined = Object.values(s.locations).filter((l) => l.habitability !== 'thriving').length;
    const influence = totalInfluence(s, s.playerFactionId);
    const titles: Record<LeadershipStyle, string> = {
      Hawk: 'The Iron Sovereign',
      Dove: 'The Gentle Steward',
      Erratic: 'The Storm',
      Pragmatist: 'The Architect of Balance',
    };
    const scar = ruined ? ` ${ruined} world(s) bear permanent scars from your era.` : ' Not one world burned on your watch.';
    return {
      title: titles[style],
      summary: `You completed your term. History remembers you as "${titles[style]}". ` +
        `Your faction ended with ${influence} total influence across the System.${scar}`,
    };
  },
};

/** Swap this binding to change narrators globally. */
export let narrator: NarrativeProvider = templateNarrator;
export function setNarrator(n: NarrativeProvider) {
  narrator = n;
}
