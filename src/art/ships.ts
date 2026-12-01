import { ellipse, glow, line, mix, px, rect, sprite, type Ctx } from '../engine/paint';
import { C } from './palette';

/**
 * Ships and stations. Each power has its own silhouette language:
 *  Concord  – clean white/teal wedges
 *  Vanta    – long dark needles with neon running lights
 *  Halcyon  – boxy freighters with amber lamps
 *  Mirrow   – grown, glowing seed-pods
 *  Drift    – tiny drifting medusae with trailing filaments
 *  Sela     – moth-winged arks (refugees)
 */
const O = C.ink;

export const SHIPS = {
  concord: sprite([
    '...oo.........',
    '..oLLoo.......',
    '.oLLLLMoo.....',
    'oLLLMMMMMoocC.',
    'oMMMMMMMMMMMCo',
    'oDDDMMMMMoocC.',
    '.oDDDDMoo.....',
    '..oDDoo.......',
    '...oo.........',
  ], { o: O, L: '#eef4ff', M: '#9aa8e0', D: '#45528f', c: '#5ee8f0', C: '#c8fcff' }),
  vanta: sprite([
    '..........oo.......',
    '.....oooooVVo......',
    '..ooVVVVVVVVVoo....',
    'ooVVVVVVVVVVVVVVppP',
    '..ooVVVVVVVVVoo....',
    '.....oooooVVo......',
    '..........oo.......',
  ], { o: O, V: '#2e1a52', p: '#ff5fb4', P: '#ffb8e2' }),
  halcyon: sprite([
    '.oooooooooooooo.',
    'oRRRRRRRRRRRRRRo',
    'oRrrRRRrrRRRrrRoy',
    'oRRRRRRRRRRRRRRo',
    'oDDDDDDDDDDDDDDo',
    '.ooo.oo..oo.ooo.',
  ], { o: O, R: '#a85a34', r: '#ffc46a', D: '#6e3424', y: '#ff8a3a' }),
  mirrow: sprite([
    '.....ggg......',
    '...ggGGGgg....',
    '..gGGWGGGGg...',
    '.gGGWWGGGGGgL.',
    'gGGGGGGGGGGGgL',
    '.gGGGGGGGGGg..',
    '..ggGGGGGgg...',
    '....gggg......',
  ], { g: '#1e5a4a', G: '#5ec87a', W: '#e4ffd0', L: '#a8f0a0' }),
  drift: sprite([
    '..pppp..',
    '.pPPPPp.',
    'pPPWWPPp',
    'pPPPPPPp',
    '.p.p.p.p',
    '.p..p..p',
    '..p.p.p.',
  ], { p: '#6a3fa0', P: '#b48ae6', W: '#f4eeff' }),
};

export type ShipKind = keyof typeof SHIPS;

export function drawShip(g: Ctx, kind: ShipKind, x: number, y: number, t: number, dir = 1) {
  const img = SHIPS[kind];
  const trail = kind === 'mirrow' ? '#a8f0a0' : kind === 'vanta' ? C.pink : kind === 'halcyon' ? '#ff8a3a' : kind === 'drift' ? '#b48ae6' : C.cyan;
  const cy = Math.round(y + img.height / 2);
  if (kind !== 'drift') for (let i = 1; i < 14; i++) {
    if ((i + Math.floor(t * 16)) % 3 === 0) continue;
    px(g, dir > 0 ? x - i : x + img.width + i - 1, cy, i < 3 ? C.white : mix(trail, C.ink, i / 16));
  }
  g.save();
  if (dir < 0) { g.translate(Math.round(x) * 2 + img.width, 0); g.scale(-1, 1); }
  g.drawImage(img, Math.round(x), Math.round(y + (kind === 'drift' ? Math.sin(t * 2) * 2 : 0)));
  g.restore();
}

/** The Sela: moth-winged arks, wings beating slowly. */
export function drawSela(g: Ctx, x: number, y: number, t: number, big = false) {
  const s = big ? 1.4 : 1;
  const flap = Math.sin(t * 2.4) * 0.5 + 0.5;
  glow(g, x, y, 1, 9 * s, '#b8a0ea', 0.25);
  for (const side of [-1, 1]) {
    const wy = y + side * (2 + flap * 3) * s;
    ellipse(g, x - 1, wy, 6 * s, (2.2 + flap * 1.2) * s, (nx, ny, px_, py_) => {
      const d = Math.hypot(nx + 0.2, ny);
      if (d < 0.35) return C.cyanHi;
      if (d < 0.55) return '#36a8c8';
      return (px_ + py_) % 3 === 0 ? '#b896d8' : '#8e74c0';
    });
  }
  ellipse(g, x + 1, y, 4 * s, 1.4 * s, (nx) => (nx > 0.4 ? C.white : '#e0ccf2'));
  px(g, x + 5 * s, y - 1, '#b896d8'); px(g, x + 6 * s, y - 2, '#b896d8');
}

/**
 * The orbital station from the reference: olive-grey modules, coral window
 * strips, pipes, antennae and a tall vertical spine. Built from shaded
 * modules so it reads as architecture, not noise.
 */
export function drawBigStation(g: Ctx, x: number, y: number, t: number, alert = false) {
  const P = ['#1c201c', '#2e342e', '#464e46', '#5e685c', '#7a8676', '#98a490', '#b8c4b0'];
  const win = alert && Math.sin(t * 8) > 0 ? C.red : '#ff6a5a';
  const mod = (mx: number, my: number, w: number, h: number) => {
    rect(g, x + mx - 1, y + my - 1, w + 2, h + 2, O);
    rect(g, x + mx, y + my, w, h, P[3]);
    rect(g, x + mx, y + my, w, Math.max(1, Math.floor(h / 3)), P[4]);
    rect(g, x + mx, y + my, w, 1, P[6]);
    rect(g, x + mx, y + my + h - Math.max(1, Math.floor(h / 4)), w, Math.max(1, Math.floor(h / 4)), P[2]);
    rect(g, x + mx + w - 1, y + my, 1, h, P[1]);
    // panel lines
    for (let i = 6; i < w - 2; i += 7) rect(g, x + mx + i, y + my + 1, 1, h - 2, P[2]);
  };
  // Spine (tall, to the right)
  mod(96, -40, 12, 120);
  rect(g, x + 92, y - 44, 20, 6, P[1]); mod(92, -44, 20, 5);
  // Main hull
  mod(10, 6, 92, 22);
  mod(0, 10, 12, 14);
  mod(22, -6, 26, 12);
  mod(58, -12, 14, 18);
  mod(46, 28, 40, 10);
  mod(30, 28, 6, 18); mod(38, 28, 6, 18);
  // Cylinder tank (left), round-shaded
  for (let i = 0; i < 14; i++) rect(g, x - 12 + i, y + 8, 1, 18, mix(P[5], P[1], Math.abs(i - 4) / 10));
  rect(g, x - 12, y + 8, 14, 1, P[6]); rect(g, x - 12, y + 25, 14, 1, O);
  // Dark pipe curls on top
  for (let i = 0; i < 20; i++) { px(g, x + 26 + i, y - 8 - Math.round(Math.sin(i * 0.35) * 3), P[0]); px(g, x + 26 + i, y - 9 - Math.round(Math.sin(i * 0.35) * 3), P[2]); }
  // Windows
  for (let i = 0; i < 12; i++) if ((i * 7 + Math.floor(t)) % 13) rect(g, x + 16 + i * 7, y + 14, 3, 2, win);
  for (let i = 0; i < 14; i++) if (i % 3 !== 1) rect(g, x + 100, y - 34 + i * 8, 3, 2, win);
  rect(g, x + 50, y + 31, 6, 2, win); rect(g, x + 62, y + 31, 10, 2, win); rect(g, x + 60, y - 8, 4, 3, win);
  // Antennae
  for (const [ax, h] of [[28, 18], [34, 10], [64, 24], [70, 14]] as const) {
    line(g, x + ax, y - 13, x + ax, y - 13 - h, P[2]);
    if (Math.sin(t * 2 + ax) > 0.5) px(g, x + ax, y - 14 - h, C.red);
  }
  // Running lights
  if (Math.sin(t * 3) > 0) { px(g, x - 13, y + 16, C.cyan); px(g, x + 112, y + 70, C.cyan); }
}
