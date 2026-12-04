/**
 * The ship. A compact 3×3 layout of rooms joined by two corridors, small enough
 * to cross in about ten seconds. Built from room rectangles rather than ASCII,
 * so moving or resizing a room is a one-line change.
 *
 * Coordinates: tiles are 16px. Positions of players, NPCs and objects are
 * pixels in world space; an entity's (x, y) is the centre of its feet.
 */

export const TILE = 16;
export const MAP_W = 64;
export const MAP_H = 43;

export type RoomId =
  | 'comms' | 'bridge' | 'observation'
  | 'engineering' | 'council' | 'research'
  | 'quarters' | 'security' | 'archive'
  | 'corridor_a' | 'corridor_b';

export interface RoomDef {
  id: RoomId;
  name: string;
  /** Interior floor rectangle in tiles (inclusive x0,y0; exclusive x1,y1). */
  x: number; y: number; w: number; h: number;
  floor: 'plate' | 'grate' | 'carpet' | 'gloss' | 'tile' | 'wood' | 'dark' | 'dust';
  /** Key light colour for the room. */
  light: string;
  /** One line shown when you enter. Keep it short: this is flavour, not a manual. */
  blurb: string;
  restricted?: boolean;
}

const COL = { l: 2, c: 21, r: 45 } as const;
const COLW = { l: 17, c: 22, r: 17 } as const;
const ROW = { top: 3, mid: 18, bot: 34 } as const;

export const ROOMS: RoomDef[] = [
  { id: 'comms', name: 'Communications', x: COL.l, y: ROW.top, w: COLW.l, h: 7, floor: 'plate', light: '#5ee8f0', blurb: 'Every signal in the system passes through here first.' },
  { id: 'bridge', name: 'Command Bridge', x: COL.c, y: ROW.top, w: COLW.c, h: 7, floor: 'dark', light: '#7997e6', blurb: 'The helm. The window is bigger than it needs to be.' },
  { id: 'observation', name: 'Observation Deck', x: COL.r, y: ROW.top, w: COLW.r, h: 7, floor: 'gloss', light: '#caa9f3', blurb: 'Quiet. The stars look closer than they should.' },
  { id: 'engineering', name: 'Engineering', x: COL.l, y: ROW.mid, w: COLW.l, h: 8, floor: 'grate', light: '#ffa860', blurb: 'Warm, loud, and the only room that smells like anything.' },
  { id: 'council', name: 'Council Chamber', x: COL.c, y: ROW.mid, w: COLW.c, h: 8, floor: 'carpet', light: '#b37ad4', blurb: 'Four seats, and room for whoever turns up.' },
  { id: 'research', name: 'Research Lab', x: COL.r, y: ROW.mid, w: COLW.r, h: 8, floor: 'tile', light: '#8cf0c8', blurb: 'Samples from worlds nobody has agreed who owns.' },
  { id: 'quarters', name: 'Crew Quarters', x: COL.l, y: ROW.bot, w: COLW.l, h: 7, floor: 'wood', light: '#ffc46a', blurb: 'Bunks, a vending machine, and people who know things.' },
  { id: 'security', name: 'Security', x: COL.c, y: ROW.bot, w: COLW.c, h: 7, floor: 'dark', light: '#ff6a7a', blurb: 'The cameras see most of the ship. Most.' },
  { id: 'archive', name: 'Restricted Archive', x: COL.r, y: ROW.bot, w: COLW.r, h: 7, floor: 'dust', light: '#7997e6', blurb: 'Records the council would rather not read aloud.', restricted: true },
  { id: 'corridor_a', name: 'Upper Corridor', x: 2, y: 13, w: 60, h: 2, floor: 'plate', light: '#5a6ab0', blurb: '' },
  { id: 'corridor_b', name: 'Lower Corridor', x: 2, y: 29, w: 60, h: 2, floor: 'plate', light: '#5a6ab0', blurb: '' },
];

export const ROOM: Record<RoomId, RoomDef> = Object.fromEntries(ROOMS.map((r) => [r.id, r])) as Record<RoomId, RoomDef>;

// ---------------------------------------------------------------------------
// Doors
// ---------------------------------------------------------------------------

export interface DoorDef { id: string; x: number; y: number; w: number; h: number; locked?: boolean; vertical?: boolean }

const DOOR_X = [9, 31, 52];
export const DOORS: DoorDef[] = [
  // top rooms ↔ corridor A (walls y10..12)
  ...DOOR_X.map((x, i) => ({ id: `ta${i}`, x, y: 10, w: 2, h: 3 })),
  // corridor A ↔ middle rooms (walls y15..17)
  ...DOOR_X.map((x, i) => ({ id: `am${i}`, x, y: 15, w: 2, h: 3 })),
  // middle rooms ↔ corridor B (walls y26..28)
  ...DOOR_X.map((x, i) => ({ id: `mb${i}`, x, y: 26, w: 2, h: 3 })),
  // corridor B ↔ bottom rooms (walls y31..33). The archive door is locked.
  { id: 'bb0', x: 9, y: 31, w: 2, h: 3 },
  { id: 'bb1', x: 31, y: 31, w: 2, h: 3 },
  { id: 'archive', x: 52, y: 31, w: 2, h: 3, locked: true },
  // side passages from the council chamber
  { id: 'cw', x: 19, y: 21, w: 2, h: 2, vertical: true },
  { id: 'ce', x: 43, y: 21, w: 2, h: 2, vertical: true },
];

// ---------------------------------------------------------------------------
// Grid
// ---------------------------------------------------------------------------

/** 0 = solid wall, 1 = floor, 2 = doorway floor, 3 = locked door */
export const grid = new Uint8Array(MAP_W * MAP_H);
for (const r of ROOMS) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) grid[y * MAP_W + x] = 1;
for (const d of DOORS) for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) grid[y * MAP_W + x] = d.locked ? 3 : 2;

export const cell = (tx: number, ty: number) => (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H ? 0 : grid[ty * MAP_W + tx]);
/** Which door a tile belongs to. */
const doorAt = new Map<number, string>();
for (const d of DOORS) for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) doorAt.set(y * MAP_W + x, d.id);
export const doorIdAt = (tx: number, ty: number) => doorAt.get(ty * MAP_W + tx) ?? null;
export const DOOR: Record<string, DoorDef> = Object.fromEntries(DOORS.map((d) => [d.id, d]));
/** Doors that can be locked during play, and the room they guard. */
export const LOCKABLE: Record<string, RoomId> = { archive: 'archive', ta2: 'observation', am2: 'research' };
/** Centre of a door's outside face in px (where you stand to use it). */
export function doorFront(id: string): [number, number] {
  const d = DOOR[id];
  if (d.id === 'archive') return [(d.x + 1) * TILE, (d.y) * TILE - 4];
  if (d.id === 'ta2') return [(d.x + 1) * TILE, (d.y + d.h) * TILE + 6];
  return [(d.x + 1) * TILE, (d.y) * TILE - 4];
}
export const isWall = (tx: number, ty: number) => cell(tx, ty) === 0;

/** Tiles of the outer hull's north wall that are windows. */
export function isWindow(tx: number, ty: number) {
  if (ty !== 1 && ty !== 2) return false;
  if (tx >= 24 && tx <= 39 && tx !== 31 && tx !== 32) return true; // bridge viewport (with a strut)
  if (tx >= 46 && tx <= 60) return true; // observation panorama
  if (tx >= 5 && tx <= 6) return true; // a porthole in comms
  return false;
}

export function roomAt(x: number, y: number): RoomDef | null {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  for (const r of ROOMS) if (tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h) return r;
  return null;
}

// ---------------------------------------------------------------------------
// Objects: consoles, furniture and terminals. (x, y) = bottom-centre in px.
// ---------------------------------------------------------------------------

export type SectorId = 'relay' | 'lanes' | 'shipyards' | 'mines' | 'grid';

export interface SectorDef { id: SectorId; name: string; room: RoomId; desc: string; color: string }

/** The five sectors of space the ship's consoles control. */
export const SECTORS: SectorDef[] = [
  { id: 'relay', name: 'Relay Network', room: 'comms', desc: 'Who hears what, and when.', color: '#5ee8f0' },
  { id: 'lanes', name: 'Outer Lanes', room: 'bridge', desc: 'Every route out of the system.', color: '#7997e6' },
  { id: 'shipyards', name: 'Shipyards', room: 'engineering', desc: 'What gets built, and for whom.', color: '#ffa860' },
  { id: 'mines', name: 'Ice Mines', room: 'research', desc: 'Water, fuel, air. Everything, really.', color: '#8cf0c8' },
  { id: 'grid', name: 'Defence Grid', room: 'security', desc: 'Six hundred satellites that can look outward. Or inward.', color: '#ff6a7a' },
];
export const SECTOR: Record<SectorId, SectorDef> = Object.fromEntries(SECTORS.map((s) => [s.id, s])) as Record<SectorId, SectorDef>;

export type ObjKind =
  | 'console' | 'table' | 'bench' | 'workbench' | 'reactor' | 'telescope' | 'cameras' | 'terminal'
  | 'relaycore' | 'bunk' | 'vending' | 'plant' | 'crate' | 'shelf' | 'helm' | 'specimen' | 'seat' | 'pipe';

export interface ObjDef {
  id: string;
  kind: ObjKind;
  x: number; y: number;
  /** Collision box (px), centred on x, extending up from y. 0 = walk-through. */
  cw: number; ch: number;
  room: RoomId;
  sector?: SectorId;
  /** Interaction label; absent = decorative. */
  label?: string;
}

const T = (n: number) => n * TILE;

export const OBJECTS: ObjDef[] = [
  // --- Sector consoles ---
  { id: 'c_relay', kind: 'console', x: T(12), y: T(4) + 4, cw: 26, ch: 10, room: 'comms', sector: 'relay', label: 'Relay Network console' },
  { id: 'c_lanes', kind: 'helm', x: T(32), y: T(6) + 2, cw: 40, ch: 12, room: 'bridge', sector: 'lanes', label: 'Helm: Outer Lanes' },
  { id: 'c_shipyards', kind: 'console', x: T(6), y: T(19) + 4, cw: 26, ch: 10, room: 'engineering', sector: 'shipyards', label: 'Shipyards console' },
  { id: 'c_mines', kind: 'console', x: T(57), y: T(19) + 4, cw: 26, ch: 10, room: 'research', sector: 'mines', label: 'Ice Mines console' },
  { id: 'c_grid', kind: 'console', x: T(37), y: T(35) + 4, cw: 26, ch: 10, room: 'security', sector: 'grid', label: 'Defence Grid console' },
  // --- Purposeful objects ---
  { id: 'table', kind: 'table', x: T(32), y: T(23), cw: 120, ch: 30, room: 'council', label: 'Council table' },
  { id: 'workbench', kind: 'workbench', x: T(13), y: T(19) + 4, cw: 34, ch: 10, room: 'engineering', label: 'Workbench' },
  { id: 'reactor', kind: 'reactor', x: T(5), y: T(25), cw: 40, ch: 18, room: 'engineering', label: 'Reactor' },
  { id: 'telescope', kind: 'telescope', x: T(53), y: T(6), cw: 18, ch: 8, room: 'observation', label: 'Telescope' },
  { id: 'cameras', kind: 'cameras', x: T(26), y: T(34) + 4, cw: 44, ch: 10, room: 'security', label: 'Camera wall' },
  { id: 'archive_terminal', kind: 'terminal', x: T(56), y: T(35) + 4, cw: 22, ch: 10, room: 'archive', label: 'Archive terminal' },
  { id: 'relaycore', kind: 'relaycore', x: T(5), y: T(8), cw: 26, ch: 14, room: 'comms', label: 'Pump relay' },
  { id: 'lab', kind: 'terminal', x: T(53), y: T(19) + 4, cw: 22, ch: 10, room: 'research', label: 'Research terminal' },
  { id: 'vending', kind: 'vending', x: T(16), y: T(34) + 6, cw: 18, ch: 10, room: 'quarters', label: 'Vending machine' },
  // --- Furniture ---
  { id: 'bunk1', kind: 'bunk', x: T(4), y: T(36), cw: 30, ch: 12, room: 'quarters' },
  { id: 'bunk2', kind: 'bunk', x: T(4), y: T(39), cw: 30, ch: 12, room: 'quarters' },
  { id: 'bunk3', kind: 'bunk', x: T(9), y: T(39), cw: 30, ch: 12, room: 'quarters' },
  { id: 'bench1', kind: 'bench', x: T(49), y: T(8), cw: 36, ch: 8, room: 'observation' },
  { id: 'bench2', kind: 'bench', x: T(58), y: T(8), cw: 36, ch: 8, room: 'observation' },
  { id: 'plant1', kind: 'plant', x: T(46) + 8, y: T(25) + 4, cw: 12, ch: 8, room: 'research' },
  { id: 'plant2', kind: 'plant', x: T(41) + 8, y: T(4) + 4, cw: 12, ch: 8, room: 'bridge' },
  { id: 'specimen1', kind: 'specimen', x: T(48), y: T(19) + 4, cw: 18, ch: 10, room: 'research' },
  { id: 'specimen2', kind: 'specimen', x: T(50) + 4, y: T(19) + 4, cw: 18, ch: 10, room: 'research' },
  { id: 'crate1', kind: 'crate', x: T(16), y: T(24), cw: 16, ch: 10, room: 'engineering' },
  { id: 'crate2', kind: 'crate', x: T(17) + 4, y: T(25) + 2, cw: 16, ch: 10, room: 'engineering' },
  { id: 'shelf1', kind: 'shelf', x: T(48), y: T(34) + 4, cw: 30, ch: 10, room: 'archive' },
  { id: 'shelf2', kind: 'shelf', x: T(58), y: T(34) + 4, cw: 30, ch: 10, room: 'archive' },
  { id: 'shelf3', kind: 'shelf', x: T(58), y: T(39), cw: 30, ch: 10, room: 'archive' },
  { id: 'pipe1', kind: 'pipe', x: T(3), y: T(19), cw: 0, ch: 0, room: 'engineering' },
];

export const OBJ: Record<string, ObjDef> = Object.fromEntries(OBJECTS.map((o) => [o.id, o]));
export const consoleFor = (s: SectorId) => OBJECTS.find((o) => o.sector === s)!;

// ---------------------------------------------------------------------------
// Council seats (players gather here when the bell rings)
// ---------------------------------------------------------------------------

export const COUNCIL_SEATS: [number, number][] = [
  [T(26), T(21) + 8], [T(38), T(21) + 8], [T(25), T(24) + 10], [T(39), T(24) + 10],
];
/** Inside the council chamber? (Used for gathering.) */
export function inCouncil(x: number, y: number) { const r = roomAt(x, y); return r?.id === 'council'; }

/** Spawn points (crew quarters + corridor), one per seat. */
export const SPAWNS: [number, number][] = [
  [T(14), T(14) + 8], [T(22), T(14) + 8], [T(40), T(14) + 8], [T(48), T(14) + 8],
];

// ---------------------------------------------------------------------------
// Collision
// ---------------------------------------------------------------------------

/** Player feet hitbox half-size. */
export const FOOT = { hw: 5, hh: 3 };

export interface Box { x0: number; y0: number; x1: number; y1: number }
const SOLIDS: Box[] = OBJECTS.filter((o) => o.cw > 0).map((o) => ({ x0: o.x - o.cw / 2, y0: o.y - o.ch, x1: o.x + o.cw / 2, y1: o.y }));

/**
 * `open` = doors currently open for this player. `locked` = doors locked by the
 * world state (in addition to the archive, which starts locked).
 */
export function solidAt(x: number, y: number, open: ReadonlySet<string>, locked: ReadonlySet<string> = NONE): boolean {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  const c = cell(tx, ty);
  if (c === 0) return true;
  if (c === 3 || (c === 2 && locked.size)) {
    const id = doorIdAt(tx, ty);
    if (id && (c === 3 || locked.has(id)) && !open.has(id)) return true;
  }
  for (const b of SOLIDS) if (x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1) return true;
  return false;
}

const NONE: ReadonlySet<string> = new Set();
export function boxBlocked(x: number, y: number, open: ReadonlySet<string>, locked: ReadonlySet<string> = NONE) {
  const { hw, hh } = FOOT;
  return solidAt(x - hw, y - hh, open, locked) || solidAt(x + hw, y - hh, open, locked) || solidAt(x - hw, y + hh, open, locked) || solidAt(x + hw, y + hh, open, locked);
}

/** Move with wall sliding: try x then y independently. */
export function moveWithCollision(x: number, y: number, dx: number, dy: number, open: ReadonlySet<string>, locked: ReadonlySet<string> = NONE): [number, number] {
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4) || 1;
  for (let i = 0; i < steps; i++) {
    const sx = dx / steps, sy = dy / steps;
    if (!boxBlocked(x + sx, y, open, locked)) x += sx;
    if (!boxBlocked(x, y + sy, open, locked)) y += sy;
  }
  return [x, y];
}

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** Interaction reach in px from feet to an object's front. */
export const REACH = 26;

export function nearObject(o: ObjDef, x: number, y: number, slack = 0) {
  // Distance from the point to the object's collision box (or a small box if walk-through)
  const hw = Math.max(8, o.cw / 2), top = o.y - Math.max(10, o.ch);
  const cx = Math.max(o.x - hw, Math.min(x, o.x + hw));
  const cy = Math.max(top, Math.min(y, o.y + 4));
  return Math.hypot(x - cx, y - cy) <= REACH + slack;
}
