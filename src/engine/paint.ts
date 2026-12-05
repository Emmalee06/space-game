/**
 * Pixel painting toolkit. All art in Elysium is drawn in code at 320x180 and
 * scaled up with nearest-neighbour filtering, so every pixel is deliberate.
 *
 * Two ways to draw:
 *  - `Buf`  : an ImageData-backed buffer for heavy per-pixel work (planets,
 *             nebulae). Bake once, blit many times.
 *  - ctx helpers (px, rect, line…) for cheap per-frame details.
 */

/** Viewport art resolution (the game world). */
export const W = 480;
export const H = 270;
/** High-definition canvas: cinematic scenes draw at 2x the viewport resolution. */
export const HW = 960;
export const HH = 540;
/** The whole console frame, in the same pixel units. */
export const FW = 640;
export const FH = 360;
/** Where the viewport sits inside the frame. */
export const VP = { x: 80, y: 8 };

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/** Ordered-dither threshold in [0,1) for a pixel. */
export const bayer = (x: number, y: number) => BAYER[((y & 3) << 2) | (x & 3)];

// ---- colour ------------------------------------------------------------------

const rgbCache = new Map<string, [number, number, number]>();
export function rgb(hex: string): [number, number, number] {
  let c = rgbCache.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, c);
  }
  return c;
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b);
  const m = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `#${((1 << 24) | (m(r1, r2) << 16) | (m(g1, g2) << 8) | m(b1, b2)).toString(16).slice(1)}`;
}

/** Pick from a ramp (dark → light) with ordered dithering between steps. */
export function ramp(colors: readonly string[], v: number, x: number, y: number, ditherAmt = 1): string {
  const n = colors.length - 1;
  const f = Math.max(0, Math.min(0.9999, v)) * n;
  const i = Math.floor(f);
  const frac = f - i;
  // Only dither near the band edge: keeps flat painterly bands like the refs.
  const edge = 0.5 + (bayer(x, y) - 0.5) * ditherAmt;
  return colors[Math.min(n, frac > edge ? i + 1 : i)];
}

// ---- buffers -----------------------------------------------------------------

export class Buf {
  readonly data: ImageData;
  readonly u32: Uint32Array;
  constructor(readonly w: number, readonly h: number) {
    this.data = new ImageData(w, h);
    this.u32 = new Uint32Array(this.data.data.buffer);
  }
  set(x: number, y: number, hex: string, a = 255) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const [r, g, b] = rgb(hex);
    this.u32[y * this.w + x] = (a << 24) | (b << 16) | (g << 8) | r;
  }
  get(x: number, y: number) {
    return this.u32[(y | 0) * this.w + (x | 0)];
  }
  toCanvas(): HTMLCanvasElement {
    const c = canvas(this.w, this.h);
    c.getContext('2d')!.putImageData(this.data, 0, 0);
    return c;
  }
}

export function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: HTMLCanvasElement) {
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  return x;
}

// ---- immediate helpers -------------------------------------------------------

export type Ctx = CanvasRenderingContext2D;

export function px(g: Ctx, x: number, y: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), 1, 1);
}

export function rect(g: Ctx, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function line(g: Ctx, x0: number, y0: number, x1: number, y1: number, c: string, dash = 0, off = 0) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, i = off;
  g.fillStyle = c;
  for (let guard = 0; guard < 2000; guard++) {
    if (!dash || Math.floor(i / dash) % 2 === 0) g.fillRect(x0, y0, 1, 1);
    i++;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

/** Dithered soft glow (no alpha blending: keeps the palette strict). */
export function glow(g: Ctx, cx: number, cy: number, r0: number, r1: number, c: string, k = 0.5, sy = 1) {
  g.fillStyle = c;
  for (let y = Math.floor(cy - r1 * sy); y <= cy + r1 * sy; y++) {
    for (let x = Math.floor(cx - r1); x <= cx + r1; x++) {
      const d = Math.hypot(x - cx, (y - cy) / sy);
      if (d < r0 || d > r1) continue;
      if ((1 - (d - r0) / (r1 - r0)) * k > bayer(x, y)) g.fillRect(x, y, 1, 1);
    }
  }
}

/** 4-point sparkle star, the signature star shape of the reference art. */
export function sparkle(g: Ctx, x: number, y: number, size: number, core: string, arm: string) {
  x = Math.round(x); y = Math.round(y);
  for (let i = 1; i <= size; i++) {
    const c = i === size ? mix(arm, '#07060f', 0.5) : arm;
    px(g, x + i, y, c); px(g, x - i, y, c); px(g, x, y + i, c); px(g, x, y - i, c);
  }
  if (size >= 3) { px(g, x + 1, y + 1, arm); px(g, x - 1, y - 1, arm); px(g, x + 1, y - 1, arm); px(g, x - 1, y + 1, arm); }
  px(g, x, y, core);
}

/** Pixel-perfect filled ellipse with a per-pixel colour function. */
export function ellipse(
  g: Ctx, cx: number, cy: number, rx: number, ry: number,
  color: string | ((nx: number, ny: number, x: number, y: number) => string | null),
) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
      if (nx * nx + ny * ny > 1) continue;
      const c = typeof color === 'string' ? color : color(nx, ny, x, y);
      if (c) px(g, x, y, c);
    }
  }
}

/** Polygon fill (scanline, even-odd). Used for silhouettes and architecture. */
export function poly(g: Ctx, pts: [number, number][], c: string) {
  const ys = pts.map((p) => p[1]);
  const y0 = Math.floor(Math.min(...ys)), y1 = Math.ceil(Math.max(...ys));
  g.fillStyle = c;
  for (let y = y0; y <= y1; y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= y + 0.5 && by > y + 0.5) || (by <= y + 0.5 && ay > y + 0.5)) xs.push(ax + ((y + 0.5 - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) g.fillRect(Math.round(xs[i]), y, Math.round(xs[i + 1]) - Math.round(xs[i]), 1);
  }
}

/**
 * Draw a sprite defined as text rows. '.' or ' ' is transparent; every other
 * character maps to a palette colour. Cached per (rows, palette).
 */
const spriteCache = new Map<string, HTMLCanvasElement>();
export function sprite(rows: readonly string[], pal: Record<string, string>, key?: string): HTMLCanvasElement {
  const k = key ?? rows.join('|') + JSON.stringify(pal);
  let c = spriteCache.get(k);
  if (c) return c;
  const w = Math.max(...rows.map((r) => r.length));
  c = canvas(w, rows.length);
  const g = ctx2d(c);
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.' && ch !== ' ' && pal[ch]) px(g, x, y, pal[ch]); }));
  spriteCache.set(k, c);
  return c;
}

/** Outline anything already drawn on a canvas (1px, 4-neighbour). */
export function outline(src: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const w = src.width + 2, h = src.height + 2;
  const out = canvas(w, h);
  const g = ctx2d(out);
  const d = src.getContext('2d')!.getImageData(0, 0, src.width, src.height).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < src.width && y < src.height && d[(y * src.width + x) * 4 + 3] > 0;
  g.fillStyle = color;
  for (let y = -1; y <= src.height; y++)
    for (let x = -1; x <= src.width; x++)
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) g.fillRect(x + 1, y + 1, 1, 1);
  g.drawImage(src, 1, 1);
  return out;
}
