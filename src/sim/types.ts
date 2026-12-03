import type { AbilityId, CharId, ComboId } from '../content/characters';
import type { NpcId } from '../content/npcs';
import type { AgendaId, IntelId } from '../content/scenario';
import type { SectorId } from '../world/map';

export type Phase = 'intro' | 'explore' | 'council' | 'result' | 'ending';

/** Public per-player state (everyone sees this). Times are host-clock ms. */
export interface PlayerState {
  id: string;
  name: string;
  char: CharId;
  /** Second copy of a character (5th player). Drawn with alternate colours. */
  alt: boolean;
  seat: number;
  control: number;
  support: number;
  /** Ability ready-at times. */
  cd: Partial<Record<AbilityId | 'combo', number>>;
  shieldUntil: number;
  disguiseUntil: number;
  booster: boolean;
  exposed: boolean;
  keycard: boolean;
  voted: boolean;
  connected: boolean;
  /** Once-only dialogue options this player has used ("npc:opt"). */
  used: string[];
}

export interface SectorState {
  owner: string | null;
  since: number;
  sabotagedUntil: number;
  fortifiedUntil: number;
}

export interface Alliance { a: string; b: string; combo: ComboId | null; used: boolean; at: number }

export type FeedKind = 'info' | 'alert' | 'claim' | 'ally' | 'bad' | 'good';
export interface FeedItem { id: number; at: number; text: string; kind: FeedKind }

export interface CouncilResult {
  chapter: number;
  winner: string | null;
  tally: Record<string, number>;
  outcome: string[];
  accused: { id: string; guilty: boolean } | null;
}

export interface FinalScore {
  id: string;
  control: number;
  share: number;
  agendaText: string;
  agendaMet: boolean;
  support: number;
}

export interface GameState {
  /** Host time the game started; NPC routes are driven from it. */
  epoch: number;
  phase: Phase;
  phaseStart: number;
  phaseEnds: number;
  chapter: 0 | 1;
  tension: number;
  breached: boolean;
  players: PlayerState[];
  sectors: Record<SectorId, SectorState>;
  relayDown: boolean;
  doorOpenUntil: number;
  alliances: Alliance[];
  flags: string[];
  feed: FeedItem[];
  council: CouncilResult[];
  ready: string[];
  ending: { id: string; title: string; lines: string[]; scores: FinalScore[] } | null;
}

// ---------------------------------------------------------------------------
// Actions (client → host)
// ---------------------------------------------------------------------------

export type Action =
  | { a: 'ready' }
  | { a: 'claim'; sector: SectorId }
  | { a: 'ability'; ability: AbilityId; sector?: SectorId }
  | { a: 'repair'; sector?: SectorId; core?: boolean }
  | { a: 'invent' }
  | { a: 'door' }
  | { a: 'talk'; npc: NpcId; opt: string; req: number }
  | { a: 'use'; obj: string; req: number }
  | { a: 'propose'; to: string }
  | { a: 'answer'; from: string; yes: boolean }
  | { a: 'combo'; partner: string }
  | { a: 'vote'; opt: string; accuse: string | null };

// ---------------------------------------------------------------------------
// Private messages (host → one player)
// ---------------------------------------------------------------------------

export type PrivMsg =
  | { t: 'agenda'; id: AgendaId; text: string }
  | { t: 'intel'; id: IntelId | string; title: string; text: string }
  | { t: 'reply'; req: number; lines: string[] }
  | { t: 'toast'; text: string }
  | { t: 'proposal'; from: string }
  | { t: 'combo'; partner: string; combo: ComboId };

export interface Pos { x: number; y: number; dir: number; moving: boolean; at: number }
