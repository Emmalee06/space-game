/**
 * The four playable characters, taken from the character sheet.
 * Stats come from the sheet's "Character stats" chart (1–5 bars).
 * Every ability here has a mechanical effect implemented in sim/rules.ts.
 */

export type CharId = 'vera' | 'milo' | 'sol' | 'nix';
export const CHAR_IDS: CharId[] = ['vera', 'milo', 'sol', 'nix'];

export type AbilityId =
  | 'overpower' | 'shield' | 'intimidate'
  | 'hack' | 'invent' | 'repair'
  | 'befriend' | 'unite' | 'negotiate'
  | 'disguise' | 'sabotage' | 'manipulate';

/** How the ability is used in play. */
export type AbilityUse =
  | 'console' // used at a sector console (key)
  | 'self' // instant, on yourself or a nearby ally (key)
  | 'door' // at a locked door or terminal (key)
  | 'bench' // at the engineering workbench (key)
  | 'dialogue' // shows up as an option when talking to NPCs
  | 'passive'; // always on

export interface AbilityDef {
  id: AbilityId;
  name: string;
  /** Text from the character sheet. */
  sheet: string;
  /** What it does in this build, shown in the HUD tooltip. */
  howTo: string;
  use: AbilityUse;
  cooldown: number; // seconds, 0 = none
}

export const ABILITIES: Record<AbilityId, AbilityDef> = {
  overpower: { id: 'overpower', name: 'Overpower', sheet: 'Challenge another player for control of a location.', howTo: "At a sector console someone else holds: take it instantly. Raises tension and costs civilian support.", use: 'console', cooldown: 25 },
  shield: { id: 'shield', name: 'Shield', sheet: 'Protect herself or an ally.', howTo: 'You and the nearest ally become untouchable for 20s: no sabotage, no takeovers.', use: 'self', cooldown: 35 },
  intimidate: { id: 'intimidate', name: 'Intimidate', sheet: 'Pressure NPCs into cooperating.', howTo: 'Extra dialogue option. NPCs tell you what they know, but like you less.', use: 'dialogue', cooldown: 0 },
  hack: { id: 'hack', name: 'Hack', sheet: 'Unlock restricted areas and access information.', howTo: 'Open the Restricted Archive. Extra options at terminals and with some NPCs.', use: 'door', cooldown: 0 },
  invent: { id: 'invent', name: 'Invent', sheet: 'Build technology that generates additional resources.', howTo: 'At the Engineering workbench: build a booster. Your sectors earn +50% Control.', use: 'bench', cooldown: 0 },
  repair: { id: 'repair', name: 'Repair', sheet: 'Restore damaged infrastructure.', howTo: 'Fix sabotaged consoles and failing systems in a moment. Others take much longer.', use: 'console', cooldown: 0 },
  befriend: { id: 'befriend', name: 'Befriend', sheet: 'Gain additional influence through NPC relationships.', howTo: 'Extra dialogue option. NPCs warm to you, and civilian support turns into Control at the end.', use: 'dialogue', cooldown: 0 },
  unite: { id: 'unite', name: 'Unite', sheet: 'Increase rewards when cooperating with other players.', howTo: 'Passive. You and your allies earn +25% Control, and alliances you join start with a bonus.', use: 'passive', cooldown: 0 },
  negotiate: { id: 'negotiate', name: 'Negotiate', sheet: 'Unlock exclusive diplomatic options.', howTo: 'Extra dialogue options, and an extra choice on every council ballot.', use: 'dialogue', cooldown: 0 },
  disguise: { id: 'disguise', name: 'Disguise', sheet: 'Conceal identity during certain actions.', howTo: 'For 20s you look like anonymous crew. Logs and witnesses record "???".', use: 'self', cooldown: 40 },
  sabotage: { id: 'sabotage', name: 'Sabotage', sheet: "Temporarily weaken another player's control.", howTo: "At a console someone else holds: it stops paying out for 30s. Raises tension. Can be traced.", use: 'console', cooldown: 15 },
  manipulate: { id: 'manipulate', name: 'Manipulate', sheet: 'Mislead NPCs or conceal information from rivals.', howTo: 'Extra dialogue options: bury intel before others hear it, or plant a false name in the security log.', use: 'dialogue', cooldown: 0 },
};

export interface Stats { str: number; int: number; cha: number; dec: number }

export type Scenario = 'military' | 'technology' | 'resource' | 'peace' | 'scandal' | 'civilian';
export type Level = 'high' | 'medium' | 'low';
export const LEVEL_MULT: Record<Level, number> = { high: 1.5, medium: 1, low: 0.6 };

export interface CharDef {
  id: CharId;
  name: string;
  title: string;
  /** Accent colour used for name tags, HUD and claims. */
  color: string;
  colorHi: string;
  appearance: string;
  personality: string;
  stats: Stats;
  abilities: [AbilityId, AbilityId, AbilityId];
  advantage: string;
  weakness: string;
  /** "Advantages in different scenarios" table from the sheet. */
  scenario: Record<Scenario, Level>;
}

export const CHARACTERS: Record<CharId, CharDef> = {
  vera: {
    id: 'vera', name: 'Vera', title: 'The Fighter', color: '#e8605a', colorHi: '#ffb0a8',
    appearance: 'Short white hair, oversized mechanical weapon attached to one arm, heavy boots and a red jacket.',
    personality: 'Competitive, fearless, straightforward.',
    stats: { str: 5, int: 2, cha: 2, dec: 2 },
    abilities: ['overpower', 'shield', 'intimidate'],
    advantage: 'Military conflicts, territorial disputes and rescue missions.',
    weakness: 'Aggressive actions can damage relationships and civilian support.',
    scenario: { military: 'high', technology: 'low', resource: 'medium', peace: 'low', scandal: 'low', civilian: 'high' },
  },
  milo: {
    id: 'milo', name: 'Milo', title: 'The Smart One', color: '#6c9ce0', colorHi: '#c0dcff',
    appearance: 'Messy orange hair, oversized goggles and two giant robotic hands floating behind him.',
    personality: 'Curious, inventive, slightly awkward.',
    stats: { str: 2, int: 5, cha: 3, dec: 2 },
    abilities: ['hack', 'invent', 'repair'],
    advantage: 'Technical emergencies, scientific discoveries and resource shortages.',
    weakness: 'Vulnerable to direct confrontation and sabotage.',
    scenario: { military: 'low', technology: 'high', resource: 'high', peace: 'medium', scandal: 'medium', civilian: 'high' },
  },
  sol: {
    id: 'sol', name: 'Sol', title: 'The Friendly One', color: '#6cc8a0', colorHi: '#c8f8dc',
    appearance: 'Oversized colourful coat, mechanical halo and three small floating companion robots with different expressions.',
    personality: 'Approachable, optimistic, persuasive.',
    stats: { str: 2, int: 3, cha: 5, dec: 1 },
    abilities: ['befriend', 'unite', 'negotiate'],
    advantage: 'Political negotiations, civilian crises and alliance building.',
    weakness: 'Relies on relationships and can be exploited by dishonest players.',
    scenario: { military: 'medium', technology: 'low', resource: 'medium', peace: 'high', scandal: 'medium', civilian: 'high' },
  },
  nix: {
    id: 'nix', name: 'Nix', title: 'The Deceptive One', color: '#a07ce0', colorHi: '#dcc8ff',
    appearance: 'Long black coat, mechanical eye and several floating masks that change expressions. The shadow occasionally moves independently.',
    personality: 'Clever, unpredictable, sarcastic.',
    stats: { str: 2, int: 4, cha: 1, dec: 5 },
    abilities: ['disguise', 'sabotage', 'manipulate'],
    advantage: 'Political scandals, secret negotiations and conflicts between alliances.',
    weakness: 'If exposed, loses trust and influence.',
    scenario: { military: 'medium', technology: 'medium', resource: 'medium', peace: 'high', scandal: 'high', civilian: 'low' },
  },
};

// ---------------------------------------------------------------------------
// Combined powers ("Players can unlock exclusive actions by teaming up.")
// ---------------------------------------------------------------------------

export type ComboId = 'war_machine' | 'peacekeepers' | 'inside_job' | 'innovation_pact' | 'ghost_network' | 'double_deal';

export interface ComboDef {
  id: ComboId;
  pair: [CharId, CharId];
  name: string;
  sheet: string;
  effect: string;
  /** Whether the activation is announced to everyone. */
  secret: boolean;
}

export const COMBOS: Record<ComboId, ComboDef> = {
  war_machine: { id: 'war_machine', pair: ['vera', 'milo'], name: 'War Machine', sheet: 'Develop and protect advanced infrastructure.', effect: "Both of you: your sectors are fortified for 60s and can't be taken or sabotaged. +10 Control each.", secret: false },
  peacekeepers: { id: 'peacekeepers', pair: ['vera', 'sol'], name: 'Peacekeepers', sheet: 'Protect colonies and gain civilian support.', effect: 'Tension −20. Every NPC likes you both a little more. +8 Control each.', secret: false },
  inside_job: { id: 'inside_job', pair: ['vera', 'nix'], name: 'Inside Job', sheet: "Secretly undermine a rival's political control.", effect: 'The leading rival quietly loses their strongest sector. Nobody is told who did it.', secret: true },
  innovation_pact: { id: 'innovation_pact', pair: ['milo', 'sol'], name: 'Innovation Pact', sheet: 'Develop technology that benefits multiple colonies.', effect: 'Every player +6 Control, you two +12 each. Tension −10.', secret: false },
  ghost_network: { id: 'ghost_network', pair: ['milo', 'nix'], name: 'Ghost Network', sheet: 'Access restricted information and conceal operations.', effect: "You both learn every player's secret agenda, and your actions stay out of the logs for 60s.", secret: true },
  double_deal: { id: 'double_deal', pair: ['sol', 'nix'], name: 'Double Deal', sheet: 'Negotiate public agreements while pursuing private interests.', effect: 'Publicly: tension −15. Privately: your council votes count double next session.', secret: false },
};

export function comboFor(a: CharId, b: CharId): ComboDef | null {
  return Object.values(COMBOS).find((c) => (c.pair[0] === a && c.pair[1] === b) || (c.pair[0] === b && c.pair[1] === a)) ?? null;
}
