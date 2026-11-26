/**
 * Core data model for Elysium.
 *
 * RULE: everything in GameState must be plain, JSON-serialisable data.
 * No functions, classes or DOM references. This keeps save/load trivial,
 * lets the simulation run headless (tests, AI playtesting agents, a future
 * server for multiplayer) and makes porting to another engine straightforward.
 */

export type FactionId = 'terran' | 'martian' | 'jovian' | 'belt';
export const FACTION_IDS: FactionId[] = ['terran', 'martian', 'jovian', 'belt'];

/** The internal power blocs the player must keep satisfied (design doc §1). */
export type BlocId = 'military' | 'citizens' | 'corporations' | 'scientists';
export const BLOC_IDS: BlocId[] = ['military', 'citizens', 'corporations', 'scientists'];

export interface Faction {
  id: FactionId;
  name: string;
  short: string;
  color: string; // hex, used on the map and in UI
  description: string;
  credits: number;
  military: number; // abstract fleet strength
  homeLocationId: string;
  /** Has a working satellite network (surveillance + civilian navigation). */
  satelliteNetwork: boolean;
  /** Turns remaining under international sanctions. */
  sanctionedTurns: number;
}

export type Habitability = 'thriving' | 'scarred' | 'ruined';
export type InstallationType = 'military' | 'research' | 'civilian';

export interface Installation {
  type: InstallationType;
  factionId: FactionId;
  /** Hidden installations aren't publicly declared (treaty violations waiting to happen). */
  hidden: boolean;
}

export interface Location {
  id: string;
  name: string;
  kind: 'planet' | 'moon' | 'station' | 'asteroid';
  /** Position on the 384x216 pixel map. */
  x: number;
  y: number;
  radius: number;
  palette: [string, string, string]; // light, mid, dark
  links: string[];
  /** 0..100 per faction. Nobody "owns" space; influence is the invisible map of power. */
  influence: Record<FactionId, number>;
  installations: Installation[];
  population: number; // millions
  habitability: Habitability;
  /** A declared "temporary exclusion zone": the treaty loophole (design doc §3). */
  safetyZone: FactionId | null;
  description: string;
}

export type CharacterRole =
  | 'leader'
  | 'commander'
  | 'tribune'
  | 'executive'
  | 'scientist'
  | 'spymaster'
  | 'governor';

export type MemoryKind =
  | 'first_meeting'
  | 'protected_people'
  | 'abandoned'
  | 'sacrificed_soldiers'
  | 'embarrassed'
  | 'kept_promise'
  | 'broke_promise'
  | 'aggression'
  | 'favour'
  | 'ignored_advice';

export interface Memory {
  turn: number;
  kind: MemoryKind;
  text: string;
  /** How strongly this memory colours their opinion (+/-). */
  weight: number;
}

export interface Character {
  id: string;
  name: string;
  title: string;
  factionId: FactionId;
  role: CharacterRole;
  /** The bloc this character speaks for (own-faction advisors). */
  bloc: BlocId | null;
  traits: {
    loyalty: number; // 0..1
    ambition: number; // 0..1
    hawkishness: number; // 0..1
    honesty: number; // 0..1
  };
  /** Opinion of the player, -100..100. */
  opinion: number;
  memories: Memory[];
  alive: boolean;
  /** Secret support built towards overthrowing the player (own advisors only). */
  plot: number;
  portraitSeed: number;
}

export type ClauseId =
  | 'equal_access'
  | 'disclose_military'
  | 'no_exclusive_extraction'
  | 'safety_zones'
  | 'non_aggression'
  | 'demilitarised'
  | 'trade_corridor';

export interface Treaty {
  id: string;
  name: string;
  /** Location id this treaty covers, or null for a general treaty. */
  scope: string | null;
  signatories: FactionId[];
  clauses: ClauseId[];
  active: boolean;
  signedTurn: number;
}

/**
 * Effects are data, not functions, so consequence chains can be scheduled,
 * saved, replayed and (later) proposed by an LLM and validated by the engine.
 */
export type Effect =
  | { kind: 'bloc'; bloc: BlocId; delta: number }
  | { kind: 'relation'; from: FactionId; to: FactionId; delta: number; mutual?: boolean }
  | { kind: 'opinion'; characterId: string; delta: number; memory?: MemoryKind; text?: string }
  | { kind: 'resource'; factionId: FactionId; credits?: number; military?: number }
  | { kind: 'influence'; locationId: string; factionId: FactionId; delta: number }
  | { kind: 'tension'; delta: number }
  | { kind: 'habitability'; locationId: string; to: Habitability }
  | { kind: 'satellites'; factionId: FactionId; online: boolean }
  | { kind: 'sanction'; factionId: FactionId; turns: number }
  | { kind: 'alliance'; name: string; members: FactionId[]; against: FactionId | null }
  | { kind: 'installation'; locationId: string; installation: Installation }
  | { kind: 'plot'; characterId: string; delta: number }
  | { kind: 'safety_zone'; locationId: string; factionId: FactionId | null }
  | { kind: 'destroy_installations'; locationId: string; factionId: FactionId | 'all' }
  | { kind: 'population'; locationId: string; factor: number };

export type ConsequenceStage =
  | 'Immediate result'
  | 'Unexpected consequence'
  | 'Political reaction'
  | 'Internal reaction'
  | 'Long-term consequence';

export interface ChainStep {
  stage: ConsequenceStage;
  /** Turns after the action before this step fires (0 = immediately). */
  delay: number;
  text: string;
  effects: Effect[];
}

export interface ScheduledStep extends ChainStep {
  id: string;
  fireOnTurn: number;
  sourceLabel: string;
}

export interface Alliance {
  id: string;
  name: string;
  members: FactionId[];
  against: FactionId | null;
  formedTurn: number;
}

/** Something an AI faction did that the player doesn't know about (yet). */
export interface Secret {
  id: string;
  factionId: FactionId;
  text: string;
  revealChance: number; // per turn, before intel bonuses
  createdTurn: number;
  onReveal: Effect[];
}

export type NewsTone = 'neutral' | 'good' | 'bad' | 'alarm' | 'consequence' | 'secret';

export interface NewsItem {
  id: string;
  turn: number;
  year: number;
  headline: string;
  body?: string;
  tone: NewsTone;
  /** Major entries are kept in the Chronicle: "a history that writes itself". */
  major?: boolean;
}

export interface PendingDecision {
  id: string;
  eventId: string;
  /** Free-form context ids (character, faction, location) the event refers to. */
  context: Record<string, string>;
}

export type CoupType =
  | 'Military coup'
  | "People's revolution"
  | 'Corporate takeover'
  | 'Colony uprising';

export interface GameOver {
  turn: number;
  year: number;
  kind: 'coup' | 'term_complete';
  coupType?: CoupType;
  title: string;
  summary: string;
}

export interface GameState {
  version: 1;
  seed: number;
  rngState: number;
  turn: number;
  year: number;
  termLength: number;
  playerFactionId: FactionId;
  factions: Record<FactionId, Faction>;
  locations: Record<string, Location>;
  characters: Record<string, Character>;
  treaties: Treaty[];
  /** relations[a][b]: how faction a feels about faction b, -100..100. */
  relations: Record<FactionId, Record<FactionId, number>>;
  alliances: Alliance[];
  /** Player-faction bloc support, 0..100. */
  blocs: Record<BlocId, number>;
  /** Consecutive turns each bloc has been critically low. */
  coupPressure: Record<BlocId, number>;
  leadership: {
    /** Sum of action aggression per turn (most recent last). */
    aggressionLog: number[];
    brokenPromises: number;
    thisTurnAggression: number;
  };
  /** Global tension 0..100. At 100 someone launches. */
  tension: number;
  actionPoints: number;
  maxActionPoints: number;
  scheduled: ScheduledStep[];
  secrets: Secret[];
  pendingDecisions: PendingDecision[];
  news: NewsItem[];
  flags: Record<string, number | boolean | string>;
  nextId: number;
  gameOver: GameOver | null;
}
