import { W, H, type Ctx } from '../engine/paint';
import { ditherPattern } from '../engine/stage';
import { data, image } from './assets';

/**
 * Shared pieces of the painted cutscenes (art/city.py, frontier.py,
 * galaxy.py, exterior.py): loading a plate set, parallax, drifting mist,
 * rain, and the small effects the story's beats are told with. Everything
 * here draws whole pixels at the scene's 480x270: dithered fills, never
 * smooth gradients.
 */

export interface Frame { name: string; x: number; y: number; w: number; h: number }

export const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Load a scene's JSON and its PNGs (by path, relative to the scene folder). */
export function plates<J>(dir: string, json: string, files: string[]): Promise<{ j: J; img: Record<string, HTMLImageElement> }> {
  return (async () => {
    const j = await data<J>(`scenes/${dir}/${json}`);
    const ims = await Promise.all(files.map((f) => image(`scenes/${dir}/${f}.png`)));
    const img: Record<string, HTMLImageElement> = {};
    files.forEach((f, i) => { img[f] = ims[i]; });
    return { j, img };
  })();
}

/** A slow camera drift across a plate `span` pixels wider than the screen. */
export const drift = (t: number, span: number, period = 140) => Math.round(span / 2 + Math.sin((t / period) * Math.PI * 2) * (span / 2));

/** Draw a sprite frame centred on (x, y), optionally mirrored. */
export function sprite(g: Ctx, sheet: HTMLImageElement, f: Frame | undefined, x: number, y: number, flip = false) {
  if (!f) return;
  const dx = Math.round(x - f.w / 2), dy = Math.round(y - f.h / 2);
  if (flip) {
    g.save(); g.translate(Math.round(x) * 2, 0); g.scale(-1, 1);
    g.drawImage(sheet, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h);
    g.restore();
  } else g.drawImage(sheet, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h);
}

/** A dithered glow: whole pixels at a density of `lvl`/16. */
export function halo(g: Ctx, x: number, y: number, r: number, c: string, lvl: number, sy = 0.8) {
  if (r <= 0 || lvl <= 0) return;
  g.fillStyle = ditherPattern(g, Math.max(1, Math.min(16, Math.round(lvl))), c);
  g.beginPath(); g.ellipse(Math.round(x), Math.round(y), Math.round(r), Math.max(1, Math.round(r * sy)), 0, 0, Math.PI * 2); g.fill();
}

/** A banded light: concentric dithered discs, densest at the heart. */
export function glowBands(g: Ctx, x: number, y: number, r: number, c: string, k = 1, sy = 0.8) {
  for (const [f, l] of [[1, 2], [0.66, 4], [0.38, 7]] as [number, number][]) halo(g, x, y, r * f, c, l * k, sy);
}

/** A dotted pixel line (lanes, beams, tethers); `off` scrolls the dots. */
export function dotLine(g: Ctx, x0: number, y0: number, x1: number, y1: number, c: string, step = 3, off = 0) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  g.fillStyle = c;
  const o = ((Math.floor(off) % step) + step) % step;
  for (let s = o; s < n; s += step) g.fillRect(Math.round(x0 + ((x1 - x0) * s) / n), Math.round(y0 + ((y1 - y0) * s) / n), 1, 1);
}

/** A ring of single pixels (an ellipse outline). */
export function ring(g: Ctx, x: number, y: number, r: number, c: string, sy = 1, gap = 1) {
  const n = Math.max(8, Math.round(r * 2 * Math.PI / (1 + gap)));
  g.fillStyle = c;
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * sy), 1, 1); }
}

/** An explosion at phase k (0..1): a white core, a ring of sparks flying out, then nothing. */
export function burst(g: Ctx, x: number, y: number, k: number, c: string, R: number) {
  if (k < 0 || k > 1) return;
  if (k < 0.25) { halo(g, x, y, R * 0.3 * (1 - k * 2), '#fff6dc', 12); halo(g, x, y, R * 0.5 * (0.5 + k), c, 6); }
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + i * 0.7, d = R * ease(k) * (0.6 + ((i * 37) % 10) / 25);
    g.fillStyle = k < 0.5 ? '#ffe0a0' : c;
    g.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d * 0.8), k < 0.6 ? 2 : 1, 1);
  }
}

/** Fire: rising pixel flames over a breathing ember glow. */
export function fire(g: Ctx, t: number, x: number, y: number, s = 6) {
  halo(g, x, y - s * 0.4, s * 2.4 + Math.sin(t * 9 + x) * 1.2, '#b8583e', 3, 0.7);
  halo(g, x, y - s * 0.3, s * 1.2, '#e0844a', 6, 0.8);
  const cols = ['#fff6dc', '#ffe0a0', '#f6b468', '#e0844a', '#b8583e', '#8a3a3a'];
  for (let i = 0; i < 12; i++) {
    const ph = (t * 1.7 + i * 0.37 + x * 0.01) % 1;
    const px = x + Math.sin(i * 2.3 + t * 4) * s * 0.55 * (1 - ph) + (i % 3 - 1);
    const py = y - ph * s * 2.2;
    g.fillStyle = cols[Math.min(cols.length - 1, Math.floor(ph * cols.length))];
    g.fillRect(Math.round(px), Math.round(py), ph < 0.4 ? 2 : 1, ph < 0.3 ? 2 : 1);
  }
}

/** Smoke: dithered puffs climbing and spreading, thinning as they go. */
export function smoke(g: Ctx, t: number, x: number, y: number, rise = 90, c = '#241a3a', n = 7, wind = 0.3) {
  for (let i = 0; i < n; i++) {
    const ph = (t * 0.09 + i / n + x * 0.003) % 1;
    const r = 3 + ph * 14;
    halo(g, x + ph * rise * wind + Math.sin(t * 0.6 + i) * 3, y - ph * rise, r, c, Math.round((1 - ph) * 8) + 1, 0.7);
  }
}

/** Paper lanterns going up from the street, swaying. */
export function lanterns(g: Ctx, t: number, n: number, seed: number, cols: string[], x0: number, x1: number, ground: number, speed = 0.06) {
  for (let i = 0; i < n; i++) {
    const h = (seed * 31 + i * 97) % 1000 / 1000;
    const ph = (t * speed * (0.7 + h * 0.6) + i / n) % 1;
    const x = x0 + ((i * 53 + seed * 7) % Math.max(1, x1 - x0)) + Math.sin(t * 0.8 + i) * 3 + ph * 12;
    const y = ground - ph * (ground + 20);
    const c = cols[i % cols.length];
    halo(g, x, y, 3, c, 4);
    g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), 2, 2);
    g.fillStyle = '#fff6dc'; g.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
}

const tints = new Map<string, HTMLCanvasElement>();
/** An image recoloured to one colour where it is opaque (fog banks). */
export function tinted(img: HTMLImageElement, color: string): HTMLCanvasElement {
  const key = `${img.src}|${color}`;
  let c = tints.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const cg = c.getContext('2d')!;
    cg.drawImage(img, 0, 0);
    cg.globalCompositeOperation = 'source-in';
    cg.fillStyle = color; cg.fillRect(0, 0, c.width, c.height);
    tints.set(key, c);
  }
  return c;
}

/** Draw a horizontally wrapping image so it covers the screen at offset x. */
export function wrapX(g: Ctx, img: CanvasImageSource & { width: number }, x: number, y = 0) {
  const w = img.width;
  let ox = Math.round(((x % w) + w) % w) - w;
  for (; ox < W; ox += w) g.drawImage(img, ox, y);
}

/** Lighten a hex colour toward white by k (for mist made of the air's own colour). */
export function lighten(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(v + (255 - v) * k).toString(16).padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

/** Rain in two depths: far drops short and dim, near drops long and bright, splashing at the kerb. */
export class Rain {
  private drops: { x: number; y: number; v: number; near: boolean }[] = [];
  constructor(n = 150, seed = 3) {
    for (let i = 0; i < n; i++) {
      const h = ((i * 9301 + seed * 49297) % 233280) / 233280;
      const h2 = ((i * 4021 + seed * 7919) % 1000) / 1000;
      this.drops.push({ x: h * (W + 40), y: h2 * H, v: 150 + h2 * 90, near: i % 3 === 0 });
    }
  }
  draw(g: Ctx, t: number, near: boolean, colFar: string, colNear: string, ground = H) {
    for (const d of this.drops) {
      if (d.near !== near) continue;
      const v = d.near ? d.v * 1.4 : d.v;
      const y = ((d.y + t * v) % (H + 16)) - 8;
      const x = Math.round((((d.x - t * v * 0.14) % (W + 40)) + W + 40) % (W + 40) - 20);
      const len = d.near ? 5 : 3;
      g.fillStyle = d.near ? colNear : colFar;
      g.fillRect(x, Math.round(y), 1, len - 2);
      g.fillRect(x - 1, Math.round(y) + len - 2, 1, 2);
      if (d.near && y > ground && y < ground + 10) { g.fillRect(x - 2, ground + 3, 1, 1); g.fillRect(x + 1, ground + 3, 1, 1); }
    }
  }
}

/** Cinema bars, top and bottom. */
export function letterbox(g: Ctx) {
  g.fillStyle = '#05061a'; g.fillRect(0, 0, W, 10); g.fillRect(0, H - 10, W, 10);
}
