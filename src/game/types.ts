/**
 * ELYSIUM game model. Pure, JSON-serialisable, deterministic.
 *
 * The host's browser runs the rules (src/game) and broadcasts the public
 * GameState; every client renders from it. Secrets (votes, alliances,
 * private notices) live in `secret` and never leave the host except as each
 * player's own PrivateView. Nothing in src/game touches the DOM.
 */

/** The five playable delegates. */
export type CharId = 'juno' | 'mimi' | 'nix' | 'vera' | 'luna';
export const CHAR_IDS: CharId[] = ['juno', 'mimi', 'nix', 'vera', 'luna'];

/** Everyone who can speak in a dialogue box (portrait keys). */
export type Speaker =
  | CharId
  | 'ely' | 'kettle' | 'zib' | 'fluffy' | 'motherboard' | 'librarian' | 'planet' | 'planetglad' | 'barber' | 'goose' | 'pip' | 'vess'
  // Legacy portraits kept from v0.3 and recast in the new story
  | 'kite' | 'oru' | 'halloran' | 'quill' | 'lumen' | 'varga' | 'sela';

export type RoomId = 'observatory' | 'archive' | 'hall' | 'menagerie' | 'engine' | 'vault' | 'crawl';
/** The ring of the ship, left to right. The crawlspace is reached through a vent. */
export const RING: RoomId[] = ['observatory', 'archive', 'hall', 'menagerie', 'engine', 'vault'];

/** Which timeline the world is in. */
export type Branch = 'A' | 'B';
export type Second = 'A1' | 'A2' | 'B1' | 'B2';
/** World variant used by rooms, NPCs and interactions. */
export type Variant = 'e1' | 'A' | 'B';

export type Phase =
  | { kind: 'lobby' }
  | { kind: 'intro' }
  | { kind: 'explore'; era: 1 | 2 }
  | { kind: 'council'; era: 1 | 2 }
  | { kind: 'verdict'; era: 1 | 2 }
  | { kind: 'final' }
  | { kind: 'ending' };

export interface Player {
  id: string;
  name: string;
  char: CharId;
  /** Spendable Influence Points. */
  pp: number;
  /** Lifetime Influence Points earned. Never goes down except for penalties. */
  earned: number;
  /** Last room the player reported (host uses it to check Nix's reach). */
  room: RoomId;
  /** Interactions this player has completed (anti-farming). */
  done: string[];
  items: string[];
  /** Knowledge flags (clues heard, tries used…). */
  flags: string[];
  /** Hints collected, shown in the journal. */
  journal: string[];
  /** Chat bookkeeping (anti-spam, rewards, penalties). */
  chat: ChatBook;
  /** Era in which Nix last used the pickpocket gift. */
  stoleEra: number;
}

export interface ChatBook {
  recent: { text: string; at: number }[];
  rewards: number;     // constructive rewards this era
  lastReward: number;  // ms
  offenses: number;    // this game
  mutedUntil: number;  // ms
  lastPenalty: number; // ms
}

export interface Notice {
  seq: number;
  kind: 'reward' | 'penalty' | 'info' | 'ability' | 'alliance' | 'reject';
  text: string;
  pp?: number;
  /** Interaction this notice answers (the dialogue waits for it). */
  act?: string;
  lines?: string[];
}

export interface FeedItem { seq: number; text: string; char?: CharId }

export interface Vote { option: string; points: number }

export interface CouncilRecord {
  era: 1 | 2;
  /** Per player, revealed once everyone has voted. */
  votes: Record<string, Vote | null>;
  totals: Record<string, number>;
  voters: Record<string, number>;
  winner: string;
  /** How a tie was settled, if it was. */
  tiebreak: null | { rule: 'headcount' | 'influence' | 'charter'; text: string };
  /** Persuasion and alliance results, public summary lines. */
  notes: string[];
}

export interface Secret {
  votes: Record<string, Vote>;
  leans: Record<string, { option: string; at: number }>;
  talk: { from: string; to: string | null; at: number }[];
  finals: Record<string, string>;
  alliances: [string, string][];
  offers: [string, string][]; // [from, to]
  allyRewarded: string[];     // `${era}:${pid}`
  notices: Record<string, Notice[]>;
}

export interface GameState {
  v: 4;
  seed: number;
  rng: number;
  phase: Phase;
  players: Player[];
  /** Who has finished the current phase (Ready for Council, voted, decided…). */
  ready: string[];
  /** Players the host stopped waiting for (disconnected for a while). */
  absent: string[];
  /** Host clock (ms) when exploring ends and the Council convenes; null when untimed. */
  deadline?: number | null;
  branch: Branch | null;
  second: Second | null;
  /** World flags: shared changes everyone sees (Zib freed, planet glowing…). */
  world: string[];
  /** Unique discoveries: interaction id → player who claimed it. */
  claimed: Record<string, string>;
  councils: CouncilRecord[];
  /** Revealed at the ending. */
  finals: Record<string, string> | null;
  /** Frozen by the host at the ending (needs secrets the clients never see). */
  result: GameResult | null;
  feed: FeedItem[];
  seq: number;
  secret: Secret;
}

/** What each player additionally receives about themself. */
export interface PrivateView {
  id: string;
  notices: Notice[];
  allies: string[];
  offersIn: string[];
  offersOut: string[];
  myVote: Vote | null;
  myFinal: string | null;
  /** Mimi's gift: the running point totals while the council votes. */
  tally: Record<string, number> | null;
}

export interface GameResult {
  outcome: string;
  name: string;
  text: string;
  weights: Record<string, number>;
  endings: Record<string, { title: string; text: string; mood: 'light' | 'grey' | 'dark'; choice: string; lines: string[]; fate: string }>;
  /** Alliances are revealed at the end. */
  alliances: [string, string][];
}

export const START_PP = 3;
/** How long the delegates explore before the Council convenes. Councils themselves are untimed. */
export const EXPLORE_MS = 120_000;
/** The first time aboard is a little longer: there is a ship and a delegate to get to know. */
export const FIRST_EXPLORE_MS = 150_000;
