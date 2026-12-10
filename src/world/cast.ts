import { CHARACTERS, SPEAKER_NAMES } from '../game/characters';
import type { CharId, GameState, Player, RoomId } from '../game/types';
import { HOTSPOTS, NPCS, hotspotAction, hotspotsFor, variantOf, type Hotspot, type NpcId } from '../game/world';
import type { WalkerId } from './assets';
import type { SpotDef } from './ship';

/**
 * Where the rules' places live aboard the walkable ship. The rules speak of
 * rooms (the Council Hall, the Archive…); the ship has decks and halls. Each
 * hall belongs to one room, and every hotspot and crew member stands at a
 * spot in one hall.
 */

/** Each delegate wears one of the ship's walking sprites. */
export const CHAR_WALKER: Record<CharId, WalkerId> = { juno: 'quill', mimi: 'varga', nix: 'ilse', vera: 'tamsin', luna: 'halloran' };

/** Which room of the rules a hall of the ship belongs to. */
export const AREA_ROOM: Record<string, RoomId> = {
  council: 'hall', concourse: 'archive', observatory: 'observatory', garden: 'menagerie',
  engineering: 'engine', lower: 'engine', bridge: 'vault', quarters: 'crawl',
};
export const ROOM_AREA: Record<RoomId, string> = {
  hall: 'council', archive: 'concourse', observatory: 'observatory', menagerie: 'garden', engine: 'engineering', vault: 'bridge', crawl: 'quarters',
};

/** Hotspots by id (variants share their base id's place). */
const SPOT_AT: Record<string, [string, number]> = {
  holo: ['council', 262], charter: ['council', 150], floor: ['council', 470], flyer: ['council', 560],
  shelf: ['concourse', 110], scroll: ['concourse', 380], lamp: ['concourse', 640],
  scope: ['observatory', 448], echo: ['observatory', 170],
  hay: ['garden', 104],
  log: ['engineering', 120], device: ['engineering', 560], tracker: ['engineering', 560], vent: ['engineering', 690],
  comb: ['bridge', 470], terminal: ['bridge', 128],
  box: ['quarters', 232], crate: ['quarters', 232], graffiti: ['quarters', 540], front: ['quarters', 384], drone: ['quarters', 384], charts: ['quarters', 470],
};

/** The crew: hall, wander range, sprite. */
export const NPC_AT: Record<NpcId, { area: string; range: [number, number]; who: WalkerId; speed?: number }> = {
  kettle: { area: 'council', range: [420, 600], who: 'bram' },
  vess: { area: 'council', range: [500, 560], who: 'lumen', speed: 20 },
  goose: { area: 'council', range: [480, 600], who: 'pell' },
  librarian: { area: 'concourse', range: [220, 240], who: 'shroom', speed: 8 },
  planet: { area: 'observatory', range: [280, 330], who: 'planet', speed: 10 },
  fluffy: { area: 'garden', range: [150, 340], who: 'fluffy', speed: 30 },
  barber: { area: 'garden', range: [400, 470], who: 'dov' },
  zib: { area: 'engineering', range: [300, 340], who: 'zib', speed: 20 },
  motherboard: { area: 'bridge', range: [260, 340], who: 'kite', speed: 18 },
  pip: { area: 'quarters', range: [280, 340], who: 'pip', speed: 26 },
};

const base = (id: string) => (SPOT_AT[id] ? id : id.replace(/[AB]$/, ''));
/** Things that lie on the floor (their glimmer sits low). */
const LOW = new Set(['floor', 'hay', 'comb', 'box', 'crate', 'charts', 'device', 'tracker', 'vent']);

/** A hotspot's place aboard. */
export function placeOf(h: Hotspot): [string, number] | null {
  return SPOT_AT[base(h.id)] ?? null;
}

/** The spots in a hall a player can use right now. */
export function spotsIn(s: GameState, p: Player, area: string): (SpotDef & { hot?: Hotspot })[] {
  const room = AREA_ROOM[area];
  const out: (SpotDef & { hot?: Hotspot })[] = [];
  if (room && s.phase.kind === 'explore') {
    for (const h of hotspotsFor(s, p, room)) {
      if (h.npc) continue;
      const at = placeOf(h);
      if (!at || at[0] !== area) continue;
      // Something still to find here glimmers now and then (subtly: see ship.ts).
      const glint = !!hotspotAction(s, p, h);
      out.push({ id: h.id, x: at[1], label: h.label, verb: h.vent ? 'Open' : 'Look', hot: h, glint, low: LOW.has(base(h.id)) });
    }
  }
  if (area === 'council') out.push({ id: 'seat', x: 360, label: 'Your seat', verb: 'Sit' });
  if (area === 'concourse') out.push({ id: 'notices', x: 760, label: 'Notice board', verb: 'Read' });
  return out;
}

/** The crew aboard right now (by variant), for every hall. */
export function crewNow(s: GameState): { key: NpcId; name: string; area: string; range: [number, number]; who: WalkerId; speed?: number }[] {
  const v = variantOf(s);
  const out = [];
  for (const id of Object.keys(NPC_AT) as NpcId[]) {
    if (!NPCS[id].room[v]) continue;
    if (!HOTSPOTS.some((h) => h.npc === id && h.v.includes(v))) continue;
    out.push({ key: id, name: NPCS[id].name, ...NPC_AT[id] });
  }
  return out;
}

/** Flavour: visitors walking the halls in the accepted branch. */
export const VISITORS: { key: string; who: WalkerId; area: string; range: [number, number]; lines: string[] }[] = [
  { key: 'oru', who: 'oru', area: 'concourse', range: [560, 980], lines: ['The air here tastes of metal. We are learning to like it.', 'Your children ask if our antlers come off. They do not.'] },
  { key: 'nim', who: 'nim', area: 'garden', range: [480, 600], lines: ['These seeds came from our homeworld. They are slow to trust new soil. Like everyone.', 'Do not tell the barber, but I like my hair as it is.'] },
];

export const nameOf = (c: CharId) => CHARACTERS[c].name;
export const speakerName = (id: string) => (SPEAKER_NAMES as Record<string, string>)[id] ?? id.toUpperCase();
