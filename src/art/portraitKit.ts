import { canvas, ctx2d, ellipse, mix, poly, px, ramp, type Ctx } from '../engine/paint';
import type { Ramp } from './palette';

/** Shared tools for painting 64x64 portraits: one key light upper-left, rim light right. */
export const S = 64;

/** Shaded ellipse, lit from the top-left, dithered between tones. */
export function ball(g: Ctx, cx: number, cy: number, rx: number, ry: number, pal: Ramp, bias = 0, d = 0.8) {
  ellipse(g, cx, cy, rx, ry, (nx, ny, x, y) => ramp(pal, 0.6 - nx * 0.3 - ny * 0.32 + bias, x, y, d));
}

export function shadedPoly(g: Ctx, pts: [number, number][], pal: Ramp, bias = 0) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const tmp = canvas(S, S);
  const tg = ctx2d(tmp);
  poly(tg, pts, '#ffffff');
  const d = tg.getImageData(0, 0, S, S).data;
  for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) {
    if (x < 0 || y < 0 || x >= S || y >= S || !d[(y * S + x) * 4 + 3]) continue;
    const nx = (x - (x0 + x1) / 2) / Math.max(1, (x1 - x0) / 2), ny = (y - (y0 + y1) / 2) / Math.max(1, (y1 - y0) / 2);
    px(g, x, y, ramp(pal, 0.55 - nx * 0.3 - ny * 0.2 + bias, x, y, 0.8));
  }
}

/** Rim light: paint the right-hand silhouette edge in an accent colour. */
export function rim(cv: HTMLCanvasElement, color: string, width = 1) {
  const g = ctx2d(cv);
  const img = g.getImageData(0, 0, cv.width, cv.height);
  const a = (x: number, y: number) => x >= 0 && y >= 0 && x < cv.width && y < cv.height && img.data[(y * cv.width + x) * 4 + 3] > 0;
  const hits: [number, number][] = [];
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
    if (!a(x, y)) continue;
    for (let k = 1; k <= width; k++) if (!a(x + k, y)) { hits.push([x, y]); break; }
  }
  for (const [x, y] of hits) px(g, x, y, (x + y) % 3 === 0 ? mix(color, '#ffffff', 0.3) : color);
}

export const SKIN_BROWN = ['#3a1e14', '#6a3a26', '#94573a', '#b8784e', '#d89a6c', '#f0c09a'];
export const SKIN_LIGHT = ['#4a2a2a', '#8a5048', '#c07a68', '#e0a088', '#f4c4a8', '#ffe4d0'];
export const SKIN_TAN = ['#3a2018', '#6e4030', '#a06448', '#c88a62', '#e6b088', '#fcd8b4'];
export const SKIN_PALE = ['#3a3048', '#6a5a80', '#9a88b0', '#c4b4d8', '#e4daf2', '#fbf6ff'];
export const SILVER = ['#2a2a3a', '#4a4a60', '#7a7a94', '#a8a8c0', '#d4d4e6', '#f4f4ff'];
