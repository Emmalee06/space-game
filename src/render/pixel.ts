/**
 * Tiny pixel-art toolkit. Everything is drawn into low-resolution canvases
 * (usually 384x216) and scaled up with `image-rendering: pixelated`, which
 * gives the lofi look without shipping any image assets.
 *
 * Future: swap procedural sprites for hand-drawn / AI-generated sprite sheets.
 * Keep the draw calls behind these helpers so that swap stays local.
 */
import { seededRandom } from '../core/rng';

export const VIEW_W = 384;
export const VIEW_H = 216;

export const PALETTE = {
  void: '#0b0a14',
  deep: '#120c24',
  violet: '#2a1a4a',
  purple: '#3a1f5e',
  dusk: '#5a2f7e',
  pink: '#ff5ec4',
  cyan: '#5ef0ff',
  amber: '#ffc94a',
  white: '#e8e4ff',
  red: '#ff4a6b',
};

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((r) => r.map((v) => (v + 0.5) / 16));

export const bayer = (x: number, y: number) => BAYER4[y & 3][x & 3];

export function createPixelCanvas(w = VIEW_W, h = VIEW_H) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.className = 'pixel-canvas';
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

export function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

export function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Bresenham line, optionally dashed (on/off pattern in pixels). */
export function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, dash = 0, offset = 0) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, i = offset;
  ctx.fillStyle = color;
  for (;;) {
    if (!dash || Math.floor(i / dash) % 2 === 0) ctx.fillRect(x0, y0, 1, 1);
    i++;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

export function ring(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, dash = 0, offset = 0) {
  const steps = Math.max(16, Math.round(r * 8));
  let last = '';
  for (let i = 0; i < steps; i++) {
    if (dash && Math.floor((i + offset) / dash) % 2 === 1) continue;
    const a = (i / steps) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
    const k = `${x},${y}`;
    if (k !== last) px(ctx, x, y, color);
    last = k;
  }
}

/** A shaded, dithered sphere lit from the sun (left). */
export function planet(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  palette: readonly [string, string, string],
  opts: { light?: [number, number, number]; bands?: boolean; seed?: number } = {},
) {
  const [lx, ly, lz] = opts.light ?? [-0.75, -0.35, 0.55];
  const rnd = seededRandom(opts.seed ?? 1);
  const bandPhase = rnd() * 10;
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d2 = x * x + y * y;
      if (d2 > r * r + r * 0.6) continue;
      const nx = x / r, ny = y / r;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      let l = nx * lx + ny * ly + nz * lz;
      if (opts.bands) l += Math.sin(ny * 9 + bandPhase) * 0.12;
      const t = bayer(cx + x, cy + y) * 0.35;
      const color = l + t > 0.75 ? palette[0] : l + t > 0.25 ? palette[1] : l + t > -0.05 ? palette[2] : PALETTE.void;
      px(ctx, cx + x, cy + y, color);
    }
  }
}

/** Soft glow made of dithered concentric rings. */
export function glow(ctx: CanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number, color: string, strength = 0.6) {
  for (let y = Math.floor(cy - r1); y <= cy + r1; y++) {
    for (let x = Math.floor(cx - r1); x <= cx + r1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < r0 || d > r1) continue;
      const k = (1 - (d - r0) / (r1 - r0)) * strength;
      if (k > bayer(x, y)) px(ctx, x, y, color);
    }
  }
}

/** Pre-rendered nebula + static stars. Expensive, so render once to an offscreen canvas. */
export function renderNebula(w: number, h: number, seed: number, colors = [PALETTE.violet, PALETTE.purple, PALETTE.dusk]) {
  const { canvas, ctx } = createPixelCanvas(w, h);
  rect(ctx, 0, 0, w, h, PALETTE.void);
  const rnd = seededRandom(seed);
  const blobs = Array.from({ length: 14 }, () => ({ x: rnd() * w, y: h * 0.2 + rnd() * h * 0.6, r: 20 + rnd() * 60, s: 0.3 + rnd() * 0.7 }));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let d = 0;
      for (const b of blobs) {
        const dist2 = ((x - b.x) ** 2 + (y - b.y) ** 2) / (b.r * b.r);
        d += b.s * Math.exp(-dist2 * 2);
      }
      const t = bayer(x, y);
      if (d > 1.1 + t * 0.5) px(ctx, x, y, colors[2]);
      else if (d > 0.6 + t * 0.4) px(ctx, x, y, colors[1]);
      else if (d > 0.2 + t * 0.3) px(ctx, x, y, colors[0]);
    }
  }
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(rnd() * w), y = Math.floor(rnd() * h);
    px(ctx, x, y, rnd() > 0.85 ? PALETTE.white : rnd() > 0.5 ? '#8a80c0' : '#4a4280');
  }
  return canvas;
}

export interface Twinkler { x: number; y: number; phase: number; speed: number; color: string }

export function makeTwinklers(w: number, h: number, n: number, seed: number): Twinkler[] {
  const rnd = seededRandom(seed);
  return Array.from({ length: n }, () => ({
    x: Math.floor(rnd() * w), y: Math.floor(rnd() * h), phase: rnd() * 6.28, speed: 0.5 + rnd() * 2,
    color: rnd() > 0.7 ? PALETTE.cyan : rnd() > 0.5 ? PALETTE.pink : PALETTE.white,
  }));
}

export function drawTwinklers(ctx: CanvasRenderingContext2D, stars: Twinkler[], t: number) {
  for (const s of stars) {
    const v = Math.sin(t * s.speed + s.phase);
    if (v > 0.2) px(ctx, s.x, s.y, s.color);
    if (v > 0.85) {
      px(ctx, s.x - 1, s.y, s.color); px(ctx, s.x + 1, s.y, s.color);
      px(ctx, s.x, s.y - 1, s.color); px(ctx, s.x, s.y + 1, s.color);
    }
  }
}

/** Throttled animation loop: lofi games don't need 60fps. Returns a stop fn. */
export function animate(fps: number, draw: (t: number) => void): () => void {
  let raf = 0, last = 0, running = true;
  const frame = (now: number) => {
    if (!running) return;
    if (now - last >= 1000 / fps) { last = now; draw(now / 1000); }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { running = false; cancelAnimationFrame(raf); };
}
