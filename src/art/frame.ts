import { FH, FW, bayer, ctx2d, ellipse, line, px, rect, type Ctx } from '../engine/paint';
import { rng } from '../engine/rng';

/**
 * The console bezel around the game: olive-grey metal plates, screws,
 * vents and recessed navy screens, after the retro sci-fi HUD reference.
 * Painted once into the frame canvas. Interactive parts (buttons, text) are
 * DOM elements placed over the recesses using the same LAYOUT.
 */

export interface Box { x: number; y: number; w: number; h: number }

export const LAYOUT = {
  view: { x: 80, y: 8, w: 480, h: 270 },
  console: { x: 80, y: 284, w: 480, h: 70 },
  left: { x: 6, y: 8, w: 68, h: 346 },
  right: { x: 566, y: 8, w: 68, h: 346 },
  emblem: { x: 8, y: 10, w: 64, h: 48 },
  stats: { x: 8, y: 62, w: 64, h: 96 },
  powers: { x: 8, y: 162, w: 64, h: 114 },
  room: { x: 8, y: 284, w: 64, h: 70 },
  buttons: Array.from({ length: 6 }, (_, i) => ({ x: 569, y: 10 + i * 36, w: 62, h: 32 })),
  knob: { x: 572, y: 228, w: 56, h: 50 },
  sys: { x: 568, y: 284, w: 64, h: 70 },
} as const;

const M = ['#0a0b26', '#121540', '#1c1f58', '#2a2d6e', '#3f4386', '#5a5fa4', '#7997e6', '#caa9f3'];
const NAVY = ['#05080f', '#0a0f1a', '#101828', '#18233a'];

function plate(g: Ctx, b: Box, tone = 4) {
  rect(g, b.x, b.y, b.w, b.h, M[tone]);
  // brushed texture
  const r = rng(b.x * 7 + b.y);
  for (let i = 0; i < (b.w * b.h) / 18; i++) px(g, b.x + 1 + r() * (b.w - 2), b.y + 1 + r() * (b.h - 2), r() > 0.5 ? M[tone + 1] : M[tone - 1]);
  rect(g, b.x, b.y, b.w, 1, M[tone + 2]);
  rect(g, b.x, b.y, 1, b.h, M[tone + 2]);
  rect(g, b.x, b.y + b.h - 1, b.w, 1, M[tone - 2]);
  rect(g, b.x + b.w - 1, b.y, 1, b.h, M[tone - 2]);
  rect(g, b.x - 1, b.y - 1, b.w + 2, 1, M[0]); rect(g, b.x - 1, b.y + b.h, b.w + 2, 1, M[0]);
  rect(g, b.x - 1, b.y, 1, b.h, M[0]); rect(g, b.x + b.w, b.y, 1, b.h, M[0]);
}

/** A recessed screen: dark bevel lip, chamfered corners, navy glass. */
export function recess(g: Ctx, b: Box, chamfer = 3, glass = true) {
  const { x, y, w, h } = b;
  for (let i = 0; i < 3; i++) {
    rect(g, x - 3 + i, y - 3 + i, w + 6 - i * 2, 1, M[1 + i]);
    rect(g, x - 3 + i, y - 3 + i, 1, h + 6 - i * 2, M[1 + i]);
    rect(g, x - 3 + i, y + h + 2 - i, w + 6 - i * 2, 1, M[6 - i]);
    rect(g, x + w + 2 - i, y - 3 + i, 1, h + 6 - i * 2, M[6 - i]);
  }
  if (glass) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      const v = (yy - y) / h;
      px(g, xx, yy, v + bayer(xx, yy) * 0.25 < 0.12 ? NAVY[2] : NAVY[1]);
    }
  } else rect(g, x, y, w, h, NAVY[0]);
  // chamfer the corners
  for (let i = 0; i < chamfer; i++) for (let j = 0; j < chamfer - i; j++) {
    px(g, x + j, y + i, M[2]); px(g, x + w - 1 - j, y + i, M[2]);
    px(g, x + j, y + h - 1 - i, M[2]); px(g, x + w - 1 - j, y + h - 1 - i, M[2]);
  }
}

function screw(g: Ctx, cx: number, cy: number, r = 5) {
  ellipse(g, cx, cy, r + 1, r + 1, M[0]);
  ellipse(g, cx, cy, r, r, (nx, ny) => M[Math.max(2, Math.min(7, Math.round(5.2 - nx * 1.6 - ny * 1.6)))]);
  line(g, cx - r + 1, cy + r - 2, cx + r - 2, cy - r + 1, M[1]);
  line(g, cx - r + 2, cy + r - 1, cx + r - 1, cy - r + 2, M[6]);
}

function vent(g: Ctx, x: number, y: number, n: number, w: number) {
  for (let i = 0; i < n; i++) { rect(g, x, y + i * 4, w, 2, M[1]); rect(g, x, y + i * 4 + 2, w, 1, M[6]); }
}

function rivet(g: Ctx, x: number, y: number) { px(g, x, y, M[7]); px(g, x + 1, y + 1, M[1]); px(g, x + 1, y, M[5]); px(g, x, y + 1, M[5]); }

export function paintFrame(cv: HTMLCanvasElement) {
  const g = ctx2d(cv);
  rect(g, 0, 0, FW, FH, M[2]);
  // Big plates
  plate(g, { x: 1, y: 1, w: 76, h: FH - 2 }, 4);
  plate(g, { x: FW - 77, y: 1, w: 76, h: FH - 2 }, 4);
  plate(g, { x: 78, y: 1, w: FW - 156, h: 5 }, 3);
  plate(g, { x: 78, y: 280, w: FW - 156, h: FH - 281 }, 3);
  // Pipes along the top
  for (let x = 90; x < FW - 90; x++) { px(g, x, 2, M[6]); px(g, x, 3, M[4]); px(g, x, 4, M[2]); }
  for (const x of [140, 300, 460]) { rect(g, x, 1, 6, 5, M[3]); rect(g, x, 1, 6, 1, M[7]); }

  // Screens
  recess(g, LAYOUT.view, 4, false);
  recess(g, LAYOUT.console, 4);
  recess(g, LAYOUT.emblem, 3);
  recess(g, LAYOUT.stats, 3);
  recess(g, LAYOUT.powers, 3);
  recess(g, LAYOUT.room, 3);
  // Right column: rounded button wells
  for (const b of LAYOUT.buttons) recess(g, b, 6, false);
  // The transmit knob well
  const k = LAYOUT.knob;
  ellipse(g, k.x + k.w / 2, k.y + k.h / 2 - 2, 22, 22, M[1]);
  ellipse(g, k.x + k.w / 2, k.y + k.h / 2 - 2, 20, 20, (nx, ny) => M[Math.max(1, Math.min(6, Math.round(2.5 + nx * 1.5 + ny * 1.5)))]);
  recess(g, LAYOUT.sys, 3);

  // Details
  for (const [x, y] of [[12, 160], [68, 160], [12, 280], [68, 280], [572, 222], [628, 222], [572, 280], [628, 280]] as const) rivet(g, x, y);
  screw(g, 86, 352, 3); screw(g, 554, 352, 3);
  // Side vents on the outer edges
  vent(g, 2, 120, 6, 3); vent(g, FW - 5, 120, 6, 3);
  // Status LEDs above the console
  for (let i = 0; i < 6; i++) { rect(g, 96 + i * 8, 281, 4, 2, i < 2 ? '#3a8a5a' : M[1]); }
}
