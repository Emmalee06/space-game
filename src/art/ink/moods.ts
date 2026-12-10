import { HH, HW, type Ctx } from '../../engine/paint';
import { ditherPattern } from '../../engine/stage';
import { rand } from './ink';
import { INK as K } from './pal';

/**
 * What a decision looks like from far away. Each outcome of the story gets a
 * mood (the colour of its sky, the grade over the whole frame) and one big
 * thing you can read at a glance: lanterns going up, a wall going up, fire,
 * a fleet, a treaty. Things are whole pixels so they stay crisp at any scale;
 * light (skies, pools, grades) is smooth, so it never bands.
 */

/** A colour with alpha, for the soft light layers below. */
const rgba = (c: string, a: number) => { const n = parseInt(c.slice(1, 7), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`; };

/** A glow rising from the horizon: light, not paint, so a smooth falloff with no bands. */
export function horizon(g: Ctx, c: string, y0: number, y1: number, k = 1) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, rgba(c, 0)); gr.addColorStop(0.6, rgba(c, 0.16 * k)); gr.addColorStop(1, rgba(c, 0.42 * k));
  g.fillStyle = gr; g.fillRect(0, Math.round(y0), HW, Math.round(y1 - y0));
}

/** A grade gathered at the frame's edges (space has no horizon), densest in the corners. */
export function vignette(g: Ctx, c: string, k = 1) {
  g.save(); g.translate(HW / 2, HH / 2); g.scale(1, HH / HW);
  const gr = g.createRadialGradient(0, 0, HW * 0.3, 0, 0, HW * 0.74);
  gr.addColorStop(0, rgba(c, 0)); gr.addColorStop(1, rgba(c, 0.55 * k));
  g.fillStyle = gr; g.fillRect(-HW / 2, -HW / 2, HW, HW);
  g.restore();
}

/** A pool of light: strongest at the centre, gone by radius r. */
export function glow(g: Ctx, x: number, y: number, r: number, c: string, k = 1) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(c, 0.5 * k)); gr.addColorStop(0.4, rgba(c, 0.22 * k)); gr.addColorStop(1, rgba(c, 0));
  g.fillStyle = gr; g.fillRect(Math.round(x - r), Math.round(y - r), Math.round(r * 2), Math.round(r * 2));
}

/** A grade over the whole frame (lvl of 16: 5 is a curfew, 11 a night with no stars). */
export function wash(g: Ctx, c: string, lvl: number) {
  if (lvl <= 0) return;
  g.globalAlpha = Math.min(0.85, lvl / 14);
  g.fillStyle = c; g.fillRect(0, 0, HW, HH);
  g.globalAlpha = 1;
}

/** Sky lanterns going up: the city celebrating (or remembering). */
export function lanterns(g: Ctx, t: number, n: number, seed: number, cols: string[], ground: number, speed = 1) {
  const r = rand(seed);
  for (let i = 0; i < n; i++) {
    const x0 = r() * HW, v = (10 + r() * 14) * speed, off = r() * ground, c = cols[i % cols.length], s = r() > 0.7 ? 3 : 2;
    const y = ground - ((t * v + off) % (ground + 30));
    const x = Math.round(x0 + Math.sin(t * 0.5 + i) * 8);
    const fade = Math.min(1, (ground - y) / 60, Math.max(0, y) / 80);
    if (fade <= 0) continue;
    g.globalAlpha = fade;
    g.fillStyle = ditherPattern(g, 4, c);
    g.fillRect(x - s * 2, Math.round(y) - s * 2, s * 5, s * 6);
    g.fillStyle = c; g.fillRect(x, Math.round(y), s + 1, s + 2);
    g.fillStyle = K.white; g.fillRect(x + 1, Math.round(y) + s, 1, 1);
    g.globalAlpha = 1;
  }
}

/** Smoke columns and embers above fires. */
export function smoke(g: Ctx, t: number, spots: [number, number][], ember = true) {
  for (const [x, y] of spots) {
    for (let i = 0; i < 10; i++) {
      const ph = ((t * 0.18 + i / 10) % 1);
      const px = x + Math.sin(t * 0.7 + i * 1.7) * 10 + ph * 40, py = y - ph * 260, r = 10 + ph * 34;
      g.fillStyle = ditherPattern(g, Math.round(8 - ph * 6), i % 2 ? K.sl1 : K.sl0);
      g.beginPath(); g.ellipse(Math.round(px), Math.round(py), r, r * 0.7, 0, 0, Math.PI * 2); g.fill();
    }
    if (ember) for (let i = 0; i < 14; i++) {
      const ph = ((t * 0.5 + i / 14) % 1);
      const ex = Math.round(x + Math.sin(i * 2.3 + t) * 30 + ph * 20), ey = Math.round(y - ph * 160);
      if (Math.sin(t * 9 + i) > -0.3) { g.fillStyle = ph < 0.5 ? K.amber : K.ember; g.fillRect(ex, ey, 2, 2); }
    }
  }
}

/** A burst: an expanding pixel ring with a white core (explosions, flares). */
export function burst(g: Ctx, x: number, y: number, ph: number, c: string, R = 40) {
  if (ph < 0 || ph > 1) return;
  const r = 4 + ph * R;
  g.globalAlpha = 1 - ph;
  g.fillStyle = ditherPattern(g, Math.round(10 - ph * 8), c);
  g.beginPath(); g.arc(Math.round(x), Math.round(y), r * 0.7, 0, Math.PI * 2); g.fill();
  g.fillStyle = c;
  const n = Math.round(r * 3);
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 2, 2); }
  if (ph < 0.3) { g.fillStyle = K.white; g.beginPath(); g.arc(Math.round(x), Math.round(y), 6 * (1 - ph * 3), 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
}

/** A pixel ring (alarms, a treaty forming, signals). */
export function ring(g: Ctx, x: number, y: number, r: number, c: string, dash = 1) {
  g.fillStyle = c;
  const n = Math.max(12, Math.round(r * 2.4));
  for (let k = 0; k < n; k++) {
    if (dash > 1 && k % dash) continue;
    const a = (k / n) * Math.PI * 2;
    g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 2, 2);
  }
}

/** A dotted line between two points, marching (lanes, borders, beams). */
export function dots(g: Ctx, x0: number, y0: number, x1: number, y1: number, c: string, gap = 6, t = 0, size = 2) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  g.fillStyle = c;
  for (let s = (t * 20) % gap; s < len; s += gap) g.fillRect(Math.round(x0 + ((x1 - x0) * s) / len), Math.round(y0 + ((y1 - y0) * s) / len), size, size);
}
