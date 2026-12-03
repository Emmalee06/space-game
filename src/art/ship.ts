import { bayer, canvas, ctx2d, ellipse, glow, mix, outline, poly, px, rect, type Ctx } from '../engine/paint';
import { rng } from '../engine/rng';
import { DOORS, MAP_H, MAP_W, OBJECTS, ROOMS, TILE, cell, isWall, isWindow, roomAt, type ObjDef, type RoomDef } from '../world/map';

/**
 * The ship interior. The static layer (floors, walls, window frames) is baked
 * once into a single map-sized canvas with transparent glass, so the space
 * backdrop shows through the windows. Furniture is painted once per kind and
 * drawn y-sorted with the characters. Lighting is a baked light map
 * multiplied over the scene, plus small live glows.
 */

const INK = '#0a0816';

// Wall palette: indigo hull with lavender trim, from the station reference.
const WALL = { cap: '#0b0d1e', capEdge: '#2a2f5a', capHi: '#3c4278', up: ['#161a36', '#1e2346', '#283060', '#3a4480'], lo: ['#1a1e3c', '#232a50', '#2e3766', '#46528e'], base: '#0e1024' };

function roomOfTile(tx: number, ty: number): RoomDef | null { return roomAt(tx * TILE + 8, ty * TILE + 8); }

/** The room a wall face belongs to (the floor directly below it). */
function faceRoom(tx: number, ty: number): RoomDef | null {
  for (let y = ty + 1; y < ty + 4; y++) if (!isWall(tx, y)) return roomOfTile(tx, y) ?? doorRoom(tx, y);
  return null;
}
function doorRoom(tx: number, ty: number) { for (let y = ty; y < ty + 5; y++) { const r = roomOfTile(tx, y); if (r) return r; } return null; }

export function bakeShip(): HTMLCanvasElement {
  const c = canvas(MAP_W * TILE, MAP_H * TILE);
  const g = ctx2d(c);
  for (let ty = 0; ty < MAP_H; ty++) for (let tx = 0; tx < MAP_W; tx++) {
    const v = cell(tx, ty);
    if (v === 0) wallTile(g, tx, ty);
    else floorTile(g, tx, ty, v);
  }
  // Ambient occlusion under walls, and floor trims.
  for (let ty = 1; ty < MAP_H; ty++) for (let tx = 0; tx < MAP_W; tx++) {
    if (isWall(tx, ty)) continue;
    const X = tx * TILE, Y = ty * TILE;
    if (isWall(tx, ty - 1)) for (let y = 0; y < 6; y++) for (let x = 0; x < TILE; x++) if ((1 - y / 6) * 0.7 > bayer(X + x, Y + y)) px(g, X + x, Y + y, '#07081a');
    if (isWall(tx - 1, ty)) for (let x = 0; x < 3; x++) for (let y = 0; y < TILE; y++) if ((1 - x / 3) * 0.5 > bayer(X + x, Y + y)) px(g, X + x, Y + y, '#07081a');
    if (isWall(tx + 1, ty)) rect(g, X + TILE - 1, Y, 1, TILE, '#0a0c20');
  }
  // Doors: frames on both sides of each doorway.
  for (const d of DOORS) doorFrame(g, d);
  return c;
}

function wallTile(g: Ctx, tx: number, ty: number) {
  const X = tx * TILE, Y = ty * TILE;
  const below1 = !isWall(tx, ty + 1), below2 = isWall(tx, ty + 1) && !isWall(tx, ty + 2);
  if (below1 || below2) {
    const room = faceRoom(tx, ty);
    const accent = room?.light ?? '#5a6ab0';
    const pal = below1 ? WALL.lo : WALL.up;
    if (isWindow(tx, ty)) { windowTile(g, tx, ty, below1); return; }
    // Panelled face
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      let ci = 1;
      if (x === 0) ci = 0; else if (x === 1) ci = 2;
      if (below2 && y === 0) ci = 3; // top highlight of the wall face
      g.fillStyle = pal[ci]; g.fillRect(X + x, Y + y, 1, 1);
    }
    if (below2) {
      rect(g, X, Y, TILE, 2, WALL.capEdge);
      rect(g, X, Y, TILE, 1, WALL.capHi);
      // light strip
      if ((tx + ty) % 3 === 0) { rect(g, X + 4, Y + 7, 8, 2, mix(accent, '#000000', 0.25)); rect(g, X + 5, Y + 7, 6, 1, mix(accent, '#ffffff', 0.3)); }
      else if ((tx * 7) % 5 === 1) { rect(g, X + 3, Y + 5, 10, 6, WALL.up[0]); for (let i = 0; i < 3; i++) rect(g, X + 4, Y + 6 + i * 2, 8, 1, WALL.up[2]); }
    } else {
      // baseboard + a pipe run
      rect(g, X, Y + 12, TILE, 4, WALL.base);
      rect(g, X, Y + 12, TILE, 1, mix(accent, WALL.base, 0.6));
      rect(g, X, Y + 3, TILE, 2, '#2a3058'); rect(g, X, Y + 3, TILE, 1, '#3e4880');
      if ((tx * 3 + ty) % 4 === 0) { rect(g, X + 6, Y + 6, 4, 4, '#141834'); px(g, X + 7, Y + 7, mix(accent, '#ffffff', 0.2)); }
    }
    return;
  }
  // Cap (top of a wall, seen from above)
  rect(g, X, Y, TILE, TILE, WALL.cap);
  const r = rng(tx * 131 + ty * 17);
  if (r() < 0.25) px(g, X + Math.floor(r() * 16), Y + Math.floor(r() * 16), '#161a34');
  // Edges toward floors
  if (!isWall(tx, ty - 1)) { rect(g, X, Y, TILE, 2, WALL.capEdge); rect(g, X, Y, TILE, 1, '#14183a'); }
  if (!isWall(tx - 1, ty)) rect(g, X, Y, 2, TILE, WALL.capEdge);
  if (!isWall(tx + 1, ty)) rect(g, X + TILE - 2, Y, 2, TILE, WALL.capEdge);
}

function windowTile(g: Ctx, tx: number, ty: number, lower: boolean) {
  const X = tx * TILE, Y = ty * TILE;
  // Glass is transparent (the space backdrop shows through) with a faint tint.
  g.clearRect(X, Y, TILE, TILE);
  g.fillStyle = 'rgba(120, 150, 255, 0.07)';
  g.fillRect(X, Y, TILE, TILE);
  // Reflection streaks
  for (let i = 0; i < TILE; i++) {
    const d = (tx * 16 + i + (lower ? 16 : 0));
    if (d % 37 < 2) for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(200, 252, 255, 0.18)'; g.fillRect(X + ((i + k) % TILE), Y + (lower ? k + 8 : k), 1, 1); }
  }
  // Frame: mullions every other tile, sill at the bottom, header at the top
  const left = !isWindow(tx - 1, ty), right = !isWindow(tx + 1, ty);
  if (left) rect(g, X, Y, 3, TILE, '#2e3766');
  if (right) rect(g, X + TILE - 3, Y, 3, TILE, '#2e3766');
  if (tx % 2 === 0 && !left) rect(g, X, Y, 1, TILE, '#3a4480');
  if (!lower) { rect(g, X, Y, TILE, 3, '#2a2f5a'); rect(g, X, Y, TILE, 1, '#46528e'); }
  else { rect(g, X, Y + 12, TILE, 4, '#1a1e3c'); rect(g, X, Y + 12, TILE, 1, '#7a86c8'); rect(g, X, Y + 13, TILE, 1, '#46528e'); }
}

const FLOOR: Record<RoomDef['floor'], { a: string; b: string; c: string; d: string }> = {
  plate: { a: '#1c2142', b: '#161a36', c: '#262c56', d: '#121530' },
  grate: { a: '#201c2e', b: '#17141f', c: '#2e2840', d: '#3a2018' },
  carpet: { a: '#2c1e4a', b: '#24183e', c: '#3a2a5e', d: '#4a3478' },
  gloss: { a: '#121836', b: '#0e132c', c: '#1c2448', d: '#2a3462' },
  tile: { a: '#20343e', b: '#1a2a34', c: '#2a4450', d: '#36586a' },
  wood: { a: '#3a2830', b: '#302028', c: '#4a3438', d: '#24181e' },
  dark: { a: '#14172e', b: '#101226', c: '#1c2040', d: '#0c0e1e' },
  dust: { a: '#211c34', b: '#1a162a', c: '#2c2644', d: '#3a3456' },
};

function floorTile(g: Ctx, tx: number, ty: number, v: number) {
  const X = tx * TILE, Y = ty * TILE;
  let room = roomOfTile(tx, ty);
  if (!room) room = doorRoom(tx, ty) ?? ROOMS[ROOMS.length - 1];
  const k = room.floor;
  const F = FLOOR[k];
  const r = rng(tx * 7919 + ty * 104729);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    let c = F.a;
    const gx = X + x, gy = Y + y;
    switch (k) {
      case 'plate': case 'dark':
        if (x === 0 || y === 0) c = F.b; else if (x === 1 || y === 1) c = F.c;
        if ((x === 3 || x === 12) && (y === 3 || y === 12)) c = F.c;
        break;
      case 'grate':
        c = (gx % 4 === 0 || gy % 4 === 0) ? F.c : ((gx + gy) % 8 === 2 ? F.d : F.b);
        break;
      case 'carpet': {
        const rm = room;
        const ex = Math.min(gx - rm.x * TILE, (rm.x + rm.w) * TILE - 1 - gx), ey = Math.min(gy - rm.y * TILE, (rm.y + rm.h) * TILE - 1 - gy);
        const e = Math.min(ex, ey);
        if (e >= 0 && e < 6) c = e === 2 || e === 3 ? F.d : F.b;
        else c = ((gx >> 2) + (gy >> 2)) % 2 ? F.a : F.c;
        if (((gx + gy) & 7) === 0 && e >= 6) c = '#5a3a8a';
        break;
      }
      case 'gloss':
        c = (gx - gy * 2) % 48 < 3 && (gx - gy * 2) % 48 >= 0 ? F.d : (x === 0 ? F.b : F.a);
        break;
      case 'tile':
        c = (gx % 8 === 0 || gy % 8 === 0) ? F.b : ((gx >> 3) + (gy >> 3)) % 2 ? F.a : F.c;
        break;
      case 'wood':
        c = gy % 6 === 0 ? F.d : ((gx + (Math.floor(gy / 6) * 11)) % 24 === 0 ? F.d : (gy % 6 === 1 ? F.c : F.a));
        break;
      case 'dust':
        c = (x === 0 || y === 0) ? F.b : F.a;
        if (r() < 0.05) c = F.d;
        break;
    }
    g.fillStyle = c; g.fillRect(gx, gy, 1, 1);
  }
  if (v === 2) { // doorway threshold stripes
    rect(g, X, Y, TILE, TILE, FLOOR.plate.a);
    for (let x = 0; x < TILE; x += 4) rect(g, X + x, Y + 7, 2, 2, '#3a4480');
  }
  // Corridor guide lights
  if ((room.id === 'corridor_a' || room.id === 'corridor_b') && v === 1 && ty === room.y + room.h - 1 && tx % 3 === 0) { rect(g, X + 6, Y + 14, 4, 1, '#5ee8f0'); rect(g, X + 7, Y + 15, 2, 1, '#2a5a7a'); }
}

function doorFrame(g: Ctx, d: { x: number; y: number; w: number; h: number; vertical?: boolean }) {
  const X = d.x * TILE, Y = d.y * TILE;
  if (d.vertical) {
    rect(g, X, Y - 3, d.w * TILE, 3, '#3a4480'); rect(g, X, Y + d.h * TILE, d.w * TILE, 2, '#2a2f5a');
    return;
  }
  for (const side of [-1, 1]) {
    const x = side < 0 ? X - 3 : X + d.w * TILE;
    rect(g, x, Y, 3, d.h * TILE, '#2e3766'); rect(g, x + (side < 0 ? 2 : 0), Y, 1, d.h * TILE, '#46528e');
  }
}

/** The locked archive door, drawn live (it slides open). k = 0 closed … 1 open. */
export function drawArchiveDoor(g: Ctx, k: number, t: number) {
  const d = DOORS.find((x) => x.locked)!;
  const X = d.x * TILE, Y = d.y * TILE, W = d.w * TILE, H = d.h * TILE;
  const slide = Math.round((W / 2) * k);
  for (const side of [0, 1]) {
    const x = side === 0 ? X - slide : X + W / 2 + slide;
    const w = W / 2;
    const cx0 = Math.max(x, X), cx1 = Math.min(x + w, X + W);
    if (cx1 <= cx0) continue;
    rect(g, cx0, Y, cx1 - cx0, H, '#2a2440');
    for (let y = 4; y < H; y += 8) rect(g, cx0, Y + y, cx1 - cx0, 1, '#3a3458');
    rect(g, cx0, Y, cx1 - cx0, 2, '#4a4478');
  }
  if (k < 0.1) {
    rect(g, X + W / 2 - 1, Y, 2, H, INK);
    const on = Math.sin(t * 3) > 0;
    rect(g, X + W / 2 - 3, Y + H - 14, 6, 3, on ? '#ff4a5a' : '#7a1a2a');
    rect(g, X + 4, Y + 18, W - 8, 5, '#1a0c14'); rect(g, X + 5, Y + 19, W - 10, 3, '#5a1424');
  }
}

// ---------------------------------------------------------------------------
// Furniture
// ---------------------------------------------------------------------------

const objCache = new Map<string, HTMLCanvasElement>();

/** Static sprite for an object kind. Anchor = bottom-centre. */
export function objSprite(o: ObjDef): HTMLCanvasElement {
  const key = o.kind + (o.sector ?? '');
  let c = objCache.get(key);
  if (c) return c;
  const [w, h] = OBJ_SIZE[o.kind];
  const base = canvas(w, h);
  const g = ctx2d(base);
  OBJ_PAINT[o.kind](g, w, h, o);
  c = o.kind === 'table' || o.kind === 'pipe' ? base : outline(base, INK);
  objCache.set(key, c);
  return c;
}

const OBJ_SIZE: Record<ObjDef['kind'], [number, number]> = {
  console: [30, 26], helm: [44, 26], table: [128, 44], bench: [36, 14], workbench: [36, 24], reactor: [44, 46], telescope: [20, 30],
  cameras: [48, 34], terminal: [24, 26], relaycore: [28, 30], bunk: [32, 22], vending: [18, 30], plant: [14, 22], crate: [16, 16],
  shelf: [32, 30], specimen: [18, 24], seat: [12, 12], pipe: [10, 120],
};

const STEEL = ['#1a1e36', '#2a3054', '#3e4878', '#5a68a0', '#8a98cc'];

const OBJ_PAINT: Record<ObjDef['kind'], (g: Ctx, w: number, h: number, o: ObjDef) => void> = {
  console(g, w, h) {
    // Angled desk with a screen; the screen colour is drawn live.
    poly(g, [[1, h - 1], [w - 1, h - 1], [w - 2, h - 12], [2, h - 12]], STEEL[2]);
    rect(g, 2, h - 12, w - 4, 2, STEEL[4]); rect(g, 1, h - 3, w - 2, 2, STEEL[0]);
    rect(g, 4, 2, w - 8, h - 15, STEEL[1]); rect(g, 5, 3, w - 10, h - 17, '#081018');
    for (let i = 0; i < 4; i++) rect(g, 5 + i * 5, h - 8, 3, 2, i % 2 ? '#3a4880' : '#2a3460');
  },
  helm(g, w, h) {
    poly(g, [[2, h - 1], [w - 2, h - 1], [w - 6, h - 14], [6, h - 14]], STEEL[2]);
    rect(g, 6, h - 14, w - 12, 2, STEEL[4]);
    rect(g, 4, 1, w - 8, h - 16, STEEL[1]); rect(g, 5, 2, w - 10, h - 18, '#081018');
    ellipse(g, w / 2, h - 7, 5, 3, STEEL[3]); rect(g, w / 2 - 1, h - 9, 2, 4, '#c8d0e0');
  },
  table(g, w, h) {
    // A big oval council table
    ellipse(g, w / 2, h / 2 + 4, w / 2 - 1, h / 2 - 4, '#0a0816');
    ellipse(g, w / 2, h / 2 + 2, w / 2 - 2, h / 2 - 5, (nx, ny, x, y) => {
      const d = nx * nx + ny * ny;
      if (d > 0.86) return '#5a3a2a';
      if (d > 0.8) return '#8a5a3a';
      if (Math.abs(nx) < 0.12 && Math.abs(ny) < 0.3) return (x + y) % 2 ? '#3a2a5a' : '#4a3478';
      return ny < -0.3 ? '#2e2448' : (x + y * 3) % 17 === 0 ? '#3a2e58' : '#261e3e';
    });
    // the star-map inlay in the middle
    for (let i = 0; i < 9; i++) { const a = i * 0.7; px(g, w / 2 + Math.cos(a) * (6 + i * 2), h / 2 + 2 + Math.sin(a) * (3 + i), '#b37ad4'); }
    px(g, w / 2, h / 2 + 2, '#f4eeff');
  },
  bench(g, w, h) {
    rect(g, 1, 3, w - 2, 5, '#3a3060'); rect(g, 1, 3, w - 2, 1, '#6a5aa8'); rect(g, 3, 8, 2, h - 8, STEEL[1]); rect(g, w - 5, 8, 2, h - 8, STEEL[1]);
  },
  workbench(g, w, h) {
    rect(g, 1, 9, w - 2, 5, '#5a4a3a'); rect(g, 1, 9, w - 2, 1, '#8a7050'); rect(g, 2, 14, 2, h - 14, STEEL[1]); rect(g, w - 4, 14, 2, h - 14, STEEL[1]);
    rect(g, 4, 5, 6, 4, '#8a98cc'); rect(g, 13, 6, 4, 3, '#ffc46a'); px(g, 14, 7, '#fff0c0'); rect(g, 20, 3, 2, 6, '#3e4878'); rect(g, 24, 6, 8, 3, '#5a68a0');
    for (let i = 0; i < 3; i++) px(g, 27 + i * 2, 5, '#5ef0c0');
  },
  reactor(g, w, h) {
    rect(g, 4, h - 8, w - 8, 8, STEEL[1]); rect(g, 4, h - 8, w - 8, 1, STEEL[3]);
    rect(g, 10, 4, w - 20, h - 12, '#2a1a20'); rect(g, 12, 6, w - 24, h - 16, '#401818');
    for (let y = 8; y < h - 12; y += 5) rect(g, 10, y, w - 20, 1, STEEL[2]);
    rect(g, 8, 1, w - 16, 4, STEEL[2]); rect(g, 8, 1, w - 16, 1, STEEL[4]);
    rect(g, 1, h - 20, 4, 12, STEEL[2]); rect(g, w - 5, h - 20, 4, 12, STEEL[2]);
  },
  telescope(g, w, h) {
    rect(g, 9, h - 12, 2, 10, STEEL[2]); poly(g, [[4, h - 1], [16, h - 1], [11, h - 4], [9, h - 4]], STEEL[1]);
    poly(g, [[3, 10], [8, 4], [18, 12], [13, 18]], STEEL[3]); poly(g, [[3, 10], [8, 4], [9, 5], [4, 11]], STEEL[4]);
    ellipse(g, 5, 7, 2.5, 2.5, '#5ee8f0'); px(g, 4, 6, '#ffffff');
  },
  cameras(g, w, h) {
    rect(g, 0, 0, w, h - 6, STEEL[1]); rect(g, 0, 0, w, 1, STEEL[3]);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) { rect(g, 2 + c * 15, 2 + r * 12, 14, 10, '#081018'); }
    rect(g, 4, h - 6, w - 8, 6, STEEL[2]); rect(g, 4, h - 6, w - 8, 1, STEEL[4]);
  },
  terminal(g, w, h) {
    rect(g, 3, h - 10, w - 6, 10, STEEL[2]); rect(g, 3, h - 10, w - 6, 1, STEEL[4]);
    rect(g, 2, 1, w - 4, h - 12, STEEL[1]); rect(g, 3, 2, w - 6, h - 14, '#100818');
  },
  relaycore(g, w, h) {
    rect(g, 2, 6, w - 4, h - 6, STEEL[1]); rect(g, 2, 6, w - 4, 1, STEEL[3]);
    ellipse(g, w / 2, 7, w / 2 - 3, 4, STEEL[2]); ellipse(g, w / 2, 6, w / 2 - 6, 2, STEEL[4]);
    for (let i = 0; i < 4; i++) rect(g, 5 + i * 5, 12, 3, h - 16, '#141830');
  },
  bunk(g, w, h) {
    rect(g, 1, 1, w - 2, h - 2, '#3a3050'); rect(g, 2, 3, w - 4, 10, '#c8b8d8'); rect(g, 2, 3, 8, 6, '#f4eeff'); rect(g, 10, 9, w - 12, 4, '#8a6ab0');
    rect(g, 1, h - 5, w - 2, 4, '#241c34');
  },
  vending(g, w, h) {
    rect(g, 1, 1, w - 2, h - 2, '#4a2a5a'); rect(g, 1, 1, w - 2, 2, '#8a5aa8'); rect(g, 3, 4, w - 8, h - 12, '#140a20');
    for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) rect(g, 4 + x * 3, 5 + y * 4, 2, 2, ['#ff7ac8', '#ffc46a', '#5ee8f0'][(x + y) % 3]);
    rect(g, w - 4, 6, 2, 8, '#2a1a3a'); rect(g, 3, h - 7, w - 6, 3, '#0a0610');
  },
  plant(g, w, h) {
    poly(g, [[3, h - 1], [11, h - 1], [12, h - 7], [2, h - 7]], '#5a4a7a');
    for (const [x, y, c] of [[7, 3, '#5ec06a'], [4, 7, '#3a8a50'], [10, 6, '#5ec06a'], [7, 9, '#2f8a5e'], [5, 11, '#5ec06a'], [9, 11, '#3a8a50']] as const) ellipse(g, x, y + 2, 2.5, 3, c);
  },
  crate(g, w, h) {
    rect(g, 1, 1, w - 2, h - 2, '#5a4a3a'); rect(g, 1, 1, w - 2, 2, '#8a7050'); rect(g, 1, h / 2, w - 2, 1, '#3a2e24'); rect(g, w / 2, 3, 1, h - 4, '#3a2e24');
  },
  shelf(g, w, h) {
    rect(g, 1, 1, w - 2, h - 2, '#2a2040');
    for (let s = 0; s < 3; s++) {
      rect(g, 1, 8 + s * 8, w - 2, 1, '#4a3a68');
      for (let i = 0; i < 9; i++) rect(g, 3 + i * 3, 3 + s * 8, 2, 5, ['#6a4a8a', '#8a6aa8', '#4a5a8a', '#a87ac8'][(i + s) % 4]);
    }
  },
  specimen(g, w, h) {
    rect(g, 2, h - 6, w - 4, 6, STEEL[2]); rect(g, 2, h - 6, w - 4, 1, STEEL[4]);
    ellipse(g, w / 2, h - 13, 6, 8, (nx, ny) => (nx < -0.4 ? '#c8fcff' : ny > 0.3 ? '#2a6a6a' : '#3a8a88'));
    ellipse(g, w / 2, h - 12, 2.5, 3, '#8cf0c8'); px(g, w / 2, h - 13, '#e0fff4');
    rect(g, 3, 0, w - 6, 3, STEEL[3]);
  },
  seat(g, w, h) { rect(g, 1, 1, w - 2, h - 2, '#4a3478'); rect(g, 1, 1, w - 2, 2, '#6a4a9a'); },
  pipe(g, w, h) {
    for (let y = 0; y < h; y++) { rect(g, 2, y, 5, 1, y % 12 === 0 ? '#5a68a0' : '#2e3766'); px(g, 3, y, '#46528e'); }
  },
};

/** Live screen content for consoles and terminals. */
export function drawObjLive(g: Ctx, o: ObjDef, sx: number, sy: number, t: number, ownerColor: string | null, state: { sabotaged: boolean; dead: boolean; open?: boolean }) {
  const [w, h] = OBJ_SIZE[o.kind];
  if (o.kind === 'console' || o.kind === 'helm') {
    const x0 = sx + 6, y0 = sy + 4, sw = w - 12, sh = h - 19;
    const col = state.dead ? '#20101a' : state.sabotaged ? (Math.sin(t * 20) > 0 ? '#ff4a5a' : '#401018') : ownerColor ?? '#5a6ab0';
    if (state.sabotaged && !state.dead) { for (let y = 0; y < sh; y++) if (Math.random() < 0.5) rect(g, x0 + Math.floor(Math.random() * 4), y0 + y, sw - 4, 1, col); return; }
    if (state.dead) { rect(g, x0, y0 + sh / 2, sw, 1, '#3a1a24'); return; }
    // A tiny animated sector map
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const v = Math.sin(x * 0.6 + t * 1.4) + Math.cos(y * 0.9 - t);
      if (v > 1.2) px(g, x0 + x, y0 + y, mix(col, '#ffffff', 0.35));
      else if ((x + y + Math.floor(t * 4)) % 9 === 0) px(g, x0 + x, y0 + y, mix(col, '#000000', 0.4));
    }
    rect(g, x0, y0 + sh - 1, Math.round(sw * (0.5 + 0.5 * Math.sin(t))), 1, col);
  } else if (o.kind === 'cameras') {
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      const x0 = sx + 3 + c * 15, y0 = sy + 3 + r * 12;
      const k = (r * 3 + c + Math.floor(t / 3)) % 6;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) if (((x * (k + 3) + y * 7 + Math.floor(t * 8)) % 23) < 3) px(g, x0 + x, y0 + y, '#3a6a5a');
      rect(g, x0 + 1, y0 + 1, 2, 1, Math.sin(t * 4 + c) > 0 ? '#ff4a5a' : '#401018');
    }
  } else if (o.kind === 'terminal') {
    for (let i = 0; i < 4; i++) rect(g, sx + 5, sy + 4 + i * 3, Math.round(6 + 8 * Math.abs(Math.sin(t * 0.7 + i))), 1, '#7997e6');
  } else if (o.kind === 'reactor') {
    const p = 0.5 + 0.5 * Math.sin(t * 2.2);
    for (let y = 0; y < h - 20; y++) for (let x = 0; x < w - 26; x++) if ((x + y * 2 + Math.floor(t * 10)) % 6 < 2 + p * 2) px(g, sx + 13 + x, sy + 7 + y, p > 0.6 ? '#ffc46a' : '#ff8a3a');
  } else if (o.kind === 'relaycore') {
    if (state.dead) { if (Math.sin(t * 9) > 0.7) px(g, sx + 6 + Math.random() * 16, sy + 2 + Math.random() * 6, '#ffc46a'); }
    else for (let i = 0; i < 4; i++) rect(g, sx + 6 + i * 5, sy + 14 + Math.round((Math.sin(t * 3 + i) * 0.5 + 0.5) * (h - 20)), 2, 2, '#5ee8f0');
  }
}

// ---------------------------------------------------------------------------
// Lighting
// ---------------------------------------------------------------------------

export interface Lamp { x: number; y: number; r: number; color: string; k: number }

export function lamps(): Lamp[] {
  const out: Lamp[] = [];
  for (const r of ROOMS) {
    const cx = (r.x + r.w / 2) * TILE, cy = (r.y + r.h / 2) * TILE;
    if (r.id.startsWith('corridor')) {
      for (let x = r.x + 3; x < r.x + r.w; x += 8) out.push({ x: x * TILE, y: (r.y + 1) * TILE, r: 70, color: r.light, k: 0.55 });
    } else {
      out.push({ x: cx, y: cy, r: Math.max(r.w, r.h) * TILE * 0.62, color: r.light, k: 0.75 });
    }
  }
  for (const o of OBJECTS) {
    if (o.kind === 'console' || o.kind === 'helm' || o.kind === 'terminal' || o.kind === 'cameras') out.push({ x: o.x, y: o.y - 8, r: 34, color: '#7ad8ff', k: 0.5 });
    if (o.kind === 'reactor') out.push({ x: o.x, y: o.y - 18, r: 70, color: '#ff9a40', k: 0.9 });
    if (o.kind === 'vending') out.push({ x: o.x, y: o.y - 10, r: 30, color: '#ff7ac8', k: 0.6 });
  }
  // Starlight through the big windows
  for (let x = 24; x <= 60; x += 4) if (isWindow(x, 2)) out.push({ x: x * TILE + 8, y: 3 * TILE + 8, r: 46, color: '#caa9f3', k: 0.5 });
  return out;
}

/** Bake the light map: dark ambient + additive pools. Multiply it over the scene. */
export function bakeLightMap(): HTMLCanvasElement {
  const c = canvas(MAP_W * TILE, MAP_H * TILE);
  const g = c.getContext('2d')!;
  g.fillStyle = '#3c3a66';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'lighter';
  for (const l of lamps()) {
    const grd = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
    const [r, gg, b] = [parseInt(l.color.slice(1, 3), 16), parseInt(l.color.slice(3, 5), 16), parseInt(l.color.slice(5, 7), 16)];
    grd.addColorStop(0, `rgba(${r},${gg},${b},${0.75 * l.k})`);
    grd.addColorStop(0.5, `rgba(${r},${gg},${b},${0.3 * l.k})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
  }
  // Windows and glass stay fully lit so the space backdrop isn't dimmed.
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#ffffff';
  for (let ty = 1; ty <= 2; ty++) for (let tx = 0; tx < MAP_W; tx++) if (isWindow(tx, ty)) g.fillRect(tx * TILE, ty * TILE, TILE, TILE);
  return c;
}

export { glow };
