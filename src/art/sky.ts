import { Buf, H, W, bayer, mix, px, ramp, sparkle, type Ctx } from '../engine/paint';
import { makeNoise3 } from '../engine/noise';
import { rng } from '../engine/rng';
import { C, R, type Ramp } from './palette';

// ---------------------------------------------------------------------------
// Nebulae: domain-warped fbm, quantised into flat painterly bands with a
// light rim on the upper-left of every cloud (like the reference art).
// ---------------------------------------------------------------------------

export interface NebulaOpts {
  seed: number;
  w?: number;
  h?: number;
  ramp?: Ramp;
  scale?: number;
  /** Density mask in [0,1] for composition (e.g. a diagonal river). */
  mask?: (x: number, y: number) => number;
  base?: Ramp; // background gradient ramp
  coverage?: number; // higher = more cloud
}

export function bakeNebula(o: NebulaOpts): HTMLCanvasElement {
  const w = o.w ?? W + 80, h = o.h ?? H + 40;
  const { fbm } = makeNoise3(o.seed);
  const pal = o.ramp ?? R.nebula;
  const base = o.base ?? R.space;
  const sc = o.scale ?? 0.0075;
  const cov = o.coverage ?? 0.38;
  const b = new Buf(w, h);
  const val = (x: number, y: number) => {
    const wx = fbm(x * sc * 0.7, y * sc * 0.7, 3.1, 3) * 40;
    const wy = fbm(x * sc * 0.7 + 9, y * sc * 0.7, 7.7, 3) * 40;
    let v = fbm((x + wx) * sc, (y + wy) * sc, 1.3, 4);
    v = (v - (1 - cov) * 0.72) * 3.2;
    return v * (o.mask ? o.mask(x / w, y / h) : 1);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = val(x, y);
      // Background: a deep vertical gradient.
      const bg = ramp(base.slice(0, 3), (y / h) * 0.25 + fbm(x * 0.006, y * 0.006, 5, 2) * 0.55, x, y, 0.5);
      if (v <= 0.05) { b.set(x, y, bg); continue; }
      const lit = v + (v - val(x + 3, y + 3)) * 2.2; // rim light from upper-left
      b.set(x, y, ramp(pal, Math.min(1, lit), x, y, 0.45));
    }
  }
  return b.toCanvas();
}

// ---------------------------------------------------------------------------
// Starfield with parallax layers + sparkles.
// ---------------------------------------------------------------------------

interface Star { x: number; y: number; depth: number; kind: 0 | 1 | 2; phase: number; color: string }

export class Starfield {
  stars: Star[] = [];
  constructor(seed: number, count = 160, private wrapW = W, private wrapH = H) {
    const r = rng(seed);
    for (let i = 0; i < count; i++) {
      const depth = r() < 0.6 ? 0.15 : r() < 0.8 ? 0.4 : 1;
      const roll = r();
      this.stars.push({
        x: r() * wrapW, y: r() * wrapH, depth,
        kind: roll > 0.94 ? 2 : roll > 0.78 ? 1 : 0,
        phase: r() * 6.28,
        color: r() > 0.85 ? C.pinkHi : r() > 0.7 ? C.cyanHi : r() > 0.4 ? '#b8b0e8' : '#6a64a8',
      });
    }
  }
  /** cx, cy: camera offset in pixels. speed: extra drift (for travel). */
  draw(g: Ctx, t: number, cx = 0, cy = 0, drift = 0) {
    for (const s of this.stars) {
      const x = ((s.x - (cx + drift * t * 20) * s.depth) % this.wrapW + this.wrapW) % this.wrapW;
      const y = ((s.y - cy * s.depth) % this.wrapH + this.wrapH) % this.wrapH;
      const tw = Math.sin(t * (1 + s.depth * 2) + s.phase);
      if (s.kind === 2) sparkle(g, x, y, tw > 0.6 ? 3 : 2, C.white, s.color);
      else if (s.kind === 1) { if (tw > -0.4) sparkle(g, x, y, 1, C.white, mix(s.color, C.ink, 0.3)); else px(g, x, y, s.color); }
      else if (tw > -0.7) px(g, x, y, s.depth > 0.3 ? s.color : mix(s.color, C.ink, 0.45));
    }
  }
}

/** Speed streaks for warp / time travel. */
export function drawWarp(g: Ctx, t: number, intensity: number, seed = 3, color: string = C.cyanHi) {
  const r = rng(seed);
  const cx = W / 2, cy = H / 2;
  for (let i = 0; i < 140; i++) {
    const a = r() * Math.PI * 2;
    const sp = 0.4 + r() * 1.2;
    const d = ((t * 60 * sp + r() * 300) % 300);
    const len = 2 + d * 0.12 * intensity;
    const x0 = cx + Math.cos(a) * d, y0 = cy + Math.sin(a) * d * 0.6;
    const x1 = cx + Math.cos(a) * (d + len), y1 = cy + Math.sin(a) * (d + len) * 0.6;
    const c = d < 60 ? mix(color, C.ink, 0.6) : i % 5 === 0 ? C.pinkHi : color;
    const steps = Math.max(1, Math.round(len));
    for (let k = 0; k <= steps; k++) px(g, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, c);
  }
}

/** Pink falling streaks, as in the galaxy reference. */
export function drawMeteors(g: Ctx, t: number, seed = 9, n = 3) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const period = 5 + r() * 6, off = r() * period;
    const p = ((t + off) % period) / period;
    if (p > 0.25) continue;
    const k = p / 0.25;
    const sx = r() * W, sy = r() * H * 0.5;
    const x = sx + k * 60, y = sy + k * 90;
    for (let j = 0; j < 14; j++) {
      const c = j < 2 ? C.white : j < 6 ? C.pinkHi : '#a8326e';
      if (j > 8 && (j + Math.floor(t * 20)) % 2) continue;
      px(g, x - j * 0.66, y - j, c);
    }
  }
}

// ---------------------------------------------------------------------------
// Spiral galaxy (the opening shot).
// ---------------------------------------------------------------------------

export function bakeGalaxy(seed: number, rx = 70, ry = 34): HTMLCanvasElement {
  const { fbm } = makeNoise3(seed);
  const w = rx * 2 + 8, h = ry * 2 + 8;
  const b = new Buf(w, h);
  const pal = ['#2a1a52', '#4a2f7e', '#7a3f9e', '#b04aa0', '#e07ac8', '#ffc0e8', '#fff4fc'];
  const cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      const r = Math.hypot(dx, dy);
      if (r > 1) continue;
      const th = Math.atan2(dy, dx);
      const arm = Math.cos(2 * (th - 3.2 * Math.log(r + 0.05)));
      const n = fbm(x * 0.08, y * 0.08, 2, 4);
      let v = (1 - r) * 0.55 + Math.max(0, arm) * (1 - r) * 0.55 + (n - 0.5) * 0.5;
      v += Math.max(0, 0.25 - r) * 3; // bright core
      v *= Math.min(1, (1 - r) * 5); // fade out at the rim
      if (v < 0.22 + bayer(x, y) * 0.12) continue;
      b.set(x, y, ramp(pal, v - 0.15, x, y, 0.8));
    }
  }
  return b.toCanvas();
}
