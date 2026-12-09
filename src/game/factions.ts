import type { FactionId, Speaker } from './types';

/**
 * Humanity's five factions in 2240. Every one of them is human; none of them
 * has ever met anyone who wasn't. Each keeps an envoy aboard the Elysium, and
 * each has a personality that drives its AI when no player holds the seat.
 */
export interface FactionDef {
  id: FactionId;
  name: string;
  short: string;
  /** Who they are, in a few words. */
  kind: string;
  pitch: string;
  envoy: Speaker;
  envoyName: string;
  /** Where their government sits (named in messages from home). */
  home: string;
  color: string;
  dark: string;
  /** AI personality, 0..1 */
  ai: { aggression: number; greed: number; care: number; openness: number };
}

export const FACTIONS: Record<FactionId, FactionDef> = {
  concord: {
    id: 'concord', name: 'The Concord', short: 'CONCORD', kind: 'Earth\'s governments',
    pitch: 'Earth\'s nations, speaking with one tired voice. They wrote most of the treaties and still believe in some of them.',
    envoy: 'varga', envoyName: 'Director Ines Varga', home: 'Geneva', color: '#5ee8f0', dark: '#1f6a8a',
    ai: { aggression: 0.3, greed: 0.4, care: 0.6, openness: 0.6 },
  },
  vanta: {
    id: 'vanta', name: 'Vanta Command', short: 'VANTA', kind: 'The fleet',
    pitch: 'The navy that guards human space. Polite, prepared and very sure that hope is not a plan.',
    envoy: 'halloran', envoyName: 'Admiral Halloran', home: 'Vanta Station', color: '#ff5fb4', dark: '#a8326e',
    ai: { aggression: 0.85, greed: 0.5, care: 0.2, openness: 0.25 },
  },
  halcyon: {
    id: 'halcyon', name: 'Halcyon Extraction', short: 'HALCYON', kind: 'The corporations',
    pitch: 'The company that mines the Moon and half the belt. Not evil, exactly. Just very good at invoices.',
    envoy: 'quill', envoyName: 'Chairman Quill', home: 'the Foundry', color: '#ffc46a', dark: '#9a5a1a',
    ai: { aggression: 0.4, greed: 0.95, care: 0.2, openness: 0.6 },
  },
  freehold: {
    id: 'freehold', name: 'The Freehold', short: 'FREEHOLD', kind: 'The outer colonies',
    pitch: 'Pilots, miners and settlers past Mars. They answer to nobody and owe everybody.',
    envoy: 'ilse', envoyName: 'Captain Ilse Marr', home: 'Ceres', color: '#a8f0a0', dark: '#2f6a4e',
    ai: { aggression: 0.55, greed: 0.6, care: 0.4, openness: 0.4 },
  },
  archive: {
    id: 'archive', name: 'The Archive', short: 'ARCHIVE', kind: 'Scholars and scientists',
    pitch: 'Humanity\'s universities and record-keepers. Curious to a fault, and they write everything down.',
    envoy: 'tamsin', envoyName: 'Archivist Tamsin Reyes', home: 'Alexandria Dome', color: '#b48ae6', dark: '#4a2f7e',
    ai: { aggression: 0.1, greed: 0.2, care: 0.75, openness: 0.9 },
  },
};

export const SPEAKER_NAMES: Record<Speaker, string> = {
  kite: 'KITE · SHIP\'S MIND',
  varga: 'DIR. VARGA · CONCORD',
  halloran: 'ADM. HALLORAN · VANTA',
  quill: 'CHAIRMAN QUILL · HALCYON',
  ilse: 'CAPT. MARR · FREEHOLD',
  tamsin: 'ARCHIVIST REYES · ARCHIVE',
  lumen: 'LUMEN-OF-MANY · THE VISITORS',
  oru: 'ORU · ONE OF THE VISITORS',
  nim: 'NIM · ONE OF THE VISITORS',
  sela: 'THE VISITORS',
  bram: 'BRAM · CHIEF ENGINEER',
  dov: 'DOV · QUARTERMASTER',
  pell: 'PELL · DECK SECURITY',
};

/** Faction of each envoy (and back). */
export const ENVOY_OF: Record<FactionId, Speaker> = { concord: 'varga', vanta: 'halloran', halcyon: 'quill', freehold: 'ilse', archive: 'tamsin' };
export const FACTION_OF: Partial<Record<Speaker, FactionId>> = { varga: 'concord', halloran: 'vanta', quill: 'halcyon', ilse: 'freehold', tamsin: 'archive' };
