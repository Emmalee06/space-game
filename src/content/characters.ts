/**
 * The four official playable characters. Names, genders, personalities,
 * appearances and abilities here are the source of truth for the whole game.
 * Every ability has a mechanical effect implemented in sim/rules.ts.
 */

export type CharId = 'vera' | 'mimi' | 'juno' | 'nix';
export const CHAR_IDS: CharId[] = ['vera', 'mimi', 'juno', 'nix'];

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
  /** What it does in this build (journal). */
  howTo: string;
  use: AbilityUse;
  cooldown: number; // seconds, 0 = none
}

export const ABILITIES: Record<AbilityId, AbilityDef> = {
  overpower: { id: 'overpower', name: 'Overpower', sheet: 'Challenge another player for control of a location.', howTo: 'At a console someone else holds: take it on the spot. Raises tension and costs you civilian support.', use: 'console', cooldown: 25 },
  shield: { id: 'shield', name: 'Shield', sheet: 'Protect herself or an ally.', howTo: 'You and the nearest player are protected for 20s: no takeovers, and schemes against you fail.', use: 'self', cooldown: 30 },
  intimidate: { id: 'intimidate', name: 'Intimidate', sheet: 'Pressure NPCs into cooperating.', howTo: 'Extra dialogue options. People tell you things and get out of your way, but they like you less.', use: 'dialogue', cooldown: 0 },
  hack: { id: 'hack', name: 'Hack', sheet: 'Unlock restricted areas and access information.', howTo: 'Open locked doors, unmask "???" in the camera log, and extra options at terminals and with some people.', use: 'door', cooldown: 0 },
  invent: { id: 'invent', name: 'Invent', sheet: 'Build technology that generates additional resources.', howTo: 'Workbench: build a booster (your sectors earn +50%). Research projects finish much faster for you.', use: 'bench', cooldown: 0 },
  repair: { id: 'repair', name: 'Repair', sheet: 'Restore damaged infrastructure.', howTo: 'Fix sabotaged consoles, failed projects and the pump in a moment. Others take much longer.', use: 'console', cooldown: 0 },
  befriend: { id: 'befriend', name: 'Befriend', sheet: 'Gain additional influence through NPC relationships.', howTo: 'Extra dialogue options. People warm to you faster, and friends tell you when they see someone scheming.', use: 'dialogue', cooldown: 0 },
  unite: { id: 'unite', name: 'Unite', sheet: 'Increase rewards when cooperating with other players.', howTo: 'Passive. You and your allies earn +25% Influence, and team-ups with you pay more.', use: 'passive', cooldown: 0 },
  negotiate: { id: 'negotiate', name: 'Negotiate', sheet: 'Unlock exclusive diplomatic options.', howTo: 'Extra dialogue options, and an extra choice on every council ballot.', use: 'dialogue', cooldown: 0 },
  disguise: { id: 'disguise', name: 'Disguise', sheet: 'Conceal his identity during certain actions.', howTo: 'For 20s you look like anonymous crew. Cameras and witnesses record "???".', use: 'self', cooldown: 35 },
  sabotage: { id: 'sabotage', name: 'Sabotage', sheet: "Temporarily weaken another player's control.", howTo: "At a console someone else holds: it stops paying out. Doesn't use up one of your schemes.", use: 'console', cooldown: 20 },
  manipulate: { id: 'manipulate', name: 'Manipulate', sheet: 'Mislead NPCs or conceal information from rivals.', howTo: 'Extra dialogue options: bury what someone was about to learn, or change a name in the security log.', use: 'dialogue', cooldown: 0 },
};

export interface Stats { str: number; int: number; cha: number; dec: number }

export type Scenario = 'military' | 'technology' | 'resource' | 'peace' | 'scandal' | 'civilian';
export type Level = 'high' | 'medium' | 'low';
export const LEVEL_MULT: Record<Level, number> = { high: 1.3, medium: 1, low: 0.7 };
/** How much an action costs at each level (cheaper when you're good at it). */
export const LEVEL_COST: Record<Level, number> = { high: 0.6, medium: 1, low: 1.4 };

export interface CharDef {
  id: CharId;
  name: string;
  title: string;
  gender: 'female' | 'male';
  /** he / she, for generated text. */
  they: string; them: string; their: string;
  color: string;
  colorHi: string;
  appearance: string;
  personality: string;
  stats: Stats;
  abilities: [AbilityId, AbilityId, AbilityId];
  advantage: string;
  weakness: string;
  /** Public faction goal: everyone can see it. */
  faction: string;
  /** Advantages by scenario (the official table). */
  scenario: Record<Scenario, Level>;
}

export const CHARACTERS: Record<CharId, CharDef> = {
  vera: {
    id: 'vera', name: 'Vera', title: 'The Fighter', gender: 'female', they: 'she', them: 'her', their: 'her', color: '#e8605a', colorHi: '#ffb0a8',
    appearance: 'Short white hair, an oversized mechanical weapon on one arm, a red military jacket and heavy boots.',
    personality: 'Competitive, fearless, straightforward.',
    stats: { str: 5, int: 2, cha: 2, dec: 2 },
    abilities: ['overpower', 'shield', 'intimidate'],
    advantage: 'Military conflicts, territorial disputes, protection and rescue missions.',
    weakness: 'Aggressive actions can damage relationships and civilian support.',
    faction: 'Maintain security: hold the Defence Grid or the Outer Lanes when each council meets.',
    scenario: { military: 'high', technology: 'low', resource: 'medium', peace: 'low', scandal: 'low', civilian: 'high' },
  },
  mimi: {
    id: 'mimi', name: 'Mimi', title: 'The Smart One', gender: 'male', they: 'he', them: 'him', their: 'his', color: '#f0a04a', colorHi: '#ffd8a0',
    appearance: 'Messy orange hair, oversized goggles, loose inventor clothes and two giant robotic hands floating behind him.',
    personality: 'Curious, inventive, slightly awkward.',
    stats: { str: 2, int: 5, cha: 3, dec: 2 },
    abilities: ['hack', 'invent', 'repair'],
    advantage: 'Technical emergencies, scientific discoveries and resource shortages.',
    weakness: 'Vulnerable to direct confrontation and sabotage.',
    faction: 'Advance technology: repair or build three things (projects, boosters, repairs, the pump).',
    scenario: { military: 'low', technology: 'high', resource: 'high', peace: 'medium', scandal: 'medium', civilian: 'high' },
  },
  juno: {
    id: 'juno', name: 'Juno', title: 'The Friendly One', gender: 'female', they: 'she', them: 'her', their: 'her', color: '#5fc9a8', colorHi: '#c8f8e4',
    appearance: 'An oversized colourful coat, a mechanical halo and three small floating companion robots with different expressions.',
    personality: 'Approachable, optimistic, persuasive.',
    stats: { str: 2, int: 3, cha: 5, dec: 1 },
    abilities: ['befriend', 'unite', 'negotiate'],
    advantage: 'Political negotiations, civilian crises and alliance building.',
    weakness: 'Relies on relationships and can be exploited by dishonest players.',
    faction: 'Keep cooperation alive: be in an alliance at the end, with tension under 60.',
    scenario: { military: 'medium', technology: 'low', resource: 'medium', peace: 'high', scandal: 'medium', civilian: 'high' },
  },
  nix: {
    id: 'nix', name: 'Nix', title: 'The Deceptive One', gender: 'male', they: 'he', them: 'him', their: 'his', color: '#9a7ce0', colorHi: '#dcc8ff',
    appearance: 'A long black coat, one mechanical eye and several floating masks. His shadow sometimes moves on its own.',
    personality: 'Clever, unpredictable, sarcastic.',
    stats: { str: 2, int: 4, cha: 1, dec: 5 },
    abilities: ['disguise', 'sabotage', 'manipulate'],
    advantage: 'Political scandals, secret negotiations and conflicts between alliances.',
    weakness: 'If exposed, he loses trust and influence.',
    faction: 'Gather intelligence: hold four pieces of intel or evidence at the end.',
    scenario: { military: 'medium', technology: 'medium', resource: 'medium', peace: 'high', scandal: 'high', civilian: 'low' },
  },
};

export const level = (c: CharId, s: Scenario): Level => CHARACTERS[c].scenario[s];

// ---------------------------------------------------------------------------
// Combined abilities ("Players can unlock exclusive actions by teaming up.")
// ---------------------------------------------------------------------------

export type ComboId = 'war_machine' | 'peacekeepers' | 'inside_job' | 'innovation_pact' | 'ghost_network' | 'double_deal';

export interface ComboDef {
  id: ComboId;
  pair: [CharId, CharId];
  name: string;
  sheet: string;
  effect: string;
  /** Influence shared between the pair, split as agreed. */
  pot: number;
  /** Whether the activation is announced to everyone. */
  secret: boolean;
}

export const COMBOS: Record<ComboId, ComboDef> = {
  war_machine: { id: 'war_machine', pair: ['vera', 'mimi'], name: 'War Machine', sheet: 'Develop and protect advanced infrastructure.', effect: "Your sectors are fortified for 60s: they can't be taken or sabotaged.", pot: 22, secret: false },
  peacekeepers: { id: 'peacekeepers', pair: ['vera', 'juno'], name: 'Peacekeepers', sheet: 'Protect colonies and gain civilian support.', effect: 'Tension −20 and civilian support for you both.', pot: 18, secret: false },
  inside_job: { id: 'inside_job', pair: ['vera', 'nix'], name: 'Inside Job', sheet: "Secretly undermine a rival's political control.", effect: 'The leading rival quietly loses their strongest sector. Nobody is told who did it.', pot: 14, secret: true },
  innovation_pact: { id: 'innovation_pact', pair: ['mimi', 'juno'], name: 'Innovation Pact', sheet: 'Develop technology that benefits multiple colonies.', effect: 'Every player gains Influence, and tension falls.', pot: 20, secret: false },
  ghost_network: { id: 'ghost_network', pair: ['mimi', 'nix'], name: 'Ghost Network', sheet: 'Access restricted information and conceal operations.', effect: "You both learn every player's private objective, and stay out of the logs for 60s.", pot: 12, secret: true },
  double_deal: { id: 'double_deal', pair: ['juno', 'nix'], name: 'Double Deal', sheet: 'Negotiate public agreements while pursuing private interests.', effect: 'Publicly: tension −15. Privately: your council votes count double next session.', pot: 16, secret: false },
};

export function comboFor(a: CharId, b: CharId): ComboDef | null {
  return Object.values(COMBOS).find((c) => (c.pair[0] === a && c.pair[1] === b) || (c.pair[0] === b && c.pair[1] === a)) ?? null;
}
