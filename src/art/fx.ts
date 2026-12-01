import { H, W, bayer, canvas, ctx2d, ellipse, glow, mix, px, type Ctx } from '../engine/paint';
import { rng } from '../engine/rng';
import type { Cam } from '../engine/tween';
import { C, R } from './palette';

/** Explosion: flash, expanding dithered shockwave, debris. age in seconds. */
export function burst(g: Ctx, x: number, y: number, age: number, seed = 1, size = 1, pal: readonly string[] = R.warm) {
  if (age < 0 || age > 3) return;
  const r = rng(seed);
  const rad = (4 + age * 26) * size;
  if (age < 0.25) glow(g, x, y, 0, 10 * size, C.white, 1 - age * 3);
  // Shockwave ring
  for (let a = 0; a < Math.PI * 2; a += 0.04) {
    const rx = x + Math.cos(a) * rad, ry = y + Math.sin(a) * rad * 0.7;
    if (bayer(Math.round(rx), Math.round(ry)) < 1 - age / 2) px(g, rx, ry, age < 1 ? pal[5] ?? C.white : pal[3]);
  }
  // Fireball
  const fr = Math.max(0, (8 - age * 4) * size);
  if (fr > 0) ellipse(g, x, y, fr, fr, (nx, ny, px_, py_) => {
    const d = Math.hypot(nx, ny);
    return bayer(px_, py_) < 1 - d * 0.6 ? pal[Math.max(0, Math.min(pal.length - 1, Math.round((1 - d) * (pal.length - 1) - age * 2)))] : null;
  });
  // Debris
  for (let i = 0; i < 24 * size; i++) {
    const a = r() * Math.PI * 2, sp = (10 + r() * 40) * size;
    const dx = x + Math.cos(a) * sp * age, dy = y + Math.sin(a) * sp * age * 0.8 + age * age * 4;
    if (age < 2.4 - r()) px(g, dx, dy, r() > 0.5 ? pal[4] ?? C.amber : pal[2]);
  }
}

/** Fireflies / spores drifting. */
export function motes(g: Ctx, t: number, seed: number, n: number, area: [number, number, number, number], colors: string[]) {
  const r = rng(seed);
  const [x0, y0, w, h] = area;
  for (let i = 0; i < n; i++) {
    const bx = r() * w, by = r() * h, ph = r() * 6.28, sp = 0.3 + r() * 0.6;
    const x = x0 + ((bx + Math.sin(t * sp + ph) * 8 + t * 2 * sp) % w);
    const y = y0 + ((by + Math.cos(t * sp * 0.7 + ph) * 5) % h);
    if (Math.sin(t * 2 + ph * 3) > -0.2) px(g, x, y, colors[i % colors.length]);
  }
}

/**
 * Draw something through a camera. z>1 zooms in (pixels get chunkier, which
 * is the look we want for "cinematic" pushes in pixel art).
 */
const zoomBuf = canvas(W, H);
const zg = ctx2d(zoomBuf);
export function withCam(g: Ctx, c: Cam, draw: (g: Ctx) => void) {
  if (Math.abs(c.z - 1) < 0.01) {
    g.save();
    g.translate(-Math.round(c.x), -Math.round(c.y));
    draw(g);
    g.restore();
    return;
  }
  zg.fillStyle = C.void;
  zg.fillRect(0, 0, W, H);
  zg.save();
  zg.translate(-Math.round(c.x), -Math.round(c.y));
  draw(zg);
  zg.restore();
  const sw = W / c.z, sh = H / c.z;
  g.drawImage(zoomBuf, (W - sw) / 2, (H - sh) / 2, sw, sh, 0, 0, W, H);
}

/** Horizontal scanline + vignette overlay for the "recorded" interior look. */
export function vignette(g: Ctx, strength = 0.5, color: string = C.void) {
  g.fillStyle = color;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x - W / 2) / (W / 2), dy = (y - H / 2) / (H / 2);
      const d = dx * dx * 0.6 + dy * dy * 0.9;
      if (d * strength - 0.35 > bayer(x, y)) g.fillRect(x, y, 1, 1);
    }
  }
}

/** Light pool on a floor, dithered. */
export function lightPool(g: Ctx, cx: number, cy: number, rx: number, ry: number, color: string, k = 0.5) {
  glow(g, cx, cy, 0, rx, color, k, ry / rx);
}

export const fade = (c: string, t: number) => mix(c, C.void, t);
