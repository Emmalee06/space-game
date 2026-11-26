import type { FactionId, Location } from '../types';

type LocSeed = Omit<Location, 'influence' | 'installations' | 'safetyZone' | 'habitability'> & {
  influence: Partial<Record<FactionId, number>>;
};

/** Map coordinates are in a 384x216 pixel space. The sun sits at the left edge. */
export const LOCATIONS: LocSeed[] = [
  {
    id: 'venus', name: 'Venus Cloudport', kind: 'station', x: 70, y: 150, radius: 5,
    palette: ['#ffe2a8', '#e0a85e', '#8a5a2e'], links: ['earth'], population: 4,
    influence: { terran: 35, jovian: 20 },
    description: 'Floating refineries in the acid sky. Valuable, fragile and very easy to blockade.',
  },
  {
    id: 'earth', name: 'Earth', kind: 'planet', x: 108, y: 118, radius: 8,
    palette: ['#8fe0ff', '#3a8fd6', '#1d3f7a'], links: ['venus', 'luna', 'lagrange', 'mars'], population: 9800,
    influence: { terran: 80, martian: 10, jovian: 10, belt: 5 },
    description: 'The cradle. Still home to most of humanity and most of its arguments.',
  },
  {
    id: 'luna', name: 'Luna', kind: 'moon', x: 128, y: 92, radius: 4,
    palette: ['#e8e8f0', '#a8a8b8', '#5a5a70'], links: ['earth', 'lagrange'], population: 12,
    influence: { terran: 35, martian: 25, jovian: 15, belt: 10 },
    description: 'Covered by the Lunar Commons Agreement. Nobody may own it. Everybody wants it.',
  },
  {
    id: 'lagrange', name: 'Lagrange Five', kind: 'station', x: 92, y: 74, radius: 4,
    palette: ['#d0f0ff', '#7ab0d0', '#3a5a7a'], links: ['earth', 'luna'], population: 3,
    influence: { terran: 45, jovian: 15 },
    description: 'A ring of shipyards. Whoever builds the fleets here builds the future.',
  },
  {
    id: 'mars', name: 'Mars', kind: 'planet', x: 172, y: 140, radius: 7,
    palette: ['#ffb08a', '#d65a3a', '#7a2a1d'], links: ['earth', 'phobos', 'ceres'], population: 420,
    influence: { martian: 80, terran: 15, belt: 5 },
    description: 'Red domes, iron discipline, long memories.',
  },
  {
    id: 'phobos', name: 'Phobos Yards', kind: 'moon', x: 194, y: 166, radius: 3,
    palette: ['#c8b0a0', '#8a6a5a', '#4a3a30'], links: ['mars', 'vesta'], population: 1,
    influence: { martian: 50, belt: 15 },
    description: 'Drydocks carved into a captured moon. The Directorate fleet sleeps here.',
  },
  {
    id: 'ceres', name: 'Ceres', kind: 'asteroid', x: 226, y: 104, radius: 5,
    palette: ['#d8c8b8', '#9a8a7a', '#5a4a40'], links: ['mars', 'vesta', 'europa', 'ganymede'], population: 60,
    influence: { belt: 70, martian: 15, jovian: 15 },
    description: 'Capital of the Belt. Half port, half fortress, all opinion.',
  },
  {
    id: 'vesta', name: 'Vesta Mines', kind: 'asteroid', x: 236, y: 156, radius: 3,
    palette: ['#c0b8a8', '#80786a', '#40382e'], links: ['ceres', 'phobos'], population: 2,
    influence: { belt: 40, martian: 25 },
    description: 'Rare metals and rarer patience. Contested since the first claim was filed.',
  },
  {
    id: 'europa', name: 'Europa', kind: 'moon', x: 286, y: 70, radius: 5,
    palette: ['#f0f8ff', '#b8d8e8', '#6a8aa0'], links: ['ceres', 'ganymede', 'titan'], population: 18,
    influence: { jovian: 50, terran: 20, belt: 10 },
    description: 'An ocean under ice and the system\'s most famous research stations.',
  },
  {
    id: 'ganymede', name: 'Ganymede', kind: 'moon', x: 300, y: 128, radius: 6,
    palette: ['#e8d8b8', '#a89070', '#5a4a38'], links: ['ceres', 'europa', 'titan'], population: 140,
    influence: { jovian: 80, belt: 10 },
    description: 'Seat of the Jovian Combine and its fuel cartels.',
  },
  {
    id: 'titan', name: 'Titan', kind: 'moon', x: 352, y: 100, radius: 5,
    palette: ['#ffd89a', '#d0a050', '#7a5a28'], links: ['europa', 'ganymede'], population: 7,
    influence: { jovian: 30, belt: 20, martian: 10 },
    description: 'The frontier. Methane seas and settlers who answer to nobody yet.',
  },
];
