import type { FactionId, Speaker } from './types';

/**
 * The five powers. Each has a species, a voice, a home, and a personality
 * that drives its AI when no human is playing it.
 */
export interface FactionDef {
  id: FactionId;
  name: string;
  short: string;
  species: string;
  pitch: string;
  envoy: Speaker;
  envoyName: string;
  /** Where the power comes from (named in letters home). */
  home: string;
  color: string;
  dark: string;
  /** AI personality, 0..1 */
  ai: { aggression: number; greed: number; care: number; openness: number };
}

export const FACTIONS: Record<FactionId, FactionDef> = {
  concord: {
    id: 'concord', name: 'The Concord', short: 'CONCORD', species: 'Humans',
    pitch: 'The old world. Wrote every treaty, believes in most of them.',
    envoy: 'varga', envoyName: 'Director Ines Varga', home: 'Terra', color: '#5ee8f0', dark: '#1f6a8a',
    ai: { aggression: 0.35, greed: 0.5, care: 0.5, openness: 0.6 },
  },
  mirrow: {
    id: 'mirrow', name: 'The Mirrow', short: 'MIRROW', species: 'Amphibian choir-folk',
    pitch: 'Frog elders who decide by singing until everyone agrees. Patient. Easy to exploit.',
    envoy: 'oru', envoyName: 'Oru, Elder of the Shallows', home: 'Mire', color: '#a8f0a0', dark: '#2f6a4e',
    ai: { aggression: 0.1, greed: 0.2, care: 0.9, openness: 0.7 },
  },
  vanta: {
    id: 'vanta', name: 'Vanta', short: 'VANTA', species: 'Augmented humans',
    pitch: 'A neon surveillance state. Believes peace is superiority nobody dares to test.',
    envoy: 'halloran', envoyName: 'Admiral Halloran', home: 'Vanta Prime', color: '#ff5fb4', dark: '#a8326e',
    ai: { aggression: 0.8, greed: 0.5, care: 0.2, openness: 0.3 },
  },
  halcyon: {
    id: 'halcyon', name: 'Halcyon Extraction', short: 'HALCYON', species: 'The Aurel (gold-crested)',
    pitch: 'A corporation that owns a moon. Not evil, exactly. Just very, very good at invoices.',
    envoy: 'quill', envoyName: 'Chairman Quill', home: 'the Foundry', color: '#ffc46a', dark: '#9a5a1a',
    ai: { aggression: 0.4, greed: 0.95, care: 0.2, openness: 0.6 },
  },
  drift: {
    id: 'drift', name: 'The Drift', short: 'DRIFT', species: 'Gas-giant medusae',
    pitch: 'Vast jellyfish minds from Jupiter\'s clouds. Speak in light. Remember in centuries.',
    envoy: 'lumen', envoyName: 'Lumen-of-Many', home: 'the Deep', color: '#b48ae6', dark: '#4a2f7e',
    ai: { aggression: 0.25, greed: 0.3, care: 0.6, openness: 0.4 },
  },
};

export const SPEAKER_NAMES: Record<Speaker, string> = {
  kite: 'KITE · LATTICE CARETAKER',
  oru: 'ORU · THE MIRROW',
  halloran: 'ADM. HALLORAN · VANTA',
  quill: 'CHAIRMAN QUILL · HALCYON',
  lumen: 'LUMEN-OF-MANY · THE DRIFT',
  varga: 'DIR. VARGA · THE CONCORD',
  sela: 'THE SELA',
};
