/**
 * ELYSIUM game model. Pure, JSON-serialisable, deterministic.
 *
 * FIRST CONTACT. A five-minute story told as a decision tree:
 *
 *   2240  SCENARIO 1  The arrival          → accept | reject the aliens
 *   2250  SCENARIO 2  Ten years later
 *           A (accepted)  how do we live together?      → equal rights | human control
 *           B (rejected)  how do factions take space?   → cooperate | compete
 *   2550  SCENARIO 3  Three hundred years later
 *           Outcome 1 (equal)     final crisis → punish the attackers | protect the fragile peace
 *           Outcome 2 (control)   final crisis → no option: humanity has lost (a bleak ending)
 *           Outcome 3 (cooperate) final crisis → unite | allow expansion
 *           Outcome 4 (compete)   final crisis → negotiate | destroy the rebellion
 *                                 (who survives depends on influence)
 *
 * Five human factions keep envoys aboard the ark Elysium. Players walk the
 * ship, talk (typed chat feeds the rules: what you say publicly is your
 * stance), pledge votes, sabotage, and vote in secret in the council. Every
 * act moves INFLUENCE; whoever holds the most at the end has won.
 *
 * The host's browser runs these rules and broadcasts the public view; each
 * player also receives a private view. Nothing in src/game touches the DOM.
 */

export type FactionId = 'concord' | 'vanta' | 'halcyon' | 'freehold' | 'archive';
export const FACTION_IDS: FactionId[] = ['concord', 'vanta', 'halcyon', 'freehold', 'archive'];

export interface Seat {
  faction: FactionId;
  /** Network player id, or null for an AI seat. */
  playerId: string | null;
  name: string;
}

/** Steps of the story: 1 = 2240, 2 = 2250, 3 = 2550. */
export type Step = 1 | 2 | 3;

export type Phase =
  | { kind: 'lobby' }
  /** 2240: the arrival cinematic and your sealed orders. Ends when every player is ready. */
  | { kind: 'intro' }
  /** Walk the ship, talk, ally, scheme. Ends when every player has taken their council seat. */
  | { kind: 'explore'; step: Step }
  /** The council in session, then a secret vote. Ends when every player has voted (or, with no decision written, is ready). */
  | { kind: 'council'; step: Step }
  /** Votes revealed, influence moves, the consequence plays. Ends when every player is ready. */
  | { kind: 'reveal'; step: Step }
  /** The ending, and who holds the most influence. */
  | { kind: 'ending' };

export type DecisionId = 'contact' | 'rights' | 'space' | 'final1' | 'final3' | 'final4';
export type OptionId = 'accept' | 'reject' | 'equal' | 'control' | 'cooperate' | 'compete' | 'punish' | 'peace' | 'unite' | 'expand' | 'negotiate' | 'destroy';
export type FinalId = 'punish' | 'peace' | 'unite' | 'expand' | 'negotiate' | 'destroy';

/** The path taken through the decision tree. */
export interface Path { contact?: 'accept' | 'reject'; second?: 'equal' | 'control' | 'cooperate' | 'compete'; final?: FinalId }

export type Speaker =
  | 'kite' | 'varga' | 'halloran' | 'quill' | 'ilse' | 'tamsin'
  | 'lumen' | 'oru' | 'nim' | 'sela'
  | 'bram' | 'dov' | 'pell';
/** A line of dialogue produced by the rules, rendered by the UI. */
export type Line = { who: Speaker; text: string };

/** Something said aloud in the council chamber (public). */
export interface Statement {
  step: Step;
  by: FactionId;
  kind: 'back' | 'vouch' | 'distrust';
  option?: OptionId;
  target?: FactionId;
  text: string;
}

/** A public position, taken in chat or in the chamber. The last one before the vote is what you are held to. */
export interface Stance { step: Step; by: FactionId; option: OptionId; via: 'chat' | 'council' | 'aside' }

/** Something an AI envoy said aloud aboard (shown in the chat log like a player's message). */
export interface FeedLine { id: number; step: Step; by: FactionId; text: string; to?: FactionId }

/** One change in influence, with the reason everyone sees. */
export interface Influence { step: Step; f: FactionId; d: number; why: string }

/** A pledge between two factions to vote the same way in one council. */
export interface Alliance {
  id: string;
  step: Step;
  from: FactionId;
  to: FactionId;
  choice: OptionId;
  status: 'offered' | 'sealed' | 'declined' | 'kept' | 'broken';
  breakers?: FactionId[];
}

/** What a council's vote did (public once revealed). */
export interface Outcome {
  step: Step;
  decision: DecisionId;
  /** Each faction's counted vote; null when it never arrived (relay sabotage). */
  votes: Record<FactionId, OptionId | null>;
  tally: Partial<Record<OptionId, number>>;
  result: OptionId;
  /** The vote was tied and the side holding more influence carried it. */
  tieBroken: boolean;
  jammed: FactionId[];
  /** Saboteurs who were seen. */
  caught: FactionId[];
  /** Said one thing in public, voted the other. */
  twoFaced: FactionId[];
  alliances: Alliance[];
}

/** Hidden information. Only the host ever holds it. */
export interface Secrets {
  votes: Partial<Record<FactionId, OptionId>>;
  /** What each AI faction currently intends to vote (lobbying, chat and pledges can change it). */
  leans: Partial<Record<FactionId, OptionId>>;
  objectives: Record<FactionId, string>;
  alliances: Alliance[];
  /** This council's relay tampering: target → saboteur. */
  tamper: Partial<Record<FactionId, FactionId>>;
  tamperLog: { step: Step; by: FactionId; target: FactionId; caught: boolean }[];
  intel: Record<FactionId, string[]>;
  used: Record<FactionId, ('tamper' | 'intercept')[]>;
  /** Lobbying in person: `${step}:${by}:${target}` → success. */
  lobby: Record<string, boolean>;
  /** Won over (in person or by chat): `${step}:${by}:${target}` → the option; '' = heard it, unmoved. */
  sway: Record<string, OptionId | ''>;
  /** Influence nobody sees until the end (objectives, unseen sabotage). */
  hidden: Influence[];
}

export interface GameState {
  v: 7;
  seed: number;
  rng: number;
  seats: Seat[];
  phase: Phase;
  path: Path;
  /** trust[a][b]: how a feels about b, -5..5 (drives the AI). */
  trust: Record<FactionId, Record<FactionId, number>>;
  /** Public influence. */
  influence: Record<FactionId, number>;
  ledger: Influence[];
  stances: Stance[];
  feed: FeedLine[];
  deeds: Record<FactionId, string[]>;
  seated: FactionId[];
  ready: FactionId[];
  voted: FactionId[];
  statements: Statement[];
  outcomes: Outcome[];
  /** 2550, Outcomes 3 and 4: the faction holding the most influence when the era began (the expanding power / the dominant empire). */
  power: FactionId | null;
  /** 2550, Outcome 3: tasks each faction completed aboard to earn territory. */
  tasks: Record<FactionId, string[]>;
  /** Host only; stripped from every broadcast until the ending. */
  secret: Secrets;
}

/** What one player is allowed to know beyond the public state. */
export interface PrivateView {
  faction: FactionId;
  objective: string;
  myVote: OptionId | null;
  alliances: Alliance[];
  intel: string[];
  used: ('tamper' | 'intercept')[];
  lobby: Record<string, boolean>;
}

export const MAX_STATEMENTS = 2;
export const START_INFLUENCE = 5;
