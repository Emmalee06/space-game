import type { BlocId, Faction, FactionId } from '../types';

export interface FactionTemplate extends Omit<Faction, 'satelliteNetwork' | 'sanctionedTurns'> {
  tagline: string;
  /** Starting bloc support when this faction is played. */
  startingBlocs: Record<BlocId, number>;
  /** Personality of the faction's AI when it's not the player. */
  ai: { aggression: number; expansion: number; secrecy: number };
}

export const FACTIONS: Record<FactionId, FactionTemplate> = {
  terran: {
    id: 'terran',
    name: 'Terran Concord',
    short: 'Concord',
    color: '#5ec8ff',
    homeLocationId: 'earth',
    credits: 220,
    military: 60,
    tagline: 'The old world, still pretending it leads.',
    description:
      'A coalition of Earth nations holding on to the moral authority of the treaties they wrote. Rich, crowded and slow to act.',
    startingBlocs: { military: 55, citizens: 60, corporations: 60, scientists: 55 },
    ai: { aggression: 0.35, expansion: 0.5, secrecy: 0.4 },
  },
  martian: {
    id: 'martian',
    name: 'Martian Directorate',
    short: 'Directorate',
    color: '#ff6b4a',
    homeLocationId: 'mars',
    credits: 160,
    military: 75,
    tagline: 'Born in domes. Ruled by those who kept the air on.',
    description:
      'A disciplined technocracy forged by survival. Its admirals are popular and its citizens remember every shortage.',
    startingBlocs: { military: 65, citizens: 50, corporations: 45, scientists: 60 },
    ai: { aggression: 0.6, expansion: 0.6, secrecy: 0.5 },
  },
  jovian: {
    id: 'jovian',
    name: 'Jovian Combine',
    short: 'Combine',
    color: '#ffc94a',
    homeLocationId: 'ganymede',
    credits: 200,
    military: 50,
    tagline: 'Every reactor in the system burns our fuel.',
    description:
      'A federation of moon colonies and fuel conglomerates. Corporations hold more seats in its council than generals.',
    startingBlocs: { military: 45, citizens: 55, corporations: 70, scientists: 50 },
    ai: { aggression: 0.4, expansion: 0.7, secrecy: 0.6 },
  },
  belt: {
    id: 'belt',
    name: 'Free Belt Syndicate',
    short: 'Syndicate',
    color: '#ff5ec4',
    homeLocationId: 'ceres',
    credits: 140,
    military: 45,
    tagline: 'Nobody gave us a seat. We built our own table.',
    description:
      'Miners, smugglers and idealists who never signed the founding treaties. Fiercely independent, chronically underfunded.',
    startingBlocs: { military: 50, citizens: 65, corporations: 45, scientists: 55 },
    ai: { aggression: 0.5, expansion: 0.5, secrecy: 0.8 },
  },
};

export const BLOC_INFO: Record<BlocId, { name: string; demand: string; threat: string; color: string }> = {
  military: {
    name: 'Military',
    demand: 'Demands strength',
    threat: 'If you look weak, commanders ignore orders or stage a coup.',
    color: '#ff6b4a',
  },
  citizens: {
    name: 'Citizens',
    demand: 'Demand security',
    threat: 'Neglect everyday life and they protest, sabotage, or revolt.',
    color: '#5ec8ff',
  },
  corporations: {
    name: 'Corporations',
    demand: 'Demand profit',
    threat: 'They fund you, until they are strong enough to replace you.',
    color: '#ffc94a',
  },
  scientists: {
    name: 'Scientists',
    demand: 'Demand freedom',
    threat: 'Militarise their labs and they defect, taking their work with them.',
    color: '#9dff7a',
  },
};
