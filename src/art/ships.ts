import { glow, line, mix, px, rect, sprite, type Ctx } from '../engine/paint';
import { C } from './palette';

/**
 * Ships and stations. Each civilisation has a distinct silhouette language:
 *  Concord  – clean white/teal wedges
 *  Vanta    – long dark needles with neon pink running lights
 *  Halcyon  – boxy rust freighters
 *  Mirrow   – grown, glowing seed-pods (they don't build ships, they grow them)
 */

const O = C.ink;

export const SHIPS = {
  concord: sprite([
    '..oo......',
    '.oLLoo....',
    'oLLLMMoo..',
    'oMMMMMMcCo',
    'oDDMMMoo..',
    '.oDDoo....',
    '..oo......',
  ], { o: O, L: '#e8f0ff', M: '#9aa8e0', D: '#45528f', c: '#5ee8f0', C: '#c8fcff' }),
  vanta: sprite([
    '.........oo.....',
    '....ooooovvo....',
    'oooVVVVVVVVVVppP',
    '....ooooovvo....',
    '.........oo.....',
  ], { o: O, v: '#4a2f7e', V: '#2e1a52', p: '#ff5fb4', P: '#ffb8e2' }),
  halcyon: sprite([
    '.oooooooooo..',
    'oRRRRRRRRRRo.',
    'oRrrRRrrRRRoy',
    'oDDDDDDDDDDo.',
    '.oo....oo....',
  ], { o: O, R: '#a85a34', r: '#ffc46a', D: '#6e3424', y: '#ff8a3a' }),
  mirrow: sprite([
    '....ggg.....',
    '..ggGGGgg...',
    '.gGGWGGGGg..',
    'gGGWWGGGGGgL',
    '.gGGGGGGGg..',
    '..ggGGGgg...',
    '....ggg.....',
  ], { g: '#1e5a4a', G: '#5ec87a', W: '#e4ffd0', L: '#a8f0a0' }),
};

export type ShipKind = keyof typeof SHIPS;

/** Draw a ship with an engine trail. dir: 1 = facing right, -1 = facing left. */
export function drawShip(g: Ctx, kind: ShipKind, x: number, y: number, t: number, dir = 1) {
  const img = SHIPS[kind];
  const trail = kind === 'mirrow' ? '#a8f0a0' : kind === 'vanta' ? C.pink : kind === 'halcyon' ? '#ff8a3a' : C.cyan;
  const cy = Math.round(y + img.height / 2);
  for (let i = 1; i < 10; i++) {
    if ((i + Math.floor(t * 16)) % 3 === 0) continue;
    const tx = dir > 0 ? x - i : x + img.width + i - 1;
    px(g, tx, cy - (kind === 'vanta' ? 1 : 0), i < 3 ? C.white : mix(trail, C.ink, i / 12));
  }
  g.save();
  if (dir < 0) { g.translate(Math.round(x) * 2 + img.width, 0); g.scale(-1, 1); }
  g.drawImage(img, Math.round(x), Math.round(y));
  g.restore();
  if (kind === 'mirrow' && Math.sin(t * 3 + x) > 0.3) px(g, x + 4 * dir + (dir < 0 ? img.width - 8 : 0), y + 3, C.white);
}

/**
 * The orbital station from the reference art: pale olive modules, red
 * window strips, antennae and a tall vertical spine. Built from shaded
 * modules so it reads as deliberate architecture, not noise.
 */
export function drawStation(g: Ctx, x: number, y: number, t: number, opts: { alert?: boolean; dark?: boolean } = {}) {
  const light = opts.dark ? '#5a6070' : '#b8c4b0', mid = opts.dark ? '#3a4050' : '#7a8a80', dark = opts.dark ? '#22262e' : '#4a5658';
  const win = opts.dark ? '#3a2a30' : opts.alert && Math.sin(t * 8) > 0 ? '#ff4a5a' : '#e04a4a';
  const mod = (mx: number, my: number, w: number, h: number) => {
    rect(g, x + mx - 1, y + my - 1, w + 2, h + 2, O);
    rect(g, x + mx, y + my, w, h, mid);
    rect(g, x + mx, y + my, w, 1, light);
    rect(g, x + mx, y + my + h - 1, w, 1, dark);
    rect(g, x + mx + w - 1, y + my, 1, h, dark);
  };
  // Spine
  mod(52, -26, 7, 70);
  // Main hull
  mod(6, 4, 58, 12);
  mod(0, 6, 8, 8);
  mod(14, -2, 14, 7);
  mod(34, 16, 20, 6);
  mod(40, -6, 8, 10);
  // Cylinder pods
  for (const [mx, my] of [[18, 16], [24, 16]] as const) mod(mx, my, 4, 10);
  // Window strips
  for (let i = 0; i < 9; i++) if ((i * 7 + Math.floor(t)) % 11) px(g, x + 10 + i * 5, y + 9, win);
  for (let i = 0; i < 12; i++) if (i % 3 !== 1) px(g, x + 55, y - 22 + i * 5, win);
  rect(g, x + 36, y + 18, 3, 1, win); rect(g, x + 44, y + 18, 5, 1, win);
  // Antennae
  for (const [ax, h] of [[18, 10], [22, 6], [44, 14]] as const) {
    line(g, x + ax, y - 2, x + ax, y - 2 - h, dark);
    if (Math.sin(t * 2 + ax) > 0.6) px(g, x + ax, y - 3 - h, opts.dark ? dark : C.red);
  }
  // Pipes
  line(g, x + 30, y + 3, x + 40, y + 3, dark);
  rect(g, x + 28, y - 4, 2, 3, O);
}

/** A thin dithered beam, used for docking lights and orbital strikes. */
export function beam(g: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, width = 1) {
  for (let w = -width; w <= width; w++) line(g, x0 + w, y0, x1 + w, y1, w === 0 ? C.white : color);
  glow(g, x1, y1, 1, 6 + width * 3, color, 0.6);
}
