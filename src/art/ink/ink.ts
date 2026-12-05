import { canvas, ctx2d, mix, rgb, type Ctx } from '../../engine/paint';

/**
 * INK — "illustrate, then pixelate".
 *
 * Everything in the new art direction is drawn the way a pixel artist plans a
 * piece: organic silhouettes (curves, not primitives), flat colour masses with
 * crisp cel shadows and light edges, layered atmosphere that fades into haze.
 * The vector drawing is then snapped to a limited palette with hard alpha,
 * hue-shifted selective outlines and coloured rim light, so it reads as clean
 * hand-placed pixel clusters rather than blur.
 */

export type Pt = [number, number];

/** Smooth closed (or open) path through points (Catmull-Rom → Bézier). */
export function smooth(pts: Pt[], closed = true, t = 0.5): Path2D {
  const p = new Path2D();
  const n = pts.length;
  if (n < 2) return p;
  const at = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  p.moveTo(pts[0][0], pts[0][1]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const c1: Pt = [p1[0] + ((p2[0] - p0[0]) * t) / 3, p1[1] + ((p2[1] - p0[1]) * t) / 3];
    const c2: Pt = [p2[0] - ((p3[0] - p1[0]) * t) / 3, p2[1] - ((p3[1] - p1[1]) * t) / 3];
    p.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p2[0], p2[1]);
  }
  if (closed) p.closePath();
  return p;
}

/** Straight-edged polygon. */
export function poly(pts: Pt[]): Path2D {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}

export function oval(cx: number, cy: number, rx: number, ry: number, rot = 0): Path2D {
  const p = new Path2D();
  p.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
  return p;
}

/** A copy of a path moved (and optionally scaled about a point). */
export function moved(path: Path2D, dx: number, dy: number): Path2D {
  const p = new Path2D();
  p.addPath(path, new DOMMatrix().translate(dx, dy));
  return p;
}

const BIG = (() => { const p = new Path2D(); p.rect(-1e4, -1e4, 2e4, 2e4); return p; })();

export interface Cel {
  base: string;
  /** Core shadow on the side away from the key light. */
  shade?: string;
  /** Deepest occlusion, a thinner band inside the shadow. */
  deep?: string;
  /** Lit edge facing the key light. */
  light?: string;
}

/**
 * Fill a shape with cel shading. The key light comes from the upper left: the
 * shadow is the part of the shape not covered by itself shifted toward the
 * light (a crisp crescent on the far side), the light edge likewise.
 * `s`/`l` are offsets in drawing units.
 */
export function cel(g: Ctx, path: Path2D, c: Cel, s: Pt = [-5, -6], l: Pt = [2, 2.4], d?: Pt) {
  g.save();
  g.clip(path);
  g.fillStyle = c.light ?? c.base;
  g.fill(path);
  if (c.light) { g.fillStyle = c.base; g.fill(moved(path, l[0], l[1])); }
  if (c.shade) {
    g.save();
    const inv = new Path2D(BIG); inv.addPath(moved(path, s[0], s[1]));
    g.clip(inv, 'evenodd');
    g.fillStyle = c.shade; g.fill(path);
    if (c.deep) {
      const dd = d ?? [s[0] * 0.35, s[1] * 0.35];
      g.restore(); g.save();
      const inv2 = new Path2D(BIG); inv2.addPath(moved(path, dd[0], dd[1]));
      g.clip(inv2, 'evenodd');
      g.fillStyle = c.deep; g.fill(path);
    }
    g.restore();
  }
  g.restore();
}

/** Paint inside `clipPath` only. */
export function within(g: Ctx, clipPath: Path2D, fn: () => void) {
  g.save(); g.clip(clipPath); fn(); g.restore();
}

export function fill(g: Ctx, path: Path2D, c: string) { g.fillStyle = c; g.fill(path); }

/** A tapered brush stroke along points (hair strands, folds, roots, tendrils). */
export function brush(g: Ctx, pts: Pt[], w0: number, w1: number, c: string) {
  if (pts.length < 2) return;
  const L: Pt[] = [], R: Pt[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    const w = (w0 + (w1 - w0) * (i / (n - 1))) / 2;
    L.push([pts[i][0] - dy * w, pts[i][1] + dx * w]);
    R.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
  }
  g.fillStyle = c;
  g.fill(smooth([...L, ...R.reverse()], true, 0.3));
}

/** A plain stroke along a smooth open curve. */
export function line(g: Ctx, pts: Pt[], w: number, c: string) {
  g.save();
  g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round';
  g.stroke(pts.length > 2 ? smooth(pts, false) : poly(pts));
  g.restore();
}

// ---------------------------------------------------------------------------
// Pixelation

export interface PixOpts {
  /** Colours to snap to. If omitted every colour is kept (alpha still hardened). */
  pal?: string[];
  /** Alpha below this is cut. */
  cut?: number;
  /** Ordered-dither strength (0..1) before snapping, for smoother gradients. */
  dither?: number;
  /** Keep alpha in steps (translucent subjects): number of levels. */
  alphaSteps?: number;
  /** Outer outline: darkened, hue-shifted version of the touching colour. */
  outline?: string | null;
  outlineMix?: number;
  /** Coloured rim light on edges facing (dx, dy). */
  rim?: { c: string; dx: number; dy: number; k?: number; w?: number } | null;
}

const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** Snap a canvas in place to a palette with hard alpha; optional outline and rim. */
export function pixelate(cv: HTMLCanvasElement, o: PixOpts = {}) {
  const g = ctx2d(cv);
  const w = cv.width, h = cv.height;
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const cut = (o.cut ?? 0.5) * 255;
  const pal = o.pal?.map(rgb);
  const memo = new Map<number, number>();
  const nearest = (r: number, gg: number, b: number) => {
    const key = (r << 16) | (gg << 8) | b;
    const m = memo.get(key);
    if (m !== undefined) return m;
    let best = 0, bd = 1e9;
    for (let i = 0; i < pal!.length; i++) {
      const [pr, pg, pb] = pal![i];
      // weighted distance (perceptual-ish)
      const dr = r - pr, dg = gg - pg, db = b - pb, rm = (r + pr) / 2;
      const dist = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
      if (dist < bd) { bd = dist; best = i; }
    }
    const [pr, pg, pb] = pal![best];
    const v = (pr << 16) | (pg << 8) | pb;
    memo.set(key, v);
    return v;
  };
  const steps = o.alphaSteps ?? 0;
  const dz = (o.dither ?? 0) * 28;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a < cut) { d[i + 3] = 0; continue; }
    if (pal) {
      let r = d[i], gg = d[i + 1], b = d[i + 2];
      if (dz) { const px = (i >> 2) % w, py = ((i >> 2) / w) | 0; const o2 = (B4[(py & 3) * 4 + (px & 3)] / 16 - 0.47) * dz; r = clamp(r + o2); gg = clamp(gg + o2); b = clamp(b + o2); }
      const v = nearest(r, gg, b);
      d[i] = v >> 16; d[i + 1] = (v >> 8) & 255; d[i + 2] = v & 255;
    }
    d[i + 3] = steps ? Math.round((Math.ceil((a / 255) * steps) / steps) * 255) : 255;
  }
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
  if (o.rim) {
    const { c, dx, dy, k = 0.65, w: rw = 1 } = o.rim;
    const [rr, rg, rb] = rgb(c);
    const hits: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      for (let s = 1; s <= rw; s++) if (!solid(x + dx * s, y + dy * s)) { hits.push((y * w + x) * 4); break; }
    }
    for (const i of hits) { d[i] += (rr - d[i]) * k; d[i + 1] += (rg - d[i + 1]) * k; d[i + 2] += (rb - d[i + 2]) * k; }
  }
  if (o.outline !== null && o.outline !== undefined) {
    const [orr, og, ob] = rgb(o.outline);
    const t = o.outlineMix ?? 0.72;
    const marks: [number, number][] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (solid(x, y)) continue;
      const nb = solid(x - 1, y) ? (y * w + x - 1) : solid(x + 1, y) ? (y * w + x + 1) : solid(x, y - 1) ? ((y - 1) * w + x) : solid(x, y + 1) ? ((y + 1) * w + x) : -1;
      if (nb >= 0) marks.push([(y * w + x) * 4, nb * 4]);
    }
    for (const [i, j] of marks) {
      d[i] = d[j] + (orr - d[j]) * t; d[i + 1] = d[j + 1] + (og - d[j + 1]) * t; d[i + 2] = d[j + 2] + (ob - d[j + 2]) * t; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return cv;
}

/** Draw with vector tools at a scale, then pixelate. */
export function render(w: number, h: number, scale: number, draw: (g: Ctx) => void, o: PixOpts = {}) {
  const cv = canvas(Math.ceil(w * scale), Math.ceil(h * scale));
  const g = ctx2d(cv);
  g.imageSmoothingEnabled = true;
  g.save(); g.scale(scale, scale); draw(g); g.restore();
  return pixelate(cv, o);
}

// ---------------------------------------------------------------------------
// Atmosphere helpers (vector, before pixelation)

/** Vertical gradient fill of a rect. */
export function vgrad(g: Ctx, x: number, y: number, w: number, h: number, stops: [number, string][]) {
  const gr = g.createLinearGradient(0, y, 0, y + h);
  for (const [t, c] of stops) gr.addColorStop(t, c);
  g.fillStyle = gr; g.fillRect(x, y, w, h);
}

/** Soft radial glow (additive-looking via alpha). */
export function glow(g: Ctx, x: number, y: number, r: number, c: string, a = 0.6) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  const [R, G, B] = rgb(c);
  gr.addColorStop(0, `rgba(${R},${G},${B},${a})`);
  gr.addColorStop(0.35, `rgba(${R},${G},${B},${a * 0.45})`);
  gr.addColorStop(1, `rgba(${R},${G},${B},0)`);
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** A diagonal light shaft (soft-edged quad). */
export function shaft(g: Ctx, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, c: string, a = 0.25) {
  const [R, G, B] = rgb(c);
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  gr.addColorStop(0, `rgba(${R},${G},${B},${a})`);
  gr.addColorStop(0.7, `rgba(${R},${G},${B},${a * 0.5})`);
  gr.addColorStop(1, `rgba(${R},${G},${B},0)`);
  g.fillStyle = gr;
  g.fill(poly([[x0 + nx * w0, y0 + ny * w0], [x1 + nx * w1, y1 + ny * w1], [x1 - nx * w1, y1 - ny * w1], [x0 - nx * w0, y0 - ny * w0]]));
}

/** A haze wash: fills the rect toward a colour, strongest at `at` (0 top, 1 bottom). */
export function haze(g: Ctx, x: number, y: number, w: number, h: number, c: string, a: number, at = 1) {
  const [R, G, B] = rgb(c);
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, `rgba(${R},${G},${B},${at < 0.5 ? a : 0})`);
  gr.addColorStop(Math.max(0.01, Math.min(0.99, at)), `rgba(${R},${G},${B},${a})`);
  gr.addColorStop(1, `rgba(${R},${G},${B},${at > 0.5 ? a : 0})`);
  g.fillStyle = gr; g.fillRect(x, y, w, h);
}

/** Bloom: blur a copy of the bright parts and add it back (call after pixelation, then pixelate again for banded glow). */
export function bloom(cv: HTMLCanvasElement, radius = 10, strength = 0.6, threshold = 0.62) {
  const w = cv.width, h = cv.height;
  const src = ctx2d(cv).getImageData(0, 0, w, h);
  const bright = canvas(w, h), bg = ctx2d(bright);
  const bi = bg.createImageData(w, h);
  for (let i = 0; i < src.data.length; i += 4) {
    const l = (src.data[i] * 0.3 + src.data[i + 1] * 0.55 + src.data[i + 2] * 0.15) / 255;
    if (l < threshold || !src.data[i + 3]) continue;
    bi.data[i] = src.data[i]; bi.data[i + 1] = src.data[i + 1]; bi.data[i + 2] = src.data[i + 2]; bi.data[i + 3] = 255;
  }
  bg.putImageData(bi, 0, 0);
  const g = ctx2d(cv);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = strength;
  g.filter = `blur(${radius}px)`;
  g.drawImage(bright, 0, 0);
  g.restore();
  return cv;
}

/** Seeded random. */
export function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}

/** A ramp of n colours between stops (for building palettes). */
export function ramp(stops: string[], n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(t));
    out.push(mix(stops[k], stops[k + 1], t - k));
  }
  return out;
}

/** Four-point sparkle star (the references' signature twinkle). */
export function sparkle(g: Ctx, x: number, y: number, r: number, c: string, core = '#ffffff') {
  g.fillStyle = c;
  x = Math.round(x); y = Math.round(y);
  for (let i = 1; i <= r; i++) {
    const a = i < r * 0.5 ? 1 : 0.5;
    g.globalAlpha = a;
    g.fillRect(x + i, y, 1, 1); g.fillRect(x - i, y, 1, 1); g.fillRect(x, y + i, 1, 1); g.fillRect(x, y - i, 1, 1);
  }
  g.globalAlpha = 1;
  if (r >= 3) { g.fillRect(x - 1, y - 1, 3, 3); }
  g.fillStyle = core; g.fillRect(x, y, 1, 1);
}
