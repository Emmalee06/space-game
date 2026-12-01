/**
 * ELYSIUM game model. Pure, JSON-serialisable, deterministic.
 *
 * The host's browser runs the rules (src/game) and broadcasts GameState;
 * every client renders from it. Nothing in src/game touches the DOM.
 */

export type FactionId = 'concord' | 'mirrow' | 'vanta' | 'halcyon' | 'drift';
export const FACTION_IDS: FactionId[] = ['concord', 'mirrow', 'vanta', 'halcyon', 'drift'];

export type NodeId = 'terra' | 'luna' | 'vanta' | 'foundry' | 'ceres' | 'mire' | 'europa' | 'deep' | 'titan';

export interface MapNode {
  id: NodeId;
  name: string;
  /** Position on the 480x270 map. */
  x: number;
  y: number;
  links: NodeId[];
  influence: Record<FactionId, number>;
  garrison: Record<FactionId, number>;
  scarred: boolean;
  /** Destroyed outright (Luna can be lost). */
  lost: boolean;
}

export interface Seat {
  faction: FactionId;
  /** Network player id, or null for an AI seat. */
  playerId: string | null;
  name: string;
}

export interface FactionState {
  credits: number;
  /** Notable acts, used for the ending chronicle. */
  deeds: string[];
}

export type OrderKind = 'expand' | 'fortify' | 'trade' | 'pact' | 'sabotage' | 'strike';

export interface Order {
  kind: OrderKind;
  node?: NodeId;
  target?: FactionId;
}

export type Phase =
  | { kind: 'lobby' }
  | { kind: 'intro'; until: number }
  | { kind: 'event'; era: number; until: number }
  | { kind: 'event-result'; era: number; until: number }
  | { kind: 'command'; era: number; until: number }
  | { kind: 'command-result'; era: number; until: number }
  | { kind: 'future' };

export type LatticeState = 'kite' | 'held' | 'web' | 'dark' | 'contested';

/** A line of narration produced by the rules, rendered by the UI. */
export type Line = { who: Speaker; text: string };
export type Speaker = 'kite' | 'oru' | 'halloran' | 'quill' | 'lumen' | 'varga' | 'sela';

export interface EventResult {
  era: number;
  /** What each faction chose (revealed to all). */
  choices: Record<FactionId, string>;
  /** Scene action to play (e.g. 'europa:intercept'). */
  act: string;
  lines: Line[];
  /** The same outcome, reported by each faction's media. */
  news: Partial<Record<FactionId, string>>;
}

export interface CommandResult {
  era: number;
  orders: Record<FactionId, Order[]>;
  log: { faction: FactionId | null; text: string; tone: 'good' | 'bad' | 'neutral' | 'alarm' }[];
  strikes: NodeId[];
}

export interface GameState {
  v: 3;
  seed: number;
  rng: number;
  seats: Seat[];
  phase: Phase;
  nodes: Record<NodeId, MapNode>;
  factions: Record<FactionId, FactionState>;
  /** trust[a][b]: how a feels about b, -5..5 */
  trust: Record<FactionId, Record<FactionId, number>>;
  pacts: [FactionId, FactionId][];
  tension: number; // 0..10
  harm: number;
  lattice: LatticeState;
  latticeHolder: FactionId | null;
  flags: Record<string, boolean>;
  /** Hidden submissions for the current phase. Host-only meaning; stripped before broadcast. */
  pending: {
    event: Partial<Record<FactionId, string>>;
    orders: Partial<Record<FactionId, Order[]>>;
  };
  /** Which factions have submitted this phase (safe to show). */
  submitted: FactionId[];
  /** Who clicked "continue" on result screens. */
  ready: FactionId[];
  lastEvent: EventResult | null;
  lastCommand: CommandResult | null;
  /** Timing scale: 0 = untimed (single-player), 1 = normal timers. */
  timed: boolean;
}

export const ORDERS_PER_TURN = 2;
