import type { AbilityId, CharId, ComboId } from '../content/characters';
import type { NpcId } from '../content/npcs';
import type { EndingId, ScriptLine, Vignette, World } from '../content/scenario';
import type { SectorId } from '../world/map';

/**
 * intro → explore → gather (walk to the chamber) → council (script, then
 * statements and votes) → result (reactions, outside, ten years later) → …
 * → ending.
 */
export type Phase = 'intro' | 'explore' | 'gather' | 'council' | 'result' | 'ending';

export type Mood = 'neutral' | 'happy' | 'angry' | 'worried' | 'smug' | 'shocked';

/** Public per-player state (everyone sees this). Times are host-clock ms. */
export interface PlayerState {
  id: string;
  name: string;
  char: CharId;
  seat: number;
  /** Played by the host's AI. */
  bot: boolean;
  influence: number;
  support: number;
  /** Ability ready-at times. */
  cd: Partial<Record<AbilityId, number>>;
  shieldUntil: number;
  disguiseUntil: number;
  /** Communications jammed (no deals, no gifts) until. */
  jamUntil: number;
  booster: boolean;
  exposed: boolean;
  keycard: boolean;
  /** Things you carry that other people can see you carrying. */
  items: string[];
  /** Things built, repaired or researched (Mimi's public goal counts these). */
  built: number;
  voted: boolean;
  seated: boolean;
  connected: boolean;
  /** Once-only dialogue options this player has used ("npc:opt"). */
  used: string[];
  mood: Mood;
  moodAt: number;
}

export interface SectorState {
  owner: string | null;
  since: number;
  sabotagedUntil: number;
  fortifiedUntil: number;
}

/**
 * An alliance between two players. A team-up (combo) is agreed on top of it,
 * with a split of the shared pot that is paid out at the next council. Until
 * then it is only a promise.
 */
export interface Alliance {
  a: string;
  b: string;
  at: number;
  combo: ComboId | null;
  used: boolean;
  /** a's share of the pot, in percent. */
  split: number;
  pot: number;
  /** Paid out (or broken). */
  settled: boolean;
}

export interface Project {
  id: number;
  owner: string;
  start: number;
  done: number;
  state: 'running' | 'done' | 'failed';
  /** Remaining ms when it failed (restoring resumes from there). */
  left: number;
}

export type FeedKind = 'info' | 'alert' | 'claim' | 'ally' | 'bad' | 'good';
export interface FeedItem { id: number; at: number; text: string; kind: FeedKind }

/** Short-lived visual events every client animates. */
export interface Fx { id: number; at: number; kind: string; a: string; b?: string; x?: number; y?: number }

export type StatementKind = 'propose' | 'support' | 'oppose' | 'accuse' | 'defend' | 'pass';
export interface Statement { by: string; kind: StatementKind; opt?: string; target?: string; evidence?: boolean; at: number }

export interface Meeting {
  chapter: number;
  script: ScriptLine[];
  /** Players who have read the script (each reads at their own pace); their ballot is open. */
  heard: string[];
  statements: Statement[];
}

export interface CouncilResult {
  chapter: number;
  winner: string | null;
  tally: Record<string, number>;
  outcome: string[];
  react: [string, string];
  accused: { id: string; guilty: boolean; proven: boolean } | null;
  /** Public things that came out at this council. */
  news: string[];
}

export interface Score {
  id: string;
  total: number;
  influence: number;
  support: number;
  /** NPCs won over. */
  friends: number;
  faction: boolean;
  objective: string;
  objectiveMet: boolean;
  rank: number;
}

export interface EndingData {
  id: EndingId;
  title: string;
  scene: [string, string][];
  object: string;
  objectLine: [string, string];
  scores: Score[];
  winner: string;
  /** Everything secret, revealed. */
  schemes: { actor: string; kind: string; target: string | null; caught: boolean }[];
  betrayals: { by: string; against: string; what: string }[];
  teams: { a: string; b: string; combo: string | null }[];
  moments: { id: string; line: string }[];
  legacies: { id: string; line: string }[];
  /** The world after twenty years, for the cinematic. */
  world: World;
}

export interface GameState {
  /** Host time the game started; NPC routes are driven from it. */
  epoch: number;
  phase: Phase;
  phaseStart: number;
  /**
   * Only paces a table with no humans left (all AI). People are never on a
   * clock: phases move on when every human is ready, seated or has voted.
   */
  phaseEnds: number;
  chapter: number;
  year: number;
  tension: number;
  breached: boolean;
  world: World;
  players: PlayerState[];
  sectors: Record<SectorId, SectorState>;
  /** The pump relay is broken (chapter 2). */
  pumpDown: boolean;
  /** Door id → open until (host ms). */
  doors: Record<string, number>;
  /** Doors locked by the world (beyond the archive). */
  locks: string[];
  alliances: Alliance[];
  projects: Project[];
  flags: string[];
  feed: FeedItem[];
  fx: Fx[];
  meeting: Meeting | null;
  council: CouncilResult[];
  vignettes: Vignette[];
  /** Humans who are ready to move on (in explore: ready to call the council). */
  ready: string[];
  ending: EndingData | null;
}

// ---------------------------------------------------------------------------
// Actions (client → host)
// ---------------------------------------------------------------------------

export type Action =
  /** Done with a cutscene (intro, result). */
  | { a: 'ready' }
  /** Explore: ready to call the council (on), or take it back (off). */
  | { a: 'call'; on: boolean }
  /** Council: finished reading the script; your ballot opens. */
  | { a: 'heard' }
  | { a: 'claim'; sector: SectorId }
  | { a: 'ability'; ability: AbilityId; sector?: SectorId }
  | { a: 'repair'; sector?: SectorId; pump?: boolean }
  | { a: 'invent' }
  | { a: 'door'; door: string }
  | { a: 'talk'; npc: NpcId; opt: string; req: number; target?: string }
  | { a: 'use'; obj: string; req: number }
  | { a: 'propose'; to: string }
  | { a: 'answer'; from: string; yes: boolean }
  | { a: 'combo'; partner: string; split: number }
  | { a: 'comboAnswer'; from: string; yes: boolean }
  | { a: 'renege'; partner: string }
  | { a: 'give'; to: string; amount: number }
  | { a: 'sit' }
  | { a: 'state'; kind: StatementKind; opt?: string; target?: string }
  | { a: 'vote'; opt: string; accuse: string | null };

// ---------------------------------------------------------------------------
// Private (host → one player)
// ---------------------------------------------------------------------------

export interface Evidence { id: number; kind: string; actor: string | null; target: string | null; how: string; chapter: number }

export interface PrivateView {
  objective: string;
  objectiveId: string;
  schemes: number;
  rap: Partial<Record<NpcId, number>>;
  intel: { id: string; title: string; text: string }[];
  evidence: Evidence[];
  /** Other players' objectives you have learned. */
  known: Record<string, string>;
  vote: { opt: string; accuse: string | null } | null;
}

export type PrivMsg =
  | { t: 'secret'; s: PrivateView }
  | { t: 'reply'; req: number; lines: string[] }
  | { t: 'toast'; text: string }
  | { t: 'proposal'; from: string }
  | { t: 'comboOffer'; from: string; combo: ComboId; split: number };

export interface Pos { x: number; y: number; dir: number; moving: boolean; at: number }
