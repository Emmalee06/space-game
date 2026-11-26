import { seededRandom } from '../core/rng';
import type { Character } from '../core/types';
import {
  PALETTE, VIEW_H, VIEW_W, animate, bayer, createPixelCanvas, drawTwinklers, glow, makeTwinklers, planet, px, rect, renderNebula,
} from './pixel';
import { mix, shade } from './portrait';

/** Animated title backdrop: nebula, a ringed gas giant, a passing ship. */
export function titleScene() {
  const { canvas, ctx } = createPixelCanvas();
  const bg = renderNebula(VIEW_W, VIEW_H, 2026, ['#1f1240', '#3a1a5e', '#6a2a7e']);
  const stars = makeTwinklers(VIEW_W, VIEW_H, 70, 5);
  // Static planet layer, drawn once.
  const { canvas: world, ctx: w } = createPixelCanvas();
  glow(w, 300, 190, 70, 92, '#5a2f9e', 0.45);
  planet(w, 300, 190, 70, ['#ffb0e0', '#b04aa0', '#3a1050'], { bands: true, seed: 3 });
  for (let a = 0; a < Math.PI * 2; a += 0.004) {
    for (const rr of [100, 104, 109]) {
      const x = 300 + Math.cos(a) * rr, y = 190 + Math.sin(a) * rr * 0.22 - Math.cos(a) * 10;
      const behind = Math.sin(a) < 0 && Math.hypot(x - 300, y - 190) < 70;
      if (!behind && bayer(Math.round(x), Math.round(y)) < 0.7) px(w, x, y, rr === 104 ? '#ffd0f0' : '#a060c0');
    }
  }
  planet(w, 60, 50, 9, ['#c0f0ff', '#5ab0d0', '#1a4a6a'], { seed: 9 });

  const stop = animate(12, (t) => {
    ctx.drawImage(bg, 0, 0);
    drawTwinklers(ctx, stars, t);
    ctx.drawImage(world, 0, 0);
    // Little courier ship drifting across.
    const sx = ((t * 14) % (VIEW_W + 60)) - 30, sy = 150 - sx * 0.12;
    rect(ctx, sx, sy, 5, 2, '#e8e4ff');
    px(ctx, sx + 5, sy, PALETTE.cyan);
    for (let i = 1; i < 8; i++) if ((i + Math.floor(t * 12)) % 2) px(ctx, sx - i, sy + 1, i < 3 ? PALETTE.pink : '#6a2a7e');
  });
  return { canvas, stop };
}

/**
 * The Council Chamber: your cabinet around a holo-table, neon city behind.
 * Advisors are passed in so their colours follow the simulation (an advisor
 * plotting against you gets a red rim light, an evil little tell).
 */
export function councilScene(advisors: Character[], factionColor: string) {
  const { canvas, ctx } = createPixelCanvas();
  const rnd = seededRandom(1234);
  const { canvas: base, ctx: b } = createPixelCanvas();

  rect(b, 0, 0, VIEW_W, VIEW_H, PALETTE.deep);
  // Window with skyline.
  rect(b, 0, 10, VIEW_W, 118, '#1a0f38');
  for (let y = 10; y < 128; y++) for (let x = 0; x < VIEW_W; x++) if ((y - 10) / 118 + bayer(x, y) * 0.4 > 0.9) px(b, x, y, '#3a1a5e');
  const buildings: { x: number; w: number; h: number; c: string }[] = [];
  for (let layer = 0; layer < 2; layer++) {
    for (let x = -10; x < VIEW_W; ) {
      const w = 12 + Math.floor(rnd() * 26), h = (layer ? 40 : 70) + Math.floor(rnd() * (layer ? 50 : 40));
      buildings.push({ x, w, h, c: layer ? '#241444' : '#2e1a56' });
      x += w + (layer ? 2 : 6);
    }
  }
  for (const bd of buildings) {
    rect(b, bd.x, 128 - bd.h, bd.w, bd.h, bd.c);
    for (let y = 128 - bd.h + 3; y < 124; y += 4) for (let x = bd.x + 2; x < bd.x + bd.w - 2; x += 3)
      if (rnd() > 0.72) px(b, x, y, rnd() > 0.5 ? PALETTE.pink : rnd() > 0.5 ? PALETTE.cyan : '#ffd0a0');
  }
  rect(b, 290, 40, 40, 6, PALETTE.pink); rect(b, 292, 42, 36, 2, '#ffd0f0'); // neon sign
  for (let x = 0; x < VIEW_W; x += 64) rect(b, x, 10, 4, 118, PALETTE.void);
  rect(b, 0, 8, VIEW_W, 3, PALETTE.void); rect(b, 0, 126, VIEW_W, 4, '#0b0a14');
  // Floor.
  for (let y = 130; y < VIEW_H; y++) for (let x = 0; x < VIEW_W; x++)
    px(b, x, y, (y - 130) / 86 + bayer(x, y) * 0.3 > 0.5 ? '#0e0a1c' : '#181030');

  const seats = [
    { x: 92, y: 150 }, { x: 138, y: 124 }, { x: 246, y: 124 }, { x: 292, y: 150 }, { x: 192, y: 114 }, { x: 52, y: 178 }, { x: 332, y: 178 },
  ];

  const stop = animate(10, (t) => {
    ctx.drawImage(base, 0, 0);
    // Back-row advisors (behind table).
    advisors.forEach((a, i) => { if (seats[i] && seats[i].y < 140) bust(ctx, seats[i].x, seats[i].y, a); });
    // Table.
    for (let y = 132; y < 196; y++) {
      const k = (y - 132) / 64, x0 = 120 - k * 80, x1 = 264 + k * 80;
      for (let x = Math.round(x0); x <= x1; x++) px(ctx, x, y, y < 135 ? '#4a3a7e' : k + bayer(x, y) * 0.3 > 0.85 ? '#1a1236' : '#2a1f4a');
    }
    rect(ctx, 40, 196, 304, 6, '#0b0a14');
    // Hologram.
    const holo = mix(factionColor, PALETTE.cyan, 0.5);
    for (let y = 150; y < 186; y++) for (let x = 150; x < 234; x++)
      if (((x + y) % 7 === 0 || y % 6 === 0) && bayer(x, y) > 0.4) px(ctx, x, y, mix(holo, '#2a1f4a', 0.55));
    const hy = 118 + Math.round(Math.sin(t * 2));
    glow(ctx, 192, hy, 8, 18, holo, 0.35);
    for (let a = 0; a < Math.PI * 2; a += 0.15) {
      const r = 10;
      px(ctx, 192 + Math.cos(a + t) * r, hy + Math.sin(a + t) * r * 0.4, holo);
      px(ctx, 192 + Math.cos(a) * r * 0.5, hy + Math.sin(a) * r * 0.5, (Math.floor(a * 10 + t * 8) % 3) ? holo : PALETTE.white);
    }
    for (let y = hy + 8; y < 168; y += 2) if ((y + Math.floor(t * 10)) % 4 < 2) px(ctx, 192, y, holo);
    // Front-row advisors.
    advisors.forEach((a, i) => { if (seats[i] && seats[i].y >= 140) bust(ctx, seats[i].x, seats[i].y, a); });
  });
  return { canvas, stop };
}

const ROLE_COLORS: Record<string, string> = {
  commander: '#3a4a3a', tribune: '#6a3a4a', executive: '#2a2a3a', scientist: '#c8c8d8', spymaster: '#1a1828', governor: '#3a4a5a', leader: '#4a2a6a',
};

/** Seated silhouette with neon rim light. */
function bust(ctx: CanvasRenderingContext2D, cx: number, cy: number, c: Character) {
  const rnd = seededRandom(c.portraitSeed);
  const body = ROLE_COLORS[c.role] ?? '#3a3a4a';
  const skin = ['#f1c7a5', '#c08860', '#7a4a30', '#a8c0ff', '#d0b0f0'][Math.floor(rnd() * 5)];
  const rim = c.plot > 50 ? PALETTE.red : c.opinion < -20 ? '#ff9a4a' : PALETTE.cyan;
  for (let y = 0; y < 16; y++) {
    const half = 6 + y * 0.6;
    for (let x = -half; x <= half; x++) {
      const edge = x < -half + 1.2;
      px(ctx, cx + x, cy + y, edge ? rim : x > half - 2 ? shade(body) : body);
    }
  }
  for (let y = -12; y <= -1; y++) for (let x = -5; x <= 5; x++) {
    const d = (x / 5) ** 2 + ((y + 6.5) / 6) ** 2;
    if (d > 1) continue;
    px(ctx, cx + x, cy + y, x < -3 && d > 0.6 ? rim : x > 2 ? shade(skin, 0.75) : skin);
  }
  px(ctx, cx - 2, cy - 7, '#120c1c'); px(ctx, cx + 2, cy - 7, '#120c1c');
}
