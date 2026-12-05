/**
 * The ark Elysium, as a place. Two decks of connected rooms and halls: the
 * concourse on deck one (bridge, command centre, council chamber,
 * observatory) and the crew ring on deck two (quarters, engineering, garden).
 * Doors connect rooms; edge exits continue a hall into the next room; the
 * lift joins the decks. Pure data, shared by the art and the explore loop.
 */

export type AreaId = 'concourse' | 'bridge' | 'command' | 'council' | 'observatory' | 'lower' | 'quarters' | 'engineering' | 'garden';

export interface DoorDef {
  id: string;
  x: number;
  to: AreaId;
  toDoor: string;
  /** door: sliding door in the back wall; grand: the council doors; lift; edge: walk off the end. */
  kind: 'door' | 'grand' | 'lift' | 'edge';
  label: string;
}

export interface SpotDef {
  id: string;
  x: number;
  label: string;
  verb: string;
}

export interface AreaDef {
  id: AreaId;
  name: string;
  deck: string;
  w: number;
  doors: DoorDef[];
  spots: SpotDef[];
}

/** Feet line in scene pixels (the stage is 960x540). */
export const FLOOR = 408;

export const AREAS: Record<AreaId, AreaDef> = {
  concourse: {
    id: 'concourse', name: 'The Concourse', deck: 'DECK 1', w: 2400,
    doors: [
      { id: 'aft', x: 30, to: 'bridge', toDoor: 'hall', kind: 'edge', label: 'Bridge' },
      { id: 'command', x: 520, to: 'command', toDoor: 'main', kind: 'door', label: 'Command Centre' },
      { id: 'council', x: 1200, to: 'council', toDoor: 'main', kind: 'grand', label: 'Council Chamber' },
      { id: 'lift', x: 1840, to: 'lower', toDoor: 'lift', kind: 'lift', label: 'Lift' },
      { id: 'fore', x: 2370, to: 'observatory', toDoor: 'hall', kind: 'edge', label: 'Observatory' },
    ],
    spots: [
      { id: 'portholes', x: 860, label: 'Portholes', verb: 'Look out' },
      { id: 'notices', x: 1540, label: 'Notice board', verb: 'Read' },
      { id: 'plaque', x: 260, label: 'Dedication plaque', verb: 'Read' },
    ],
  },
  bridge: {
    id: 'bridge', name: 'The Bridge', deck: 'DECK 1', w: 1500,
    doors: [{ id: 'hall', x: 1470, to: 'concourse', toDoor: 'aft', kind: 'edge', label: 'Concourse' }],
    spots: [
      { id: 'chart', x: 720, label: 'Star chart', verb: 'Study' },
      { id: 'helm', x: 1060, label: 'Helm', verb: 'Check' },
      { id: 'log', x: 330, label: 'Captain\'s log', verb: 'Read' },
    ],
  },
  command: {
    id: 'command', name: 'Command Centre', deck: 'DECK 1', w: 1300,
    doors: [{ id: 'main', x: 1120, to: 'concourse', toDoor: 'command', kind: 'door', label: 'Concourse' }],
    spots: [
      { id: 'directives', x: 640, label: 'War table', verb: 'Issue directives' },
      { id: 'intel', x: 260, label: 'Intelligence terminal', verb: 'Review' },
      { id: 'archive', x: 900, label: 'Archive', verb: 'Search' },
    ],
  },
  council: {
    id: 'council', name: 'Council Chamber', deck: 'DECK 1', w: 1500,
    doors: [{ id: 'main', x: 1360, to: 'concourse', toDoor: 'council', kind: 'grand', label: 'Concourse' }],
    spots: [
      { id: 'seat', x: 750, label: 'Your seat', verb: 'Take your seat' },
      { id: 'rose', x: 360, label: 'Rose window', verb: 'Look up' },
    ],
  },
  observatory: {
    id: 'observatory', name: 'The Observatory', deck: 'DECK 1', w: 1700,
    doors: [{ id: 'hall', x: 30, to: 'concourse', toDoor: 'fore', kind: 'edge', label: 'Concourse' }],
    spots: [
      { id: 'telescope', x: 1260, label: 'Telescope', verb: 'Look through' },
      { id: 'bench', x: 700, label: 'Bench', verb: 'Sit a while' },
    ],
  },
  lower: {
    id: 'lower', name: 'The Crew Ring', deck: 'DECK 2', w: 2400,
    doors: [
      { id: 'aft', x: 30, to: 'engineering', toDoor: 'hall', kind: 'edge', label: 'Engineering' },
      { id: 'lift', x: 640, to: 'concourse', toDoor: 'lift', kind: 'lift', label: 'Lift' },
      { id: 'quarters', x: 1120, to: 'quarters', toDoor: 'main', kind: 'door', label: 'Crew Quarters' },
      { id: 'garden', x: 1720, to: 'garden', toDoor: 'main', kind: 'door', label: 'Garden' },
    ],
    spots: [
      { id: 'hatch', x: 2300, label: 'Shuttle bay hatch', verb: 'Inspect' },
      { id: 'mural', x: 1420, label: 'Mural', verb: 'Look' },
    ],
  },
  quarters: {
    id: 'quarters', name: 'Crew Quarters', deck: 'DECK 2', w: 1600,
    doors: [{ id: 'main', x: 180, to: 'lower', toDoor: 'quarters', kind: 'door', label: 'Crew Ring' }],
    spots: [
      { id: 'bunk', x: 560, label: 'Your bunk', verb: 'Rest' },
      { id: 'mess', x: 980, label: 'Mess table', verb: 'Sit' },
      { id: 'letters', x: 1380, label: 'Message terminal', verb: 'Read messages' },
    ],
  },
  engineering: {
    id: 'engineering', name: 'Engineering', deck: 'DECK 2', w: 1900,
    doors: [{ id: 'hall', x: 1870, to: 'lower', toDoor: 'aft', kind: 'edge', label: 'Crew Ring' }],
    spots: [
      { id: 'reactor', x: 820, label: 'Reactor core', verb: 'Check' },
      { id: 'relay', x: 1340, label: 'Lattice relay', verb: 'Inspect' },
      { id: 'desk', x: 380, label: 'Workbench', verb: 'Look' },
    ],
  },
  garden: {
    id: 'garden', name: 'The Garden', deck: 'DECK 2', w: 1500,
    doors: [{ id: 'main', x: 1320, to: 'lower', toDoor: 'garden', kind: 'door', label: 'Crew Ring' }],
    spots: [
      { id: 'window', x: 640, label: 'Round window', verb: 'Look out' },
      { id: 'seedlings', x: 300, label: 'Seed trays', verb: 'Look' },
      { id: 'pond', x: 960, label: 'Still pool', verb: 'Look' },
    ],
  },
};
