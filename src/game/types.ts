/**
 * ELYSIUM game model. Pure, JSON-serialisable, deterministic.
 *
 * Elysium is a short scenario game, not a strategy game: there are no maps,
 * territories, resources or timers. Four connected scenarios each pose one
 * dilemma about the central question:
 *
 *   "How can we keep space peaceful when countries depend on it for
 *    military and national security?"
 *
 * Each scenario runs:  EXPLORE (walk the ship, talk, ally, scheme)
 *                   →  COUNCIL (deliberate, then a secret vote)
 *                   →  CONSEQUENCE (what everyone's choices did)
 *
 * The host's browser runs these rules and broadcasts the public view; each
 * player also receives a private view (their agenda, their alliances, what
 * they have learned). Nothing in src/game touches the DOM.
 */

export type FactionId = 'concord' | 'mirrow' | 'vanta' | 'halcyon' | 'drift';
export const FACTION_IDS: FactionId[] = ['concord', 'mirrow', 'vanta', 'halcyon', 'drift'];

export interface Seat {
  faction: FactionId;
  /** Network player id, or null for an AI seat. */
  playerId: string | null;
  name: string;
}

export type Phase =
  | { kind: 'lobby' }
  | { kind: 'intro' }
  /** Walk the ship, discuss, form alliances, scheme. Ends when every player has taken their seat. */
  | { kind: 'explore'; era: number }
  /** The council in session: statements, then a secret vote. Ends when every player has voted. */
  | { kind: 'council'; era: number }
  /** The reveal and what it caused. Ends when every player is ready. */
  | { kind: 'consequence'; era: number }
  /** A thousand years later, and how history remembers everyone. */
  | { kind: 'epilogue' };

export type LatticeState = 'kite' | 'held' | 'web' | 'dark' | 'contested';

export type Speaker = 'kite' | 'oru' | 'halloran' | 'quill' | 'lumen' | 'varga' | 'sela';
/** A line of dialogue produced by the rules, rendered by the UI. */
export type Line = { who: Speaker; text: string };

/** Something said aloud in the council chamber (public). */
export interface Statement {
  era: number;
  by: FactionId;
  kind: 'back' | 'oppose' | 'distrust' | 'vouch' | 'plead';
  option?: string;
  target?: FactionId;
  text: string;
}

/** A pledge between two powers to vote the same way in one council. */
export interface Alliance {
  id: string;
  era: number;
  from: FactionId;
  to: FactionId;
  /** The option both pledge to vote for. */
  choice: string;
  status: 'offered' | 'sealed' | 'declined' | 'kept' | 'broken';
  /** Who broke it (when broken). */
  breakers?: FactionId[];
}

/** What a council's vote did (public once revealed). */
export interface Outcome {
  era: number;
  /** The vote that counted for each power (a jammed vote counts as the scenario's fallback). */
  choices: Record<FactionId, string>;
  /** Powers whose vote was tampered with and never arrived. */
  jammed: FactionId[];
  /** Alliances of this council, with whether they held. */
  alliances: Alliance[];
  /** Scene action to play (e.g. 'europa:intercept'). */
  act: string;
  lines: Line[];
  /** The same outcome, reported by each power's media. */
  news: Partial<Record<FactionId, string>>;
  /** How the ship itself changes. */
  shipNote: string;
}

/** Hidden information. Only the host ever holds it. */
export interface Secrets {
  votes: Partial<Record<FactionId, string>>;
  /** What each AI power currently intends to vote (lobbying can change it). */
  leans: Partial<Record<FactionId, string>>;
  agendas: Record<FactionId, string>;
  alliances: Alliance[];
  /** Tampering: target → saboteur, this council only. */
  tamper: Partial<Record<FactionId, FactionId>>;
  /** Every tamper ever, for the final reveal. */
  tamperLog: { era: number; by: FactionId; target: FactionId }[];
  /** What each power has learned privately. */
  intel: Record<FactionId, string[]>;
  /** One-use tools each power has spent. */
  used: Record<FactionId, ('tamper' | 'intercept')[]>;
  /** Lobbying results: `${era}:${by}:${target}` → success. */
  lobby: Record<string, boolean>;
}

export interface GameState {
  v: 5;
  seed: number;
  rng: number;
  seats: Seat[];
  phase: Phase;
  /** trust[a][b]: how a feels about b, -5..5 */
  trust: Record<FactionId, Record<FactionId, number>>;
  /** How frightened the system is (0..10). Not a resource: it colours the ship and some outcomes. */
  tension: number;
  /** Lives lost or ruined over the decade. */
  harm: number;
  lattice: LatticeState;
  latticeHolder: FactionId | null;
  flags: Record<string, boolean>;
  /** Notable acts per power, for the epilogue. */
  deeds: Record<FactionId, string[]>;
  /** Players who have taken their council seat (explore) / are ready to move on. */
  seated: FactionId[];
  ready: FactionId[];
  /** Powers whose vote is in (the votes themselves stay secret). */
  voted: FactionId[];
  statements: Statement[];
  outcomes: Outcome[];
  /** Host only; stripped from every broadcast. */
  secret: Secrets;
}

/** What one player is allowed to know beyond the public state. */
export interface PrivateView {
  faction: FactionId;
  agenda: string;
  myVote: string | null;
  /** Alliances this power is part of (any status). */
  alliances: Alliance[];
  intel: string[];
  used: ('tamper' | 'intercept')[];
  lobby: Record<string, boolean>;
}

export const MAX_STATEMENTS = 2;
