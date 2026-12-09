import { H, W, bayer, canvas, ctx2d, ellipse, glow, line, mix, outline, poly, px, ramp, rect, type Ctx } from '../engine/paint';
import { rng } from '../engine/rng';
import type { Scene } from '../engine/stage';
import type { CharId, RoomId, Variant } from '../game/types';
import { burst } from './fx';
import { C, R } from './palette';
import { drawPlanet } from './planets';
import { drawSela, drawShip } from './ships';

/**
 * The interior of the ELYSIUM, seen in cross-section like a dollhouse.
 * Each room is a baked background (per room + era variant) plus animated
 * props, NPCs and the delegates walking on a perspective floor.
 */

export const FLOOR_TOP = 182;
export const FLOOR_BOT = 262;

interface Theme { wall: string[]; trim: string; light: string; floor: string[] }
const THEMES: Record<RoomId, Theme> = {
  hall: { wall: ['#0b0f22', '#141a38', '#1f2650', '#2e3470'], trim: '#d0943a', light: C.cyan, floor: ['#0d0b1e', '#151233', '#1f1a4a', '#2c2766'] },
  archive: { wall: ['#1e0f12', '#3a1e1a', '#5a3034', '#6e3424'], trim: '#d8904a', light: C.amber, floor: ['#1e1418', '#2a1810', '#3a2228', '#5a3418'] },
  observatory: { wall: ['#0d0b1e', '#151233', '#251d55', '#3a2a78'], trim: '#b896d8', light: '#b896d8', floor: ['#0d0b1e', '#151233', '#1f1a4a', '#2e1a52'] },
  menagerie: { wall: ['#0a1c1e', '#12302e', '#1e5040', '#2f5a3e'], trim: '#c8d890', light: '#a8f0a0', floor: ['#1e1418', '#3a2a18', '#5a4020', '#7a5a28'] },
  engine: { wall: ['#1e0610', '#2a1010', '#3a1e1a', '#5a2a1a'], trim: '#ff8a3a', light: C.red, floor: ['#151814', '#1e221e', '#2e332c', '#40463c'] },
  vault: { wall: ['#05080f', '#0e2033', '#123a3a', '#163a5a'], trim: '#5ec87a', light: '#5ec87a', floor: ['#05080f', '#0a0f1a', '#101828', '#18233a'] },
  crawl: { wall: ['#07060f', '#0e0a10', '#1e1418', '#2a1e1a'], trim: '#6e3424', light: '#c86a40', floor: ['#07060f', '#0e0a10', '#1e1418', '#2a2224'] },
};

// ---- the shell -------------------------------------------------------------------

function shell(g: Ctx, room: RoomId, doors: { left: boolean; right: boolean }) {
  const th = THEMES[room];
  const low = room === 'crawl';
  const top = low ? 40 : 16;
  // Ceiling
  rect(g, 0, 0, W, top, '#05080f');
  for (let x = 0; x < W; x += 1) { px(g, x, top - 5, '#1e221e'); px(g, x, top - 4, '#40463c'); px(g, x, top - 3, '#2e332c'); }
  for (let x = 30; x < W; x += 80) { rect(g, x, 0, 6, top - 2, '#1e221e'); rect(g, x + 1, 0, 1, top - 2, '#40463c'); }
  // Back wall: vertical gradient panels
  for (let y = top; y < FLOOR_TOP; y++) for (let x = 0; x < W; x++) {
    const v = 0.25 + ((y - top) / (FLOOR_TOP - top)) * 0.55 + (x % 60 < 2 ? -0.3 : 0);
    px(g, x, y, ramp(th.wall, v, x, y, 0.6));
  }
  // Ribs + rivets
  for (let x = 0; x < W; x += 60) {
    rect(g, x, top, 3, FLOOR_TOP - top, th.wall[0]); rect(g, x + 3, top, 1, FLOOR_TOP - top, th.wall[3]);
    for (let y = top + 8; y < FLOOR_TOP; y += 18) { px(g, x + 6, y, th.wall[3]); px(g, x + 54, y, th.wall[3]); }
  }
  // Trim + light strip
  rect(g, 0, top + 2, W, 1, mix(th.light, th.wall[0], 0.4));
  rect(g, 0, FLOOR_TOP - 22, W, 2, mix(th.trim, th.wall[0], 0.5)); rect(g, 0, FLOOR_TOP - 22, W, 1, th.trim);
  rect(g, 0, FLOOR_TOP - 4, W, 4, th.wall[0]);
  // Floor in perspective
  const vx = W / 2, vy = 40;
  for (let y = FLOOR_TOP; y < H; y++) for (let x = 0; x < W; x++) {
    const d = (y - FLOOR_TOP) / (H - FLOOR_TOP);
    px(g, x, y, ramp(th.floor, 0.2 + d * 0.65, x, y, 0.7));
  }
  for (let i = 0, y = FLOOR_TOP + 2; y < H; i++, y += 3 + i * 2.2) line(g, 0, y, W, y, th.floor[0]);
  for (let k = -10; k <= 10; k++) {
    const xb = vx + k * 60;
    const t0 = (FLOOR_TOP - vy) / (H - vy);
    line(g, vx + (xb - vx) * t0, FLOOR_TOP, xb, H, th.floor[0]);
  }
  rect(g, 0, FLOOR_TOP, W, 1, th.floor[3]);
  // Doors at the ends of the ring
  for (const side of ['left', 'right'] as const) {
    if (!doors[side]) continue;
    const x = side === 'left' ? 0 : W - 24;
    rect(g, x, top + 50, 24, FLOOR_TOP - top - 48, '#05080f');
    rect(g, side === 'left' ? 22 : W - 24, top + 48, 2, FLOOR_TOP - top - 46, th.trim);
    rect(g, x, top + 48, 24, 2, th.trim);
    for (let i = 0; i < 3; i++) {
      const cy = top + 90 + i * 12, cx = side === 'left' ? 10 : W - 12;
      line(g, cx + (side === 'left' ? 3 : -3), cy - 4, cx, cy, mix(th.light, '#05080f', 0.3));
      line(g, cx, cy, cx + (side === 'left' ? 3 : -3), cy + 4, mix(th.light, '#05080f', 0.3));
    }
  }
}

function windowView(g: Ctx, x: number, y: number, w: number, h: number, v: Variant, seed: number, frame: string) {
  rect(g, x - 3, y - 3, w + 6, h + 6, '#05080f');
  rect(g, x - 2, y - 2, w + 4, h + 4, frame);
  const r = rng(seed);
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) px(g, xx, yy, ramp(R.deep, 0.05 + ((yy - y) / h) * 0.25 + Math.max(0, 0.4 - Math.hypot(xx - x - w * 0.7, yy - y - h * 0.3) / w), xx, yy));
  for (let i = 0; i < (w * h) / 60; i++) px(g, x + r() * w, y + r() * h, r() > 0.8 ? C.white : '#8e74c0');
  if (v === 'A') {
    // The Moon with Sela domes glowing on it
    ellipse(g, x + w * 0.3, y + h + 10, w * 0.35, h * 0.55, (nx, ny, px_, py_) => ramp(R.slate, 0.6 - nx * 0.25 - ny * 0.4, px_, py_));
    for (let i = 0; i < 6; i++) { const dx = x + w * 0.12 + i * w * 0.07, dy = y + h * 0.62 + Math.abs(i - 2.5) * 2; ellipse(g, dx, dy, 3, 2, i > 3 ? '#e0ccf2' : C.cyanHi); }
  } else if (v === 'B') {
    for (let i = 0; i < 3; i++) {
      const px0 = x + w * (0.2 + i * 0.3), py0 = y + h * (0.4 + (i % 2) * 0.25);
      ellipse(g, px0, py0, 5 + i, 5 + i, (nx, ny, a, b) => ramp(i === 1 ? R.rust : R.ice, 0.6 - nx * 0.3 - ny * 0.3, a, b));
      line(g, px0, py0 - 6 - i, px0, py0 - 13 - i, '#d4d4e6');
      rect(g, px0 + 1, py0 - 13 - i, 4, 3, [C.red, C.amber, C.cyan][i]);
    }
  }
}

// ---- props per room ------------------------------------------------------------------

function hall(g: Ctx, v: Variant) {
  windowView(g, 150, 30, 180, 56, v, 11, '#d0943a');
  // Council table (back edge) and chairs
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + (i / 6) * Math.PI;
    const cx = 240 + Math.cos(a) * 74, cy = 180 + Math.sin(a) * 12;
    rect(g, cx - 5, cy - 18, 10, 18, '#1f2650'); rect(g, cx - 5, cy - 18, 10, 2, v === 'A' && i % 2 ? '#b896d8' : '#d0943a');
    if (v === 'A' && i % 2) { line(g, cx - 5, cy - 18, cx - 10, cy - 26, '#8e74c0'); line(g, cx + 5, cy - 18, cx + 10, cy - 26, '#8e74c0'); }
  }
  ellipse(g, 240, 196, 70, 16, (nx, ny, x, y) => ramp(['#0b0f22', '#141a38', '#2e3470', '#4a4a8e', '#8e74c0'], 0.55 - ny * 0.4 - Math.abs(nx) * 0.2, x, y));
  ellipse(g, 240, 194, 64, 12, (_nx, ny, x, y) => ramp(['#141a38', '#1f2650', '#2e3470'], 0.5 - ny * 0.3, x, y));
  rect(g, 228, 196, 24, 22, '#0b0f22'); rect(g, 226, 214, 28, 3, '#2e3470');
  // Kettle's counter
  rect(g, 40, 160, 60, 22, '#3a1e1a'); rect(g, 40, 160, 60, 3, '#d0943a'); rect(g, 44, 166, 52, 14, '#2a1010');
  // Charter case
  rect(g, 382, 72, 44, 58, '#05080f'); rect(g, 384, 74, 40, 54, '#141a38');
  rect(g, 390, 80, 28, 40, '#f0e0c0'); for (let y = 84; y < 116; y += 4) line(g, 393, y, 415, y, '#9a6028');
  line(g, 393, 100, 415, 100, C.red);
  rect(g, 382, 72, 44, 1, '#d0943a');
  if (v === 'A') {
    // Protest flyer
    rect(g, 112, 54, 44, 40, '#e0ccf2'); rect(g, 116, 60, 36, 6, '#a01832'); rect(g, 116, 70, 28, 3, '#3a1e1a'); rect(g, 116, 76, 32, 3, '#3a1e1a');
    ellipse(g, 146, 86, 4, 4, (nx, ny) => (Math.hypot(nx, ny) > 0.6 ? '#a01832' : '#3a1e1a'));
  }
  if (v === 'B') {
    // War-time banners
    for (const [x, c] of [[110, C.red], [432, C.amber]] as const) { rect(g, x, 30, 26, 60, c); rect(g, x + 4, 40, 18, 18, mix(c, '#05080f', 0.5)); poly(g, [[x, 90], [x + 13, 82], [x + 26, 90]], '#141a38'); }
  }
}

function archive(g: Ctx, v: Variant) {
  const r = rng(v === 'B' ? 9 : 4);
  for (let sx = 30; sx < 470; sx += 110) {
    if (sx > 250 && sx < 380) continue;
    rect(g, sx, 30, 100, 132, '#2a1010');
    for (let shelf = 0; shelf < 5; shelf++) {
      const sy = 34 + shelf * 26;
      rect(g, sx, sy + 22, 100, 3, '#6e3424');
      let bx = sx + 3;
      while (bx < sx + 96) {
        const bw = 3 + Math.floor(r() * 4), bh = 12 + Math.floor(r() * 9);
        const empty = v === 'B' && r() < 0.5;
        if (!empty) {
          const glowBook = v === 'A' && r() < 0.35;
          rect(g, bx, sy + 22 - bh, bw, bh, glowBook ? (r() < 0.5 ? C.cyanHi : '#e0ccf2') : [R.rust[3], R.ash[4], '#2a5aa0', '#3a7a50', R.violet[3]][Math.floor(r() * 5)]);
          px(g, bx, sy + 22 - bh, '#f0c070');
        }
        bx += bw + 1;
      }
    }
  }
  // Chains over the forbidden shelf
  for (let i = 0; i < 2; i++) for (let x = 36; x < 128; x += 4) { const y = 70 + i * 50 + Math.round(Math.sin((x - 36) / 92 * Math.PI) * 8); px(g, x, y, '#a8a8c0'); px(g, x + 1, y, '#4a4a60'); }
  rect(g, 70, 150, 26, 12, '#d8904a'); rect(g, 73, 153, 20, 2, '#2a1010');
  // Lectern with scroll
  poly(g, [[176, 210], [180, 172], [200, 172], [204, 210]], '#3a1e1a');
  poly(g, [[170, 172], [210, 172], [204, 160], [176, 160]], '#6e3424');
  rect(g, 178, 156, 24, 8, '#f0e0c0'); for (let x = 180; x < 200; x += 3) px(g, x, 159, v === 'A' ? C.cyan : '#3a1e1a');
  // Reading desk + lamp
  rect(g, 392, 160, 48, 6, '#6e3424'); rect(g, 396, 166, 4, 30, '#3a1e1a'); rect(g, 432, 166, 4, 30, '#3a1e1a');
  line(g, 426, 160, 420, 132, '#9a6028'); poly(g, [[408, 132], [432, 132], [426, 122], [414, 122]], '#d8904a');
  glow(g, 420, 150, 2, 26, '#ffc46a', 0.35);
}

function observatory(g: Ctx, v: Variant) {
  // The great dome window
  for (let y = 16; y < 150; y++) for (let x = 40; x < 440; x++) {
    const nx = (x - 240) / 200, ny = (y - 150) / 134;
    if (nx * nx + ny * ny > 1) continue;
    px(g, x, y, ramp(R.deep, 0.1 + (1 - (y - 16) / 134) * 0.25 + Math.max(0, 0.35 - Math.hypot(x - 330, y - 50) / 160), x, y));
  }
  const r = rng(77);
  for (let i = 0; i < 260; i++) { const x = 40 + r() * 400, y = 16 + r() * 134; const nx = (x - 240) / 200, ny = (y - 150) / 134; if (nx * nx + ny * ny < 1) px(g, x, y, r() > 0.85 ? C.white : r() > 0.5 ? '#8e74c0' : '#4a4a8e'); }
  for (let a = Math.PI; a <= Math.PI * 2; a += 0.004) { px(g, 240 + Math.cos(a) * 200, 150 + Math.sin(a) * 134, '#b896d8'); px(g, 240 + Math.cos(a) * 201, 150 + Math.sin(a) * 135, '#05080f'); }
  for (let k = 1; k < 6; k++) { const a = Math.PI + (k / 6) * Math.PI; line(g, 240, 150, 240 + Math.cos(a) * 200, 150 + Math.sin(a) * 134, '#2e1a52'); }
  if (v === 'e1') for (let i = 0; i < 9; i++) glow(g, 300 + i * 12, 40 + (i % 3) * 9, 0, 3, '#e0ccf2', 0.8);
  if (v === 'A') ellipse(g, 120, 70, 30, 30, (nx, ny, x, y) => ramp(R.slate, 0.6 - nx * 0.3 - ny * 0.3, x, y));
  if (v === 'A') for (let i = 0; i < 5; i++) ellipse(g, 104 + i * 8, 80 + (i % 2) * 3, 2, 1.5, C.cyanHi);
  // Telescope
  rect(g, 136, 176, 28, 8, '#2e332c'); line(g, 150, 176, 138, 204, '#40463c'); line(g, 150, 176, 162, 204, '#40463c'); line(g, 150, 176, 150, 206, '#40463c');
  poly(g, [[118, 140], [124, 132], [188, 102], [192, 110], [156, 160], [146, 176], [138, 170]], '#565c4e');
  poly(g, [[120, 140], [124, 134], [186, 104], [188, 108]], '#8a907e');
  ellipse(g, 190, 106, 4, 6, '#c8fcff');
  // Star-glass (Vera's echo) frame
  rect(g, 410, 42, 30, 60, '#1a1030'); rect(g, 412, 44, 26, 56, '#2e1a52');
}

function menagerie(g: Ctx, v: Variant) {
  // Stalls
  for (let x = 30; x < 210; x += 60) { rect(g, x, 100, 56, 80, '#3a2a18'); rect(g, x, 100, 56, 3, '#7a5a28'); for (let y = 110; y < 178; y += 10) rect(g, x, y, 56, 1, '#2a1e10'); }
  // Salon: mirror, pole, posters
  rect(g, 340, 50, 60, 70, '#05080f'); rect(g, 342, 52, 56, 66, '#3a5080'); line(g, 346, 56, 360, 70, '#a8c8e8'); line(g, 350, 56, 370, 76, '#6a8ab8');
  for (let y = 40; y < 180; y++) { px(g, 420, y, Math.floor(y / 4) % 2 ? C.red : C.white); px(g, 421, y, Math.floor((y + 1) / 4) % 2 ? C.red : C.white); }
  ellipse(g, 420.5, 38, 3, 3, '#d4d4e6');
  // Salon chair
  rect(g, 356, 150, 40, 8, '#a01832'); rect(g, 360, 120, 32, 32, '#e02a44'); rect(g, 360, 120, 32, 2, '#ff6a7a'); rect(g, 372, 158, 8, 22, '#7a7a94');
  // Hay
  ellipse(g, 245, 214, 32, 14, (nx, ny, x, y) => ((x * 3 + y * 7) % 5 === 0 ? '#fff0c0' : ramp(R.haze, 0.6 - ny * 0.4 - nx * 0.1, x, y)));
  if (v === 'B') for (const x of [40, 100]) { rect(g, x, 40, 34, 44, '#1e5040'); rect(g, x + 3, 44, 28, 10, C.red); rect(g, x + 3, 58, 22, 3, '#c8d890'); }
  if (v === 'A') for (const [x, y] of [[60, 40], [150, 56]] as const) drawSela(g, x, y, 0, false);
}

function engine(g: Ctx, v: Variant) {
  // Reactor column
  for (let y = 16; y < FLOOR_TOP; y++) for (let x = 205; x < 275; x++) {
    const nx = (x - 240) / 35;
    px(g, x, y, ramp(R.rust, 0.6 - nx * 0.4 + (y % 12 < 2 ? -0.2 : 0), x, y));
  }
  rect(g, 196, 16, 88, 10, '#3a1e1a'); rect(g, 196, FLOOR_TOP - 12, 88, 12, '#3a1e1a');
  // Pipes
  for (const [y, c] of [[50, '#6e3424'], [64, '#a85a34'], [120, '#6e3424']] as const) { rect(g, 0, y, 205, 5, c); rect(g, 275, y, W - 275, 5, c); rect(g, 0, y, W, 1, '#d8904a'); }
  // Capacitor housing + levers
  rect(g, 86, 100, 50, 96, '#2e332c'); rect(g, 88, 102, 46, 4, '#565c4e');
  for (const [i, c] of [[0, C.red], [1, '#5ec87a'], [2, '#36a8c8']] as const) { rect(g, 146 + i * 9, 150, 4, 20, '#40463c'); rect(g, 145 + i * 9, 146, 6, 6, c); }
  // Log console
  rect(g, 318, 118, 38, 50, '#1e221e'); rect(g, 322, 122, 30, 20, '#0a1c1e'); for (let y = 125; y < 140; y += 3) line(g, 324, y, 324 + ((y * 7) % 22), y, '#ff8a3a');
  // Vent
  rect(g, 390, 186, 50, 36, '#151814'); for (let y = 190; y < 220; y += 5) rect(g, 394, y, 42, 2, '#40463c');
  rect(g, 433, 200, 4, 6, C.amber);
  if (v === 'A') { line(g, 300, 160, 360, 160, '#36a8c8'); rect(g, 326, 154, 14, 10, '#6a6470'); px(g, 332, 158, C.red); }
  if (v === 'B') rect(g, 0, 140, W, 2, C.red);
}

function vault(g: Ctx, v: Variant) {
  const r = rng(5);
  for (const x0 of [20, 330, 380, 430]) {
    rect(g, x0, 40, 40, 140, '#0a0f1a'); rect(g, x0, 40, 40, 2, '#18233a');
    for (let y = 46; y < 176; y += 6) { rect(g, x0 + 3, y, 34, 4, '#101828'); if (r() > 0.4) px(g, x0 + 5 + Math.floor(r() * 28), y + 1, r() > 0.7 ? C.amber : '#5ec87a'); }
  }
  // Motherboard's housing
  rect(g, 156, 20, 168, 142, '#4a4a60'); rect(g, 156, 20, 168, 2, '#a8a8c0');
  rect(g, 164, 28, 152, 116, '#05140a');
  for (let i = 0; i < 9; i++) { const x = 170 + i * 18; line(g, x, 162, x + (i % 2 ? 6 : -6), FLOOR_TOP + 6, i % 2 ? '#2a3566' : '#45528f'); }
  // Terminal
  rect(g, 54, 118, 40, 30, '#2a2a3a'); rect(g, 58, 122, 32, 20, '#0a2814'); rect(g, 64, 148, 20, 30, '#2a2a3a');
  if (v === 'A') for (let i = 0; i < 6; i++) rect(g, 340 + (i % 3) * 30, 20 + Math.floor(i / 3) * 12, 24, 9, '#163a5a');
}

function crawl(g: Ctx, v: Variant) {
  for (const [y, c] of [[48, '#3a2228'], [58, '#5a3034'], [70, '#3a2228']] as const) { rect(g, 0, y, W, 6, c); rect(g, 0, y, W, 1, '#8a4038'); }
  for (let x = 60; x < W; x += 90) rect(g, x, 40, 6, FLOOR_TOP - 40, '#1e1418');
  // Scratched names
  const r = rng(3);
  for (let i = 0; i < 7; i++) { const y = 96 + i * 6; line(g, 100 + r() * 10, y, 140 + r() * 20, y + r() * 2 - 1, '#8a4038'); }
  line(g, 104, 140, 150, 140, '#c86a40');
  // Exit back to the engine
  rect(g, 0, 120, 24, 62, '#05080f'); rect(g, 22, 118, 2, 64, '#6e3424');
  if (v === 'A') ellipse(g, 270, 205, 40, 10, '#1e1418');
  if (v === 'B') { rect(g, 398, 186, 44, 36, '#2a2a3a'); rect(g, 400, 188, 40, 3, '#7a7a94'); }
  if (v === 'A') { rect(g, 398, 190, 44, 34, '#4a2f7e'); rect(g, 398, 190, 44, 3, '#b896d8'); }
}

const PROPS: Record<RoomId, (g: Ctx, v: Variant) => void> = { hall, archive, observatory, menagerie, engine, vault, crawl };

const bgCache = new Map<string, HTMLCanvasElement>();
export function roomBackground(room: RoomId, v: Variant, doors: { left: boolean; right: boolean }): HTMLCanvasElement {
  const key = `${room}|${v}|${doors.left}|${doors.right}`;
  let c = bgCache.get(key);
  if (!c) {
    c = canvas(W, H);
    const g = ctx2d(c);
    shell(g, room, doors);
    PROPS[room](g, v);
    bgCache.set(key, c);
  }
  return c;
}

// ---- NPCs in the rooms -------------------------------------------------------------

export interface WorldLook { v: Variant; world: string[] }

const has = (w: WorldLook, f: string) => w.world.includes(f);

function npcKettle(g: Ctx, t: number) {
  const x = 70, y = 158;
  ellipse(g, x, y, 12, 10, (nx, ny, a, b) => ramp(['#5a3418', '#9a6028', '#d0943a', '#f0c070', '#fff0c8'], 0.6 - nx * 0.4 - ny * 0.4, a, b));
  poly(g, [[x + 9, y - 2], [x + 20, y - 10], [x + 21, y - 7], [x + 11, y + 3]], '#d0943a');
  for (let a = 0; a < Math.PI; a += 0.08) px(g, x + Math.cos(a) * 9, y - 8 - Math.sin(a) * 6, '#9a6028');
  const blink = t % 4 > 3.85;
  for (const ex of [x - 4, x + 3]) { if (blink) px(g, ex, y - 1, '#2a1810'); else { rect(g, ex - 1, y - 3, 3, 4, '#fff0c8'); px(g, ex, y - 1, '#2a1810'); } }
  line(g, x - 3, y + 4, x + 2, y + 4, '#5a3418');
  for (let i = 0; i < 3; i++) { const k = (t * 0.6 + i / 3) % 1; ellipse(g, x + 22 + k * 6, y - 12 - k * 20, 2 + k * 3, 1.5 + k * 2, bayer(i, Math.floor(t * 8)) < 1 - k ? '#d4d4e6' : '#a8a8c0'); }
}

function npcLibrarian(g: Ctx, t: number, w: WorldLook) {
  const x = 316, base = 214, sway = Math.sin(t * 0.7) * 1.5;
  rect(g, x - 16, base - 70, 32, 70, '#c8c0c8');
  for (let y = base - 70; y < base; y++) { px(g, x - 16, y, '#9a94a0'); px(g, x + 15, y, '#ece6ea'); }
  ellipse(g, x + sway, base - 92, 48, 30, (nx, ny, a, b) => (ny > 0.6 ? null : ramp([...R.ash.slice(1), '#e0884a'], 0.75 - ny * 0.35 - nx * 0.25, a, b)));
  for (const [dx, dy, r] of [[-26, -100, 5], [0, -112, 6], [24, -100, 5], [-12, -90, 3], [14, -88, 3]] as const) ellipse(g, x + dx + sway, base + dy, r, r * 0.8, '#ece6ea');
  for (let dx = -44; dx <= 44; dx += 3) line(g, x + dx + sway, base - 74, x + dx * 0.5, base - 66, '#8a4038');
  for (const ex of [x - 7, x + 7]) { for (let a = 0; a < 6.28; a += 0.3) px(g, ex + Math.cos(a) * 5, base - 50 + Math.sin(a) * 5, C.amber); if (t % 5 < 4.85) rect(g, ex - 1, base - 51, 2, 3, '#1e1418'); }
  line(g, x - 4, base - 36, x + 4, base - 36, '#6a6470');
  const spores = w.v === 'A' ? ['#c8fcff', '#e0ccf2'] : ['#ffc46a', '#f0c070'];
  for (let i = 0; i < 8; i++) { const k = (t * 0.1 + i / 8) % 1; px(g, x - 40 + i * 11 + Math.sin(t + i) * 4, base - 120 + k * -40 + 60, spores[i % 2]); }
}

function npcPlanet(g: Ctx, t: number, w: WorldLook) {
  const x = 332, y = 120 + Math.sin(t * 1.2) * 4;
  const glad = has(w, 'planet_glow');
  if (glad) { glow(g, x, y, 18, 34, '#7ac8e8', 0.45); drawPlanet(g, x, y, { kind: 'terra', r: 18, spin: t * 0.05 }); }
  else ellipse(g, x, y, 18, 18, (nx, ny, a, b) => ramp(R.salt.slice(0, 5), 0.55 - nx * 0.3 - ny * 0.35, a, b));
  for (const ex of [x - 6, x + 6]) { rect(g, ex - 2, y - 4, 4, 5, '#f4eeff'); rect(g, ex - 1, y - 2, 2, 2, '#1e1418'); }
  if (glad) { line(g, x - 4, y + 6, x, y + 8, '#1e1418'); line(g, x, y + 8, x + 4, y + 6, '#1e1418'); }
  else { line(g, x - 4, y + 8, x, y + 6, '#3a3640'); line(g, x, y + 6, x + 4, y + 8, '#3a3640'); const k = (t * 0.7) % 1; px(g, x - 8, y + 2 + k * 14, '#7ac8e8'); }
  if (w.v === 'B' && !has(w, 'planet_safe')) { line(g, x + 22, y - 10, x + 36, y - 20, '#7a7a94'); rect(g, x + 34, y - 26, 12, 8, C.red); }
}

function npcFluffy(g: Ctx, t: number, w: WorldLook) {
  const x = 130, y = 168, flap = Math.sin(t * (has(w, 'fluffy_happy') ? 5 : 2)) * 0.5 + 0.5;
  // Wings
  for (let k = 0; k < 3; k++) for (let i = 0; i < 10; i++) {
    const a = -2.4 + k * 0.35 - flap * 0.4;
    line(g, x + 4, y - 24 + k * 3, x + 4 + Math.cos(a + i * 0.03) * (40 - k * 6), y - 24 + k * 3 + Math.sin(a + i * 0.03) * (40 - k * 6) + i, i % 3 ? '#e4d8ff' : '#ffffff');
  }
  // Body, legs, neck, head
  ellipse(g, x, y - 16, 30, 14, (nx, ny, a, b) => ramp(R.salt.slice(2), 0.65 - nx * 0.2 - ny * 0.35, a, b));
  for (const lx of [-20, -10, 12, 22]) rect(g, x + lx, y - 6, 4, 22, lx < 0 ? '#c8c0c8' : '#ece6ea');
  poly(g, [[x + 18, y - 24], [x + 30, y - 52], [x + 40, y - 48], [x + 30, y - 20]], '#ece6ea');
  ellipse(g, x + 40, y - 52, 11, 7, (nx, ny, a, b) => ramp(R.salt.slice(2), 0.6 - ny * 0.4 - nx * 0.1, a, b));
  poly(g, [[x + 34, y - 58], [x + 36, y - 68], [x + 39, y - 58]], '#ece6ea');
  for (let i = 0; i < 8; i++) line(g, x + 30 - i, y - 58 + i * 4, x + 22 - i * 1.6, y - 54 + i * 4.5, i % 2 ? '#c85aa8' : '#f08ccc');
  line(g, x - 28, y - 20, x - 40, y - 4, '#f08ccc'); line(g, x - 29, y - 18, x - 42, y, '#c85aa8');
  rect(g, x + 41, y - 55, 2, 2, '#0d0b1e'); line(g, x + 40, y - 57, x + 43, y - 59, '#0d0b1e');
  if (w.v === 'B') { rect(g, x - 16, y - 28, 30, 4, '#1e5040'); rect(g, x - 4, y - 30, 6, 8, C.red); }
  if (w.v === 'A' && has(w, 'pip_found')) drawSela(g, x - 4, y - 34, t, false);
}

function npcBarber(g: Ctx, t: number) {
  const x = 372, y = 132, snip = Math.sin(t * 8) > 0;
  ellipse(g, x, y, 18, 11, (nx, ny, a, b) => ramp(R.warm, 0.6 - nx * 0.3 - ny * 0.4, a, b));
  for (const lx of [-14, -8, 8, 14]) line(g, x + lx, y + 8, x + lx * 1.3, y + 18, '#b0502a');
  for (const ex of [x - 6, x + 6]) { line(g, ex, y - 8, ex, y - 18, '#ff8a3a'); rect(g, ex - 2, y - 22, 4, 4, '#f4eeff'); px(g, ex, y - 20, '#2a1010'); }
  for (const s of [-1, 1]) { line(g, x, y + 2, x + s * 7, y + 3, '#2a1010'); px(g, x + s * 8, y + 2, '#2a1010'); }
  for (const s of [-1, 1]) {
    const cx = x + s * 26, cy = y - 6;
    line(g, x + s * 16, y, cx, cy, '#b0502a');
    line(g, cx, cy, cx + s * 8, cy - (snip ? 6 : 2), '#d4d4e6'); line(g, cx, cy, cx + s * 8, cy + (snip ? 2 : -1), '#a8a8c0');
  }
}

function npcZib(g: Ctx, t: number, w: WorldLook) {
  const x = 111, y = 150;
  const free = has(w, 'zib_free');
  rect(g, x - 18, y - 44, 36, 80, '#163a5a'); rect(g, x - 18, y - 44, 2, 80, '#5ee8f0'); rect(g, x - 16, y - 44, 1, 40, '#c8fcff');
  if (free) {
    rect(g, x - 18, y - 44, 36, 4, '#05080f');
    const hop = Math.abs(Math.sin(t * 3)) * 6;
    ellipse(g, x, y - 54 - hop, 9, 6, (nx, ny, a, b) => ramp(R.frog, 0.65 - nx * 0.3 - ny * 0.4, a, b));
    for (const ex of [x - 4, x + 4]) { ellipse(g, ex, y - 60 - hop, 2.5, 2.5, C.amber); px(g, ex, y - 60 - hop, '#0a1c1e'); }
    if (t % 1.4 < 0.15) for (let i = 0; i < 4; i++) line(g, x, y - 54 - hop, x + (i - 1.5) * 10, y - 70 - hop, C.cyanHi);
  } else {
    ellipse(g, x, y, 10, 7, (nx, ny, a, b) => ramp(R.frog, 0.65 - nx * 0.3 - ny * 0.4, a, b));
    for (const ex of [x - 4, x + 4]) { ellipse(g, ex, y - 6, 2.5, 2.5, C.amber); px(g, ex, y - 6, '#0a1c1e'); }
    const r = rng(Math.floor(t * 10));
    for (let i = 0; i < 3; i++) { let ax = x - 14 + r() * 28, ay = y - 40 + r() * 70; for (let k = 0; k < 4; k++) { const bx = ax + (r() - 0.5) * 10, by = ay + 6; line(g, ax, ay, bx, by, k % 2 ? C.cyanHi : C.amber); ax = bx; ay = by; } }
  }
}

function npcMotherboard(g: Ctx, t: number, open: boolean) {
  const x = 240, y = 86, G = '#5ec87a';
  for (let yy = 30; yy < 142; yy += 2) line(g, 166, yy, 314, yy, '#0a2014');
  const blink = t % 3.5 > 3.35;
  for (const ex of [x - 34, x + 34]) { if (blink) rect(g, ex - 10, y - 10, 20, 3, G); else { rect(g, ex - 10, y - 18, 20, 16, G); rect(g, ex - 4 + Math.round(Math.sin(t * 0.8) * 3), y - 13, 6, 6, '#05140a'); } }
  if (open) { for (let dx = -26; dx <= 26; dx++) px(g, x + dx, y + 22 + Math.round((dx * dx) / 80), G); }
  else { for (let dx = -26; dx <= 26; dx++) px(g, x + dx, y + 26 + (Math.floor((dx + 30) / 6) % 2), G); line(g, x - 44, y - 30, x - 24, y - 24, '#a8f0a0'); line(g, x + 24, y - 24, x + 44, y - 30, '#a8f0a0'); }
  if (!open) { const k = (t * 0.4) % 1; ellipse(g, x + 62, y - 30 + k * 20, 3, 4, '#7ac8e8'); }
}

function npcPip(g: Ctx, t: number, found: boolean) {
  const x = 300, y = found ? 206 : 196 + Math.sin(t * 6) * 1;
  if (!found) { rect(g, 286, 150, 10, 70, '#5a3034'); rect(g, 286, 150, 2, 70, '#8a4038'); }
  drawSela(g, x, y, t, false);
  ellipse(g, x + 2, y - 2, 4, 4, '#e0ccf2');
  rect(g, x, y - 3, 1, 2, '#0d0b1e'); rect(g, x + 3, y - 3, 1, 2, '#0d0b1e');
}

function npcVess(g: Ctx, t: number) {
  const x = 336, y = 208;
  for (const side of [-1, 1]) ellipse(g, x + side * 12, y - 42 + Math.sin(t * 1.5) * 2, 10, 26, (nx, ny, a, b) => (Math.hypot(nx, ny + 0.2) < 0.3 ? C.cyanHi : ramp(['#4a2f7e', '#6a5ab8', '#8e74c0', '#b896d8'], 0.6 - ny * 0.3, a, b)));
  poly(g, [[x - 8, y], [x - 5, y - 46], [x + 5, y - 46], [x + 8, y]], '#e0ccf2');
  ellipse(g, x, y - 54, 8, 8, (nx, ny, a, b) => ramp(['#8e74c0', '#b896d8', '#e0ccf2', '#f4eeff'], 0.6 - nx * 0.3 - ny * 0.4, a, b));
  ellipse(g, x - 3, y - 54, 2.5, 3, '#0d0b1e'); ellipse(g, x + 3, y - 54, 2.5, 3, '#0d0b1e');
  for (let i = 0; i < 5; i++) px(g, x - 4 + i * 2, y - 63, i % 2 ? C.amber : '#fff0c0');
}

function npcGoose(g: Ctx, t: number) {
  const x = 338, y = 208;
  rect(g, x - 18, y - 14, 36, 14, '#40463c'); rect(g, x - 18, y - 14, 36, 2, '#8a907e');
  ellipse(g, x, y - 26, 14, 10, (nx, ny, a, b) => ramp(R.salt.slice(1), 0.65 - nx * 0.3 - ny * 0.4, a, b));
  const bob = Math.sin(t * 2) * 2;
  poly(g, [[x + 4, y - 30], [x + 8, y - 52 + bob], [x + 13, y - 52 + bob], [x + 10, y - 30]], '#ece6ea');
  ellipse(g, x + 11, y - 56 + bob, 6, 5, (_nx, ny, a, b) => ramp(R.salt.slice(1), 0.6 - ny * 0.4, a, b));
  poly(g, [[x + 15, y - 57 + bob], [x + 24, y - 55 + bob], [x + 15, y - 53 + bob]], '#ff8a3a');
  px(g, x + 12, y - 58 + bob, C.red);
  rect(g, x + 5, y - 64 + bob, 12, 4, '#1e5040'); px(g, x + 11, y - 63 + bob, C.amber);
  for (let i = 0; i < 3; i++) px(g, x - 4 + i * 3, y - 24, [C.amber, C.red, C.cyan][i]);
}

function front(g: Ctx, t: number) {
  glow(g, 270, 204, 2, 30, '#ffc46a', 0.4 + Math.sin(t * 9) * 0.05);
  rect(g, 269, 198, 2, 6, '#fff0c0'); px(g, 270, 196 + Math.round(Math.sin(t * 12)), C.amber);
  for (const [dx, s] of [[-26, 1], [0, 1.1], [26, 1]] as const) {
    poly(g, [[270 + dx - 9 * s, 216], [270 + dx - 6 * s, 180], [270 + dx, 172 - (s - 1) * 30], [270 + dx + 6 * s, 180], [270 + dx + 9 * s, 216]], '#0e0a10');
    px(g, 270 + dx - 2, 184, '#3a2228'); px(g, 270 + dx + 2, 184, '#3a2228');
  }
  ellipse(g, 270, 186, 3, 3, (nx, ny) => (Math.hypot(nx, ny) > 0.6 ? '#a01832' : null));
}

function drone(g: Ctx, t: number, passed: boolean) {
  const x = 268 + Math.sin(t * 0.9) * 14, y = 150 + Math.sin(t * 2) * 3;
  if (!passed) { const a = Math.sin(t * 1.4) * 0.6; for (let i = 0; i < 40; i++) { const d = i * 2; if (bayer(Math.round(x + Math.sin(a) * d), Math.round(y + d)) < 0.4) px(g, x + Math.sin(a) * d + (i % 3 - 1) * i * 0.3, y + d, C.red); } }
  ellipse(g, x, y, 12, 10, (nx, ny, a, b) => ramp(['#2a2a3a', '#4a4a60', '#7a7a94', '#a8a8c0'], 0.6 - nx * 0.3 - ny * 0.4, a, b));
  ellipse(g, x + 3, y, 4, 4, passed ? '#ff7ac8' : C.red); px(g, x + 2, y - 1, C.white);
  for (const s of [-1, 1]) line(g, x + s * 10, y - 8, x + s * 18, y - 12 + Math.sin(t * 30) * 2, '#7a7a94');
}

export interface ShipNpcFlags { mbOpen: boolean; dronePast: boolean; pipFound: boolean }

function drawNpcs(g: Ctx, room: RoomId, t: number, w: WorldLook, me: ShipNpcFlags) {
  switch (room) {
    case 'hall': npcKettle(g, t); if (w.v === 'A') npcVess(g, t); if (w.v === 'B') npcGoose(g, t); break;
    case 'archive': npcLibrarian(g, t, w); break;
    case 'observatory': npcPlanet(g, t, w); break;
    case 'menagerie': npcFluffy(g, t, w); npcBarber(g, t); break;
    case 'engine': npcZib(g, t, w); break;
    case 'vault': npcMotherboard(g, t, me.mbOpen); break;
    case 'crawl': if (w.v === 'e1') npcPip(g, t, me.pipFound); if (w.v === 'A') front(g, t); if (w.v === 'B') drone(g, t, me.dronePast); break;
  }
}

/** Animated room details drawn behind the actors. */
function ambient(g: Ctx, room: RoomId, t: number, w: WorldLook) {
  if (room === 'hall') {
    // Holo-table beam and content
    const k = 0.5 + Math.sin(t * 2) * 0.1;
    for (let y = 100; y < 186; y++) { const half = 8 + (186 - y) * 0.45; for (let x = 240 - half; x < 240 + half; x += 1) if (bayer(Math.round(x), y) < 0.12 * k) px(g, x, y, C.cyan); }
    if (w.v === 'e1') for (let i = 0; i < 4; i++) { const r = ((t * 14 + i * 10) % 40); for (let a = 0; a < 6.28; a += 0.2) px(g, 240 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.3, i % 2 ? '#e0ccf2' : C.cyan); }
    if (w.v === 'A') { ellipse(g, 240, 128, 18, 18, (nx, ny, a, b) => ramp(R.slate, 0.6 - nx * 0.3 - ny * 0.3, a, b)); for (let i = 0; i < 8; i++) px(g, 226 + i * 4, 132 + Math.sin(i) * 2, i > 4 ? C.cyanHi : C.amber); line(g, 240, 112, 240, 144, C.red); }
    if (w.v === 'B') for (let i = 0; i < 9; i++) { const a = i * 0.7 + t * 0.2; ellipse(g, 240 + Math.cos(a) * 30, 128 + Math.sin(a) * 10, 3, 3, [C.red, C.amber, C.cyan, '#5ec87a'][i % 4]); }
  }
  if (room === 'engine') {
    const pulse = 0.5 + Math.sin(t * 4) * 0.3;
    glow(g, 240, 100, 8, 40, w.v === 'B' ? C.red : '#ff8a3a', 0.35 * pulse);
    ellipse(g, 240, 100, 10, 26, (nx, ny) => (Math.hypot(nx, ny) < 0.5 ? C.white : '#ffc46a'));
  }
  if (room === 'observatory') {
    if (w.v === 'e1') for (let i = 0; i < 6; i++) drawSela(g, 290 + i * 18 + Math.sin(t * 0.3 + i) * 3, 44 + (i % 3) * 10, t + i, false);
    if (w.v === 'B') drawSela(g, 420 + Math.sin(t * 0.2) * 3, 30, t, false);
  }
  if (room === 'vault') for (let i = 0; i < 5; i++) if (Math.sin(t * 3 + i * 7) > 0.6) px(g, 24 + i * 9, 50 + ((i * 37) % 120), C.amber);
  if (room === 'menagerie' && w.v !== 'B') for (let i = 0; i < 6; i++) { const k = (t * 0.2 + i / 6) % 1; px(g, 200 + i * 15 + Math.sin(t + i) * 6, 200 - k * 60, '#fff0c0'); }
}

// ---- delegates -----------------------------------------------------------------------

interface Look { hair: string[]; suit: string[]; skin: string[]; accent: string }
const LOOKS: Record<CharId, Look> = {
  juno: { hair: R.warm.slice(2), suit: ['#9a5038', '#d08848', '#ffc46a'], skin: ['#6a3a26', '#94573a', '#b8784e'], accent: '#ff5fb4' },
  mimi: { hair: ['#05080f', '#0d0b1e', '#2c2766'], suit: ['#163a5a', '#1f6a8a', '#36a8c8'], skin: ['#c07a68', '#e0a088', '#f4c4a8'], accent: C.cyan },
  nix: { hair: ['#1e5a4a', '#2f8a5e', '#a8f0a0'], suit: ['#2e1a52', '#4a2f7e', '#6a3fa0'], skin: ['#9a88b0', '#c4b4d8', '#e4daf2'], accent: '#a8f0a0' },
  vera: { hair: ['#9a94a0', '#c8c0c8', '#f4eeff'], suit: ['#151233', '#251d55', '#3a2a78'], skin: ['#9a88b0', '#c4b4d8', '#e4daf2'], accent: '#b896d8' },
  luna: { hair: ['#6e1e52', '#e0479e', '#ff7ac8'], suit: ['#6e1e52', '#a8326e', '#e0479e'], skin: ['#a06448', '#c88a62', '#e6b088'], accent: C.amber },
};

const actorCache = new Map<string, HTMLCanvasElement>();
/** A delegate sprite, 24x36, feet at the bottom centre. frame: 0 idle, 1–4 walking. */
export function delegateSprite(ch: CharId, frame: number, face: 1 | -1): HTMLCanvasElement {
  const key = `${ch}|${frame}|${face}`;
  const hit = actorCache.get(key);
  if (hit) return hit;
  const c = canvas(22, 34);
  const g = ctx2d(c);
  const L = LOOKS[ch];
  const step = frame === 0 ? 0 : [1, 0, -1, 0][(frame - 1) % 4];
  const bob = frame && frame % 2 === 0 ? -1 : 0;
  // Long hair behind (Vera, Luna)
  if (ch === 'vera') rect(g, 6, 7 + bob, 10, 18, L.hair[1]);
  if (ch === 'luna') { rect(g, 5, 7 + bob, 12, 14, L.hair[1]); px(g, 4, 20 + bob, L.hair[1]); px(g, 17, 20 + bob, L.hair[1]); }
  // Legs
  rect(g, 8 + step, 25, 3, 9, L.suit[0]); rect(g, 12 - step, 25, 3, 9, L.suit[0]);
  rect(g, 8 + step, 32, 3, 2, '#0d0b1e'); rect(g, 12 - step, 32, 3, 2, '#0d0b1e');
  // Body
  rect(g, 6, 15 + bob, 10, 11, L.suit[1]); rect(g, 6, 15 + bob, 3, 11, L.suit[0]); rect(g, 14, 15 + bob, 2, 11, L.suit[2]);
  rect(g, 6, 22 + bob, 10, 1, L.accent);
  if (ch === 'vera') { poly(g, [[5, 26], [7, 15 + bob], [15, 15 + bob], [17, 26]], L.suit[1]); rect(g, 10, 18 + bob, 2, 2, '#e0ccf2'); }
  // Arms
  rect(g, 4, 16 + bob - step, 2, 8, L.suit[0]); rect(g, 16, 16 + bob + step, 2, 8, L.suit[2]);
  rect(g, 4, 23 + bob - step, 2, 2, L.skin[1]); rect(g, 16, 23 + bob + step, 2, 2, L.skin[2]);
  // Head
  ellipse(g, 11, 10 + bob, 4.6, 5, (nx, ny, a, b) => ramp(L.skin, 0.6 - nx * 0.4 - ny * 0.3, a, b));
  const ex = face > 0 ? 12 : 9;
  px(g, ex, 10 + bob, '#0d0b1e'); px(g, ex + 2, 10 + bob, '#0d0b1e');
  // Hair styles
  const H0 = L.hair[0], H1 = L.hair[1], H2 = L.hair[2];
  if (ch === 'juno') { ellipse(g, 6, 7 + bob, 3.5, 3.5, H1); ellipse(g, 16, 7 + bob, 3.5, 3.5, H1); ellipse(g, 11, 5 + bob, 5, 3, H2); px(g, 9, 4 + bob, '#fff0c0'); }
  if (ch === 'mimi') { rect(g, 6, 4 + bob, 10, 4, H1); rect(g, 6, 4 + bob, 2, 10, H1); rect(g, 14, 4 + bob, 2, 10, H1); rect(g, 7, 4 + bob, 8, 1, H2); px(g, face > 0 ? 14 : 8, 10 + bob, C.cyan); }
  if (ch === 'nix') { poly(g, [[5, 14 + bob], [6, 5 + bob], [11, 2 + bob], [16, 5 + bob], [17, 14 + bob], [15, 14 + bob], [15, 7 + bob], [7, 7 + bob], [7, 14 + bob]], '#4a2f7e'); rect(g, 8, 6 + bob, 6, 2, H1); px(g, 10, 5 + bob, H2); px(g, 13, 5 + bob, H2); }
  if (ch === 'vera') { rect(g, 6, 4 + bob, 10, 3, H2); rect(g, 6, 4 + bob, 2, 12, H1); rect(g, 14, 4 + bob, 2, 12, H1); px(g, 11, 6 + bob, C.cyanHi); }
  if (ch === 'luna') { ellipse(g, 11, 6 + bob, 5.5, 3.5, H1); rect(g, 6, 6 + bob, 2, 9, H1); rect(g, 15, 6 + bob, 2, 10, H1); px(g, 15, 4 + bob, C.amber); px(g, 9, 5 + bob, H2); }
  void H0;
  const out = outline(c, '#05080f');
  const final = canvas(out.width, out.height);
  const fg = ctx2d(final);
  if (face < 0) { fg.translate(out.width, 0); fg.scale(-1, 1); }
  fg.drawImage(out, 0, 0);
  actorCache.set(key, final);
  return final;
}

export interface Actor { id: string; char: CharId; x: number; y: number; face: 1 | -1; moving: boolean; me: boolean; ghost?: boolean }

export interface ShipParams {
  room: RoomId;
  look: WorldLook;
  me: ShipNpcFlags;
  doors: { left: boolean; right: boolean };
  actors: Actor[];
  glints: { x: number; y: number }[];
  hover: { x: number; y: number; w: number; h: number } | null;
  /** Reward sparkles: x, y, start time. */
  fx: { x: number; y: number; at: number; color: string }[];
  /** Vera's echo shimmer and other ability spots. */
  echo: { x: number; y: number }[];
  /** Ability flash (e.g. Nix's theft): start time. */
  flash: { at: number; color: string } | null;
}

/** The ship interior scene. The explore view mutates `p` each frame. */
export function shipScene() {
  const p: ShipParams = {
    room: 'hall', look: { v: 'e1', world: [] }, me: { mbOpen: false, dronePast: false, pipFound: false },
    doors: { left: true, right: true }, actors: [], glints: [], hover: null, fx: [], echo: [], flash: null,
  };
  let now = 0;
  const scene: Scene & { p: ShipParams; time: () => number } = {
    p,
    time: () => now,
    draw(g, t) {
      now = t;
      g.drawImage(roomBackground(p.room, p.look.v, p.doors), 0, 0);
      ambient(g, p.room, t, p.look);
      drawNpcs(g, p.room, t, p.look, p.me);
      // Glints: things worth a closer look
      for (const gl of p.glints) {
        const k = (t * 0.8 + gl.x * 0.01) % 2.2;
        if (k < 0.5) { const s = k < 0.25 ? 2 : 1; px(g, gl.x, gl.y, C.white); for (let i = 1; i <= s; i++) { px(g, gl.x + i, gl.y, C.cyanHi); px(g, gl.x - i, gl.y, C.cyanHi); px(g, gl.x, gl.y + i, C.cyanHi); px(g, gl.x, gl.y - i, C.cyanHi); } }
      }
      for (const e of p.echo) { for (let i = 0; i < 3; i++) { const r = ((t * 10 + i * 8) % 24); for (let a = 0; a < 6.28; a += 0.25) if (bayer(Math.round(e.x + Math.cos(a) * r), Math.round(e.y + Math.sin(a) * r)) < 0.5) px(g, e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, '#b896d8'); } }
      if (p.hover) {
        const h = p.hover, c = Math.floor(t * 4) % 2 ? C.cyan : C.cyanHi;
        for (const [x, y, dx, dy] of [[h.x, h.y, 1, 1], [h.x + h.w, h.y, -1, 1], [h.x, h.y + h.h, 1, -1], [h.x + h.w, h.y + h.h, -1, -1]] as const) { line(g, x, y, x + dx * 5, y, c); line(g, x, y, x, y + dy * 5, c); }
      }
      // Delegates, back to front
      for (const a of [...p.actors].sort((m, n) => m.y - n.y)) {
        const frame = a.moving ? 1 + (Math.floor(t * 8 + a.x * 0.05) % 4) : 0;
        const spr = delegateSprite(a.char, frame, a.face);
        ellipse(g, a.x, a.y, 8, 2.5, '#05080f');
        if (a.me) { glow(g, a.x, a.y, 0, 10, LOOKS[a.char].accent, 0.4, 0.3); }
        if (a.ghost) { g.globalAlpha = 0.45; }
        g.drawImage(spr, Math.round(a.x - spr.width / 2), Math.round(a.y - spr.height + 1));
        g.globalAlpha = 1;
      }
      // Reward sparkles
      p.fx = p.fx.filter((f) => t - f.at < 1.6);
      for (const f of p.fx) {
        const age = t - f.at;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * 6.28 + age, d = 4 + age * 30;
          if (age < 1.4 - (i % 3) * 0.2) px(g, f.x + Math.cos(a) * d, f.y - age * 20 + Math.sin(a) * d * 0.6, i % 2 ? f.color : C.white);
        }
      }
      if (p.flash) { const age = t - p.flash.at; if (age < 0.6) glow(g, W / 2, H / 2, 0, 260, p.flash.color, 0.35 * (1 - age / 0.6)); else p.flash = null; }
    },
  };
  return scene;
}

/** Small burst helper re-exported for the council and cinematics. */
export { burst, drawShip };
