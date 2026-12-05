import { HH, HW, canvas, ctx2d, mix, rgb, type Ctx } from '../../engine/paint';
import type { Scene } from '../../engine/stage';
import { brush, cel, fill, glow, line, oval, pixelate, poly, rand, render, smooth, sparkle, vgrad, within, type Pt } from './ink';
import { INK as K, MASTER } from './pal';

/**
 * SPACE, painted: nebulae like brushed silk (flowing ribbons of periwinkle and
 * phlox with dark dust lanes), cloud banks lit pink from below, four-point
 * sparkles, a spiral galaxy, planets with banded atmospheres, and the ark
 * itself: a cathedral ship with spires, buttresses, rows of lit windows and a
 * glowing rose window (the council chamber).
 */

// ---------------------------------------------------------------------------
// curve sampling

function catmull(pts: Pt[], n: number): Pt[] {
  const out: Pt[] = [];
  const seg = pts.length - 1;
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * seg, k = Math.min(seg - 1, Math.floor(u)), t = u - k;
    const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)];
    const t2 = t * t, t3 = t2 * t;
    const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
  }
  return out;
}

const gauss = (r: () => number) => (r() + r() + r() - 1.5) / 1.5;

export interface SkyOpts {
  seed: number;
  /** The main nebula river. */
  flow: Pt[];
  width: number;
  cols: string[];
  core: string;
  /** Optional second, fainter river. */
  flow2?: Pt[];
  cols2?: string[];
  clouds?: 'bottom' | 'none';
  /** Paint more (galaxy, glows) before the palette snap. */
  extra?: (g: Ctx) => void;
  dust?: number;
  base?: [string, string, string];
  stars?: number;
}

/** A painted sky, pixelated to the master palette. */
export function paintSky(w: number, h: number, o: SkyOpts): HTMLCanvasElement {
  const cv = canvas(w, h);
  const g = ctx2d(cv);
  const r = rand(o.seed);
  const [b0, b1, b2] = o.base ?? [K.abyss, K.night, K.deep];
  vgrad(g, 0, 0, w, h, [[0, b0], [0.55, b1], [1, b2]]);
  // a few huge, faint washes for depth
  for (let i = 0; i < 6; i++) glow(g, r() * w, r() * h, 200 + r() * 260, i % 2 ? K.ph2 : K.vb0, 0.35);
  const river = (flow: Pt[], cols: string[], width: number, amount: number) => {
    const path = catmull(flow, 200);
    // body: hundreds of soft blobs scattered about the flow
    for (let i = 0; i < 520 * amount; i++) {
      const k = Math.floor(r() * path.length), [x, y] = path[k];
      const [nx, ny] = (() => { const a = path[Math.max(0, k - 1)], b = path[Math.min(path.length - 1, k + 1)]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; })();
      const off = gauss(r) * width;
      const c = cols[Math.min(cols.length - 1, Math.floor((1 - Math.abs(off) / width) * cols.length * (0.6 + r() * 0.5)))];
      glow(g, x + nx * off, y + ny * off, 14 + r() * 46, c, 0.09 + r() * 0.1);
    }
    // silk: long strokes following the flow, offset sideways → swirling bands
    for (let i = 0; i < 90 * amount; i++) {
      const k = Math.floor(r() * (path.length - 30)), len = 10 + Math.floor(r() * 30), off = gauss(r) * width * 0.9;
      const pts: Pt[] = [];
      for (let j = k; j < Math.min(path.length - 1, k + len); j += 2) {
        const a = path[Math.max(0, j - 1)], b = path[Math.min(path.length - 1, j + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        const wob = Math.sin(j * 0.15 + i) * 6;
        pts.push([path[j][0] - (dy / l) * (off + wob), path[j][1] + (dx / l) * (off + wob)]);
      }
      if (pts.length < 2) continue;
      g.globalAlpha = 0.18 + r() * 0.3;
      brush(g, pts, 1 + r() * 4, 0.5, cols[Math.floor(r() * cols.length)]);
      g.globalAlpha = 1;
    }
    // dark dust lanes on one bank
    for (let i = 0; i < 60 * (o.dust ?? 1) * amount; i++) {
      const k = Math.floor(r() * path.length), [x, y] = path[k];
      glow(g, x + (r() - 0.3) * width * 1.4, y + (r() - 0.2) * width, 20 + r() * 40, K.abyss, 0.35);
    }
  };
  if (o.flow2) river(o.flow2, o.cols2 ?? o.cols, o.width * 0.7, 0.5);
  river(o.flow, o.cols, o.width, 1);
  // bright core
  const mid = catmull(o.flow, 10);
  for (const k of [6, 7, 8]) { const [x, y] = mid[Math.min(mid.length - 1, k)]; glow(g, x, y, 90, o.core, 0.35); glow(g, x, y, 34, K.white, 0.4); }
  o.extra?.(g);
  if (o.clouds === 'bottom') clouds(g, w, h, r);
  pixelate(cv, { pal: MASTER, dither: 0.4 });
  // crisp stars after quantization
  const n = o.stars ?? 1300;
  for (let i = 0; i < n; i++) {
    const x = Math.floor(r() * w), y = Math.floor(r() * h * (o.clouds === 'bottom' ? 0.8 : 1));
    const c = [K.white, K.peri3, K.phlox, K.pk5, K.mist, K.tq6][Math.floor(r() * 6)];
    g.fillStyle = r() > 0.75 ? c : mix(c, b1, 0.5);
    g.fillRect(x, y, 1, 1);
  }
  for (let i = 0; i < 34; i++) sparkle(g, r() * w, r() * h * 0.85, 2 + Math.floor(r() * 4), r() > 0.5 ? K.peri3 : K.phlox);
  return cv;
}

/** Cumulus banks along the bottom, dark bodies with tops lit pink/lavender (as in the painted references). */
function clouds(g: Ctx, w: number, h: number, r: () => number) {
  const rows: [number, string, string, string, number, number][] = [
    [h * 0.74, K.vb0, K.vb1, K.vb3, 0.8, 0.8],
    [h * 0.84, K.night, K.vb0, K.vb2, 1, 1],
    [h * 0.95, K.abyss, K.night, K.vb1, 1, 1.25],
  ];
  for (const [y0, body, mid, top, a, sc] of rows) {
    g.globalAlpha = a;
    for (let x = -60; x < w + 60; x += (40 + r() * 50) * sc) {
      const cy = y0 + gauss(r) * 14;
      const lobes: [number, number, number][] = [];
      const n = 5 + Math.floor(r() * 5);
      for (let i = 0; i < n; i++) { const lx = x + gauss(r) * 40 * sc, rr = (10 + r() * 22) * sc; lobes.push([lx, cy - rr * 0.4 - Math.max(0, 30 * sc - Math.abs(lx - x)) * 0.5 * r(), rr]); }
      // shadow mass, body, then lit caps
      for (const [lx, ly, rr] of lobes) fill(g, oval(lx + rr * 0.15, ly + rr * 0.3, rr * 1.05, rr * 0.95), body);
      for (const [lx, ly, rr] of lobes) fill(g, oval(lx, ly, rr, rr * 0.9), mid);
      for (const [lx, ly, rr] of lobes) within(g, oval(lx, ly, rr, rr * 0.9), () => fill(g, oval(lx - rr * 0.3, ly - rr * 0.62, rr * 0.6, rr * 0.4), top));
      fill(g, poly([[x - 70 * sc, cy + 10], [x + 70 * sc, cy + 10], [x + 70 * sc, h], [x - 70 * sc, h]]), body);
    }
    g.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------------
// galaxy and planets

export function spiralGalaxy(g: Ctx, cx: number, cy: number, R: number, seed: number) {
  const r = rand(seed);
  glow(g, cx, cy, R * 1.5, K.vb2, 0.22);
  g.save(); g.translate(cx, cy); g.rotate(-0.42); g.scale(1, 0.46);
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 900; i++) {
      const t = r() * 3.4, a = t * 2.1 + arm * Math.PI, rad = (t / 3.4) * R;
      const x = Math.cos(a) * rad + gauss(r) * R * 0.08, y = Math.sin(a) * rad + gauss(r) * R * 0.08;
      const c = t < 0.8 ? K.pk6 : t < 1.8 ? (r() > 0.5 ? K.pk5 : K.phlox) : r() > 0.5 ? K.verbena : K.pk3;
      g.globalAlpha = 0.25 + r() * 0.6;
      g.fillStyle = c; g.fillRect(x, y, 1.5 + r() * 2, 1.5 + r() * 2);
    }
    // dark lane between arms
    for (let i = 0; i < 26; i++) { const t = 0.6 + i * 0.1, a = t * 2.1 + arm * Math.PI + 0.7; g.globalAlpha = 0.25; fill(g, oval(Math.cos(a) * (t / 3.4) * R, Math.sin(a) * (t / 3.4) * R, 8, 5), K.abyss); }
  }
  g.globalAlpha = 1;
  g.restore();
  glow(g, cx, cy, R * 0.45, K.pk5, 0.55);
  glow(g, cx, cy, R * 0.2, K.white, 0.9);
  // the jet
  g.globalAlpha = 0.5; brush(g, [[cx, cy], [cx - R * 0.15, cy - R * 0.6], [cx - R * 0.26, cy - R * 0.95]], 5, 0.5, K.pk5); g.globalAlpha = 1;
}

export type PlanetKind = 'giant' | 'ice' | 'terra' | 'foundry' | 'moon' | 'amber' | 'mire' | 'city';

/** A planet sprite (pixelated), lit from `light` (radians). */
export function planetSprite(kind: PlanetKind, R: number, seed: number, opts: { light?: number; scar?: boolean; ring?: boolean; dark?: boolean; drained?: boolean; thriving?: boolean } = {}): HTMLCanvasElement {
  const pad = Math.ceil(R * (opts.ring ? 1.9 : 1.25));
  const size = pad * 2;
  return render(size, size, 1, (g) => {
    const c = pad, r = rand(seed), light = opts.light ?? -2.4;
    const disc = oval(c, c, R, R);
    const ring = (front: boolean) => {
      if (!opts.ring) return;
      g.save(); g.translate(c, c); g.rotate(-0.32);
      for (const [rr, w, col] of [[R * 1.35, R * 0.1, K.cream], [R * 1.55, R * 0.16, K.amber], [R * 1.78, R * 0.06, K.ember]] as const) {
        g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.ellipse(0, 0, rr, rr * 0.22, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); g.stroke();
      }
      g.restore();
    };
    ring(false);
    // atmosphere halo (banded)
    g.globalAlpha = 1;
    within(g, disc, () => {
      if (kind === 'giant') {
        fill(g, disc, K.periwinkle);
        const bands = [K.peri3, K.verbena, K.phlox, K.vb3, K.peri2, K.mist, K.vb4, K.periwinkle, K.phlox, K.pk3, K.peri3];
        for (let i = 0; i < 26; i++) {
          const y = c - R + (i / 26) * R * 2 + gauss(r) * 4, pts: Pt[] = [];
          for (let x = c - R - 10; x <= c + R + 10; x += 12) pts.push([x, y + Math.sin(x * 0.03 + i) * (3 + r() * 5)]);
          g.globalAlpha = 0.65; brush(g, pts, 4 + r() * R * 0.1, 3 + r() * R * 0.08, bands[i % bands.length]);
        }
        g.globalAlpha = 1;
        // storm eye
        const sx = c + R * 0.28, sy = c + R * 0.32;
        fill(g, oval(sx, sy, R * 0.16, R * 0.08), K.pk3); fill(g, oval(sx, sy, R * 0.1, R * 0.045), K.pk5);
      } else if (kind === 'amber') {
        fill(g, disc, K.amber);
        for (let i = 0; i < 12; i++) { const y = c - R + (i / 12) * R * 2; g.globalAlpha = 0.6; brush(g, [[c - R, y], [c, y + 3], [c + R, y]], 3 + r() * 6, 3, i % 2 ? K.ember : K.cream); }
        g.globalAlpha = 1;
      } else if (kind === 'ice') {
        fill(g, disc, K.mist);
        for (let i = 0; i < 16; i++) glow(g, c + gauss(r) * R, c + gauss(r) * R, R * 0.4, i % 2 ? K.peri3 : K.phlox2, 0.5);
        // lineae: long reddish-pink cracks
        for (let i = 0; i < 16; i++) {
          const x0 = c + gauss(r) * R, y0 = c + gauss(r) * R, a = r() * 6.28, L = R * (0.4 + r() * 0.9);
          const pts: Pt[] = [];
          for (let k = 0; k <= 6; k++) pts.push([x0 + Math.cos(a + Math.sin(k) * 0.3) * L * (k / 6) + gauss(r) * 3, y0 + Math.sin(a + Math.sin(k) * 0.3) * L * (k / 6) + gauss(r) * 3]);
          line(g, pts, 0.8 + r() * 1.4, r() > 0.4 ? K.pk3 : K.verbena);
        }
      } else if (kind === 'terra') {
        fill(g, disc, K.atlantis);
        for (let i = 0; i < 9; i++) {
          const x = c + gauss(r) * R, y = c + gauss(r) * R * 0.8, s = R * (0.15 + r() * 0.3);
          const land = smooth(Array.from({ length: 22 }, (_, j) => { const a = (j / 22) * 6.28; const q = s * (0.45 + r() * 0.75); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.7] as Pt; }), true, 0.5);
          cel(g, land, { base: K.gr4, shade: K.gr3, light: K.gr5 }, [3, 3]);
        }
        for (let i = 0; i < 26; i++) {
          const x0 = c + gauss(r) * R, y0 = c + gauss(r) * R, len = R * (0.2 + r() * 0.5), pts: Pt[] = [];
          for (let k = 0; k <= 8; k++) { const u = k / 8; pts.push([x0 + u * len, y0 + Math.sin(u * 4 + i) * len * 0.12 + u * u * len * 0.2 * (i % 2 ? 1 : -1)]); }
          g.globalAlpha = 0.55; brush(g, pts, 2 + r() * 5, 0.6, i % 3 ? K.white : K.peri3);
        }
        g.globalAlpha = 1;
      } else if (kind === 'foundry') {
        fill(g, disc, K.sl2);
        for (let i = 0; i < 16; i++) glow(g, c + gauss(r) * R, c + gauss(r) * R, R * 0.4, i % 2 ? K.sl3 : K.sl1, 0.5);
        for (let i = 0; i < 22; i++) {
          const x = c + gauss(r) * R, y = c + gauss(r) * R, s = 3 + r() * R * 0.1;
          fill(g, oval(x, y, s * 1.15, s), K.sl4);
          fill(g, oval(x + s * 0.12, y + s * 0.12, s, s * 0.85), K.sl0);
          fill(g, oval(x + s * 0.3, y + s * 0.3, s * 0.6, s * 0.5), K.sl1);
        }
        // industry: glowing fissures and lit city grids
        for (let i = 0; i < 9; i++) {
          const x0 = c + gauss(r) * R * 0.7, y0 = c + gauss(r) * R * 0.7, pts: Pt[] = [[x0, y0]];
          for (let k = 0; k < 5; k++) pts.push([pts[k][0] + gauss(r) * 18, pts[k][1] + gauss(r) * 18]);
          if (!opts.dark) { g.globalAlpha = 0.35; line(g, pts, 5, K.ember); g.globalAlpha = 1; }
          line(g, pts, 1.4, opts.dark ? K.sl1 : K.amber);
        }
        if (!opts.dark) for (let i = 0; i < 7; i++) {
          const x0 = c + gauss(r) * R * 0.7, y0 = c + gauss(r) * R * 0.7;
          for (let k = 0; k < 22; k++) { g.fillStyle = r() > 0.4 ? K.amber : K.cream; g.fillRect(Math.round(x0 + gauss(r) * 14) , Math.round(y0 + gauss(r) * 8), 1.4, 1.4); }
        }
        if (opts.scar) { cel(g, oval(c - R * 0.2, c + R * 0.1, R * 0.34, R * 0.26), { base: K.rust2, shade: K.void, light: K.ember }, [4, 4], [-2, -2]); glow(g, c - R * 0.2, c + R * 0.1, R * 0.3, K.ember, 0.6); }
      } else if (kind === 'mire') {
        // the swamp world: teal-green marsh, brine seas, glow-lights scattered through the forest
        fill(g, disc, opts.drained ? K.sl3 : K.tq1);
        for (let i = 0; i < 20; i++) glow(g, c + gauss(r) * R, c + gauss(r) * R, R * 0.45, opts.drained ? (i % 2 ? K.sl4 : K.cream) : i % 2 ? K.gr3 : K.tq2, 0.55);
        for (let i = 0; i < 8; i++) {
          const x = c + gauss(r) * R, y = c + gauss(r) * R * 0.8, s2 = R * (0.12 + r() * 0.22);
          const sea = smooth(Array.from({ length: 18 }, (_, j) => { const a = (j / 18) * 6.28; const q = s2 * (0.5 + r() * 0.7); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.7] as Pt; }), true, 0.5);
          fill(g, sea, opts.drained ? K.sl1 : K.at2);
        }
        for (let i = 0; i < 14; i++) { const y = c - R + r() * R * 2, pts: Pt[] = []; for (let x = c - R; x <= c + R; x += 10) pts.push([x, y + Math.sin(x * 0.05 + i) * 4]); g.globalAlpha = 0.35; brush(g, pts, 2 + r() * 3, 1, opts.drained ? K.cream : K.peri3); }
        g.globalAlpha = 1;
        if (!opts.drained) for (let i = 0; i < (opts.thriving ? 90 : 50); i++) { g.fillStyle = r() > 0.5 ? K.tq7 : K.gr6; g.fillRect(c + gauss(r) * R * 0.8, c + gauss(r) * R * 0.8, 1.4, 1.4); }
      } else if (kind === 'city') {
        // a world-city: dark plating, district grids, rivers of pink and amber light
        fill(g, disc, K.sl1);
        for (let i = 0; i < 14; i++) glow(g, c + gauss(r) * R, c + gauss(r) * R, R * 0.45, i % 2 ? K.vb1 : K.sl2, 0.55);
        for (let i = -6; i <= 6; i++) { line(g, [[c - R, c + i * R * 0.16], [c + R, c + i * R * 0.16 + R * 0.1]], 0.7, K.sl0); line(g, [[c + i * R * 0.16, c - R], [c + i * R * 0.16 - R * 0.1, c + R]], 0.7, K.sl0); }
        if (!opts.dark) {
          for (let i = 0; i < 6; i++) { const pts: Pt[] = []; let x = c + gauss(r) * R * 0.6, y = c + gauss(r) * R * 0.6; for (let k = 0; k < 6; k++) { pts.push([x, y]); x += gauss(r) * 14; y += gauss(r) * 14; } g.globalAlpha = 0.4; line(g, pts, 4, K.pink); g.globalAlpha = 1; line(g, pts, 1.2, K.pk5); }
          for (let i = 0; i < 260; i++) { g.fillStyle = r() > 0.6 ? K.pk5 : r() > 0.5 ? K.amber : K.cream; g.fillRect(c + gauss(r) * R * 0.85, c + gauss(r) * R * 0.85, 1.2, 1.2); }
        }
      } else {
        fill(g, disc, K.peri0);
        for (let i = 0; i < 26; i++) { const x = c + gauss(r) * R, y = c + gauss(r) * R, s = 2 + r() * R * 0.18; cel(g, oval(x, y, s, s), { base: K.sl4, shade: K.sl3, light: K.peri3 }, [2, 2], [-1, -1]); }
      }
      // terminator: night side falls into phthalo, with a thin coloured line
      const lx = c + Math.cos(light) * R * 0.6, ly = c + Math.sin(light) * R * 0.6;
      const sh = g.createRadialGradient(lx, ly, R * 0.2, lx, ly, R * 2.1);
      sh.addColorStop(0, 'rgba(4,6,28,0)'); sh.addColorStop(0.42, 'rgba(4,6,28,0.05)'); sh.addColorStop(0.62, 'rgba(4,6,28,0.75)'); sh.addColorStop(1, 'rgba(2,3,16,0.98)');
      g.fillStyle = sh; g.fillRect(0, 0, size, size);
      if (kind === 'terra' && !opts.dark) {
        // city lights on the night side
        for (let i = 0; i < 140; i++) { const a = light + Math.PI + gauss(r) * 1.1, d = r() * R * 0.95; const x = c + Math.cos(a) * d, y = c + Math.sin(a) * d; g.fillStyle = r() > 0.4 ? K.amber : K.cream; g.fillRect(x, y, 1, 1); }
      }
      // lit limb
      g.strokeStyle = kind === 'terra' || kind === 'mire' ? K.tq6 : kind === 'city' ? K.pk5 : kind === 'giant' ? K.white : K.mist; g.lineWidth = Math.max(1.5, R * 0.018);
      g.beginPath(); g.arc(c, c, R - R * 0.02, light - 1.2, light + 1.2); g.stroke();
    });
    ring(true);
  }, { pal: MASTER, dither: 0.3, cut: 0.15 });
}

// ---------------------------------------------------------------------------
// ships

/** The ark — a cathedral that learned to fly. Drawn bow-left, in units (≈ 640 x 300). */
function drawArk(g: Ctx, aged: number) {
  const dark = aged > 0.5;
  // gravity ring (back half)
  g.strokeStyle = K.sl1; g.lineWidth = 16; g.beginPath(); g.ellipse(300, 150, 70, 150, 0, Math.PI * 0.5, Math.PI * 1.5); g.stroke();
  // lower keel and fins
  const keel = smooth([[160, 196], [300, 252], [470, 214], [430, 204], [300, 222], [190, 190]], true, 0.4);
  cel(g, keel, { base: K.sl2, shade: K.sl0, light: K.sl4 }, [-6, -8]);
  for (const [x, h] of [[230, 40], [330, 62], [420, 34]]) cel(g, poly([[x - 20, 210], [x + 6, 210 + h], [x + 22, 210]]), { base: K.sl1, shade: K.sl0, light: K.sl3 }, [-4, -4]);
  // hull
  const hull = smooth([[0, 150], [40, 128], [140, 108], [300, 100], [470, 108], [600, 124], [640, 150], [600, 182], [470, 200], [300, 206], [140, 196], [40, 172]], true, 0.35);
  cel(g, hull, { base: K.sl3, shade: K.sl1, deep: K.sl0, light: K.peri0 }, [-10, -22], [4, 6]);
  within(g, hull, () => {
    // plating seams and greebles
    const r = rand(11);
    for (let i = 0; i < 18; i++) line(g, [[20 + i * 34, 104], [24 + i * 34, 206]], 0.8, K.sl1);
    for (const y of [130, 158, 184]) line(g, [[0, y], [640, y + 2]], 0.8, K.sl2);
    for (let i = 0; i < 90; i++) { g.fillStyle = r() > 0.5 ? K.sl4 : K.sl1; g.fillRect(30 + r() * 580, 112 + r() * 86, 3 + r() * 14, 1.5 + r() * 3); }
    // window rows
    for (const [y, step] of [[138, 7], [166, 9], [190, 11]]) for (let x = 40; x < 600; x += step) {
      if (r() < (dark ? 0.85 : 0.3)) continue;
      g.fillStyle = r() > 0.7 ? K.tq6 : r() > 0.4 ? K.amber : K.cream; g.fillRect(x, y, 2.4, 1.6);
    }
    const hg = g.createLinearGradient(0, 100, 0, 206);
    hg.addColorStop(0, 'rgba(121,151,230,0.35)'); hg.addColorStop(0.35, 'rgba(0,0,0,0)'); hg.addColorStop(1, 'rgba(2,3,16,0.6)');
    g.fillStyle = hg; g.fillRect(-80, 90, 760, 130);
    // the hull's sheen from the nebula above
    g.globalAlpha = 0.35; brush(g, [[60, 120], [300, 106], [560, 118]], 3, 2, K.periwinkle); g.globalAlpha = 1;
  });
  // the cathedral: buttresses, nave, spires
  for (const [x0, x1, h] of [[180, 230, 60], [370, 320, 60], [150, 200, 30], [420, 380, 34]] as const) {
    g.strokeStyle = K.sl2; g.lineWidth = 6; g.beginPath(); g.moveTo(x0, 112); g.quadraticCurveTo((x0 + x1) / 2, 112 - h * 1.3, x1, 112 - h); g.stroke();
    g.strokeStyle = K.peri0; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x0, 110); g.quadraticCurveTo((x0 + x1) / 2, 110 - h * 1.3, x1, 110 - h); g.stroke();
  }
  const nave = poly([[220, 112], [220, 40], [240, 20], [260, 30], [280, -6], [300, -60], [320, -6], [340, 30], [360, 20], [380, 40], [380, 112]]);
  cel(g, nave, { base: K.sl3, shade: K.sl1, deep: K.sl0, light: K.peri0 }, [-10, -12], [3, 3]);
  for (const [x, top, w] of [[240, -30, 9], [360, -30, 9], [300, -130, 12], [270, -60, 6], [330, -60, 6], [222, 0, 5], [378, 0, 5]]) {
    const sp = poly([[x - w, 40], [x, top], [x + w, 40]]);
    cel(g, sp, { base: K.sl3, shade: K.sl1, light: K.peri2 }, [-4, 0], [1.4, 0]);
    g.fillStyle = dark ? K.sl1 : K.pk5; g.fillRect(x - 0.8, top + 2, 1.6, 2);
  }
  // lancet windows down the nave
  within(g, nave, () => {
    for (let x = 232; x < 372; x += 14) {
      if (Math.abs(x - 300) < 22) continue;
      const lw = poly([[x - 3, 96], [x - 3, 66], [x, 60], [x + 3, 66], [x + 3, 96]]);
      fill(g, lw, dark ? K.sl0 : K.tq3); if (!dark) { g.fillStyle = K.tq6; g.fillRect(x - 1, 66, 1.4, 26); }
    }
  });
  // the rose window: the council chamber, glowing
  fill(g, oval(300, 54, 22, 22), K.sl1);
  if (!dark) {
    glow(g, 300, 54, 46, K.phlox, 0.5);
    fill(g, oval(300, 54, 18, 18), K.verbena);
    fill(g, oval(300, 54, 12, 12), K.phlox2);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.28; line(g, [[300, 54], [300 + Math.cos(a) * 18, 54 + Math.sin(a) * 18]], 1.4, K.vb2); }
    fill(g, oval(300, 54, 4, 4), K.white);
  } else fill(g, oval(300, 54, 18, 18), K.sl0);
  // bow ram and antenna masts
  cel(g, poly([[0, 150], [-40, 146], [-70, 150], [-40, 154]]), { base: K.sl3, shade: K.sl1, light: K.peri2 }, [0, -2]);
  line(g, [[60, 128], [40, 60]], 1.6, K.sl3); line(g, [[90, 118], [80, 40]], 1.2, K.sl3);
  // engines
  for (const y of [132, 150, 168]) { cel(g, oval(632, y, 8, 9), { base: K.sl2, shade: K.sl0, light: K.sl4 }, [-2, -2]); fill(g, oval(636, y, 5, 6), dark ? K.sl0 : K.tq7); }
  // gravity ring (front half)
  g.strokeStyle = K.sl3; g.lineWidth = 14; g.beginPath(); g.ellipse(300, 150, 70, 150, 0, -Math.PI * 0.5, Math.PI * 0.5); g.stroke();
  g.strokeStyle = K.peri0; g.lineWidth = 2; g.beginPath(); g.ellipse(300, 150, 76, 156, 0, -Math.PI * 0.45, -Math.PI * 0.1); g.stroke();
  if (!dark) for (let k = -6; k <= 6; k++) { const a = (k / 7) * (Math.PI / 2); g.fillStyle = k % 2 ? K.amber : K.tq6; g.fillRect(300 + Math.cos(a) * 70 - 1, 150 + Math.sin(a) * 150 - 1, 2.4, 2.4); }
  // the long years: moss and vines on the hull
  if (aged > 0) {
    const r = rand(99);
    for (let i = 0; i < 120 * aged; i++) {
      const x = 20 + r() * 600, y = 104 + r() * 20;
      brush(g, [[x, y], [x + gauss(r) * 6, y + 10 + r() * 30], [x + gauss(r) * 10, y + 20 + r() * 60]], 2.4, 0.4, r() > 0.8 ? K.tq4 : r() > 0.5 ? K.gr3 : K.gr2);
    }
    for (let i = 0; i < 40 * aged; i++) { g.fillStyle = r() > 0.5 ? K.tq6 : K.pk5; g.fillRect(20 + r() * 600, 104 + r() * 100, 1.6, 1.6); }
  }
}

const arkCache = new Map<string, HTMLCanvasElement>();
export function arkSprite(scale: number, aged = 0): HTMLCanvasElement {
  const key = `${scale}|${aged}`;
  let c = arkCache.get(key);
  if (!c) {
    c = render(760, 440, scale, (g) => { g.translate(90, 150); drawArk(g, aged); }, { pal: MASTER, outline: K.void, outlineMix: 1, rim: { c: K.phlox, dx: 0, dy: -1, k: 0.5 } });
    arkCache.set(key, c);
  }
  return c;
}
/** Where things sit on the ark sprite (in sprite pixels at scale 1, before scaling). */
export const ARK = { engines: [[722, 282], [722, 300], [722, 318]] as Pt[], rose: [390, 204] as Pt, beacons: [[130, 210], [170, 190], [390, 20]] as Pt[] };

/** A Sela seed-ship: an organic teardrop with glowing veins and sail fins. */
export function selaShip(scale: number): HTMLCanvasElement {
  return render(90, 50, scale, (g) => {
    for (const f of [1, -1]) cel(g, smooth([[40, 25], [20, 25 - 22 * f], [6, 25 - 20 * f], [30, 25 - 4 * f]], true, 0.5), { base: 'rgba(202,169,243,0.8)', shade: 'rgba(121,151,230,0.8)' }, [2, 2 * f]);
    const hull = smooth([[86, 25], [60, 14], [30, 16], [14, 25], [30, 34], [60, 36]], true, 0.5);
    cel(g, hull, { base: K.vb3, shade: K.vb1, light: K.phlox }, [-3, -4], [1, 1]);
    line(g, [[24, 25], [50, 22], [80, 25]], 1.4, K.pk5);
    line(g, [[30, 30], [56, 30], [76, 27]], 1, K.pk3);
    fill(g, oval(76, 25, 4, 3), K.pk6);
  }, { pal: MASTER, outline: K.vb0, outlineMix: 1 });
}

/** A small faction craft silhouette with running lights. */
export function craft(scale: number, col: string): HTMLCanvasElement {
  return render(40, 18, scale, (g) => {
    cel(g, poly([[2, 9], [12, 3], [32, 5], [38, 9], [32, 13], [12, 15]]), { base: K.sl3, shade: K.sl1, light: K.peri2 }, [-2, -3]);
    fill(g, poly([[14, 4], [22, 0], [26, 5]]), K.sl2);
    g.fillStyle = col; g.fillRect(30, 8, 3, 2); g.fillRect(6, 8, 2, 2);
  }, { pal: MASTER, outline: K.void, outlineMix: 1 });
}

// ---------------------------------------------------------------------------
// animated overlays

export interface Twinkle { x: number; y: number; ph: number; rate: number; r: number; c: string }
export function twinkles(seed: number, n: number, w = HW, h = HH): Twinkle[] {
  const r = rand(seed);
  return Array.from({ length: n }, () => ({ x: r() * w, y: r() * h, ph: r() * 6.28, rate: 0.6 + r() * 1.8, r: 2 + Math.floor(r() * 4), c: [K.white, K.phlox, K.peri3, K.pk5, K.tq6][Math.floor(r() * 5)] }));
}
export function drawTwinkles(g: Ctx, tw: Twinkle[], t: number, dx = 0, dy = 0) {
  for (const s of tw) {
    const k = Math.max(0, Math.sin(t * s.rate + s.ph));
    if (k < 0.2) { g.fillStyle = s.c; g.fillRect(Math.round(s.x + dx), Math.round(s.y + dy), 1, 1); continue; }
    sparkle(g, s.x + dx, s.y + dy, Math.round(1 + s.r * k * k), s.c);
  }
}

/** Banded glow (pixel-art halo): concentric discs at low alpha. */
export function halo(g: Ctx, x: number, y: number, r: number, c: string, a = 0.16, bands = 4) {
  g.fillStyle = c;
  for (let i = bands; i >= 1; i--) { g.globalAlpha = a; g.beginPath(); g.arc(Math.round(x), Math.round(y), (r * i) / bands, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
}

/** Shooting stars: thin pink streaks falling diagonally (seeded by time). */
export function meteors(g: Ctx, t: number, seed: number, w = HW, h = HH) {
  for (let k = 0; k < 3; k++) {
    const period = 5 + k * 3.3, ph = ((t + k * 2.1) % period) / period;
    if (ph > 0.22) continue;
    const r = rand(seed + k * 31 + Math.floor((t + k * 2.1) / period) * 7);
    const x0 = r() * w, y0 = r() * h * 0.5, len = 60 + r() * 80, p = ph / 0.22;
    const x = x0 + p * 140, y = y0 + p * 220;
    for (let i = 0; i < len; i += 1) { g.globalAlpha = (1 - i / len) * 0.8; g.fillStyle = i < 4 ? K.white : K.pk5; g.fillRect(Math.round(x - i * 0.55), Math.round(y - i * 0.85), 1, 1); }
  }
  g.globalAlpha = 1;
}

/** Foreground asteroid shards (dark, rim-lit), pixelated. */
export function shards(seed: number, w: number, h: number, n: number, area: [number, number, number, number]): HTMLCanvasElement {
  return render(w, h, 1, (g) => {
    const r = rand(seed);
    for (let i = 0; i < n; i++) {
      const x = area[0] + r() * area[2], y = area[1] + r() * area[3], s = 10 + r() * 36;
      const pts: Pt[] = Array.from({ length: 6 }, (_, j) => { const a = (j / 6) * 6.28 + r() * 0.5; const q = s * (0.6 + r() * 0.5); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 1.2] as Pt; });
      cel(g, poly(pts), { base: K.sl1, shade: K.void, light: K.peri0 }, [6, 8], [-2.5, -2.5]);
      // a lit top facet and a crack
      fill(g, poly([pts[3], pts[4], [x, y - s * 0.1]]), K.sl3);
      fill(g, poly([pts[4], pts[5], [x, y - s * 0.1]]), K.sl4);
      line(g, [[x, y - s * 0.1], pts[1]], 0.8, K.void);
    }
  }, { pal: MASTER });
}

// ---------------------------------------------------------------------------
// scenes

type Cam = { x: number; y: number; z: number };

/** The galaxy (title + intro): a painted sky with a spiral galaxy, ringed planet, cloud banks and shards. */
export function galaxyHD() {
  let sky: HTMLCanvasElement | null = null, rocks: HTMLCanvasElement | null = null, ringed: HTMLCanvasElement | null = null;
  const tw = twinkles(3, 46, HW + 80, HH);
  const cam: Cam = { x: 0, y: 0, z: 1 };
  return {
    hd: true, cam, p: {},
    draw(g: Ctx, t: number) {
      if (!sky) {
        sky = paintSky(HW + 80, HH, { seed: 7, flow: [[560, -40], [700, 80], [820, 120], [980, 60], [1040, 200]], width: 120, cols: [K.vb2, K.vb3, K.periwinkle, K.peri3, K.phlox, K.mist], core: K.phlox2, flow2: [[-40, 520], [120, 420], [300, 380], [420, 300]], cols2: [K.vb1, K.vb2, K.vb3, K.periwinkle], clouds: 'bottom', extra: (gg) => spiralGalaxy(gg, 520, 240, 130, 21) });
        rocks = shards(5, HW, HH, 16, [760, 380, 240, 180]);
        ringed = planetSprite('amber', 26, 4, { ring: true, light: -0.8 });
      }
      const drift = Math.sin(t * 0.03) * 30 + (cam.z - 1) * 120;
      g.drawImage(sky, Math.round(-40 - drift * 0.5), 0);
      drawTwinkles(g, tw, t, -40 - drift * 0.5, 0);
      g.drawImage(ringed!, Math.round(70 - drift * 0.6), 40);
      meteors(g, t, 11);
      g.drawImage(rocks!, Math.round(-drift * 1.4 + Math.sin(t * 0.2) * 4), Math.round(Math.cos(t * 0.17) * 3));
    },
  };
}

/** The ark seen from outside: the opening establishing shot. */
export function exteriorHD() {
  let sky: HTMLCanvasElement | null = null, giant: HTMLCanvasElement | null = null, ark: HTMLCanvasElement | null = null, rocks: HTMLCanvasElement | null = null;
  const tw = twinkles(9, 40);
  const cam: Cam = { x: 0, y: 0, z: 1 };
  const p = { aged: 0, shuttles: true };
  return {
    hd: true, cam, p,
    draw(g: Ctx, t: number) {
      if (!sky) {
        sky = paintSky(HW + 120, HH, { seed: 12, flow: [[-60, 40], [200, 120], [460, 60], [760, 140], [1080, 40]], width: 110, cols: [K.vb1, K.vb2, K.periwinkle, K.phlox, K.mist], core: K.mist, flow2: [[200, 560], [500, 420], [900, 480]], cols2: [K.ph3, K.atlantis, K.at3], dust: 1.4 });
        giant = planetSprite('giant', 240, 31, { light: -2.2 });
        ark = arkSprite(1.05, p.aged);
        rocks = shards(8, HW, HH, 10, [0, 420, 260, 140]);
      }
      const px = Math.sin(t * 0.05) * 16 + cam.x;
      g.drawImage(sky, Math.round(-60 - px * 0.3), 0);
      drawTwinkles(g, tw, t, -px * 0.3, 0);
      g.drawImage(giant!, Math.round(560 - px * 0.5), 250);
      // the ark, gently heaving
      const ax = Math.round(60 - px), ay = Math.round(40 + Math.sin(t * 0.4) * 3);
      // engine plume (banded, flickering) behind the hull
      for (const [ex, ey] of ARK.engines) {
        const fx = ax + ex * 1.05, fy = ay + ey * 1.05;
        for (let i = 0; i < 6; i++) halo(g, fx + 10 + i * 12, fy, 14 - i * 1.6 + Math.sin(t * 20 + i) * 1.2, i < 2 ? K.tq7 : i < 4 ? K.turq : K.pk3, 0.12, 3);
      }
      g.drawImage(ark!, ax, ay);
      // blinking beacons
      for (const [bx, by] of ARK.beacons) if (Math.sin(t * 2.4 + bx) > 0.6) { sparkle(g, ax + bx * 1.05, ay + by * 1.05, 3, K.pk5); }
      // rose window pulse
      halo(g, ax + ARK.rose[0] * 1.05, ay + ARK.rose[1] * 1.05, 34 + Math.sin(t * 1.2) * 3, K.phlox, 0.07, 3);
      // shuttles crossing
      if (p.shuttles) for (let k = 0; k < 3; k++) {
        const u = ((t * 0.05 + k * 0.33) % 1);
        const x = -40 + u * (HW + 80), y = 420 - k * 30 - u * 120;
        g.fillStyle = K.sl3; g.fillRect(Math.round(x), Math.round(y), 6, 2);
        g.fillStyle = k === 1 ? K.pk5 : K.tq6; g.fillRect(Math.round(x) - 2, Math.round(y), 2, 1);
      }
      meteors(g, t, 41);
      g.drawImage(rocks!, Math.round(-px * 1.6), 0);
    },
  };
}

/** Lerp helper for scene motion. */
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Europa: an ice moon under a banded giant, the Concord station, and the Sela arks arriving. */
export function europaHD() {
  let sky: HTMLCanvasElement | null = null, giant: HTMLCanvasElement | null = null, moon: HTMLCanvasElement | null = null, ship: HTMLCanvasElement | null = null, station: HTMLCanvasElement | null = null;
  const tw = twinkles(14, 40);
  const cam: Cam = { x: 0, y: 0, z: 1 };
  const p = { fleet: 0, mode: 'arrive', eventAt: 0 };
  const arks = Array.from({ length: 7 }, (_, i) => ({ x: 980 + (i % 3) * 60 + i * 20, y: 140 + ((i * 53) % 220), s: 0.8 + ((i * 37) % 10) / 20 }));
  return {
    hd: true, cam, p,
    draw(g: Ctx, t: number) {
      if (!sky) {
        sky = paintSky(HW, HH, { seed: 22, flow: [[1000, -40], [760, 100], [600, 60], [300, 140], [-40, 40]], width: 90, cols: [K.ph3, K.atlantis, K.periwinkle, K.peri3, K.phlox], core: K.mist });
        giant = planetSprite('giant', 300, 5, { light: -2.6 });
        moon = planetSprite('ice', 112, 9, { light: -2.8 });
        ship = selaShip(1.2);
        station = render(160, 90, 1, (gg) => {
          cel(gg, oval(80, 45, 44, 14), { base: K.sl3, shade: K.sl1, light: K.peri2 }, [-4, -5]);
          for (const f of [1, -1]) { cel(gg, poly([[80 + 40 * f, 40], [80 + 76 * f, 34], [80 + 76 * f, 56], [80 + 40 * f, 50]]), { base: K.ph3, shade: K.ph2, light: K.at3 }, [-2, -2]); for (let x = 46; x < 76; x += 5) line(gg, [[80 + x * f, 35], [80 + x * f, 55]], 0.8, K.at2); }
          cel(gg, oval(80, 34, 16, 14), { base: K.sl3, shade: K.sl1, light: K.peri3 }, [-3, -3]);
          for (let x = 44; x < 118; x += 6) { gg.fillStyle = x % 12 ? K.tq6 : K.amber; gg.fillRect(x, 44, 2, 1.4); }
        }, { pal: MASTER, outline: K.void, outlineMix: 1 });
      }
      const age = t - p.eventAt;
      g.drawImage(sky, 0, 0);
      drawTwinkles(g, tw, t);
      g.drawImage(giant!, 420, -330);
      g.drawImage(moon!, 120, 210);
      // the station in orbit
      const sx = 330 + Math.sin(t * 0.1) * 6, sy = 200;
      g.drawImage(station!, Math.round(sx), Math.round(sy));
      if (Math.sin(t * 3) > 0.5) sparkle(g, sx + 80, sy + 18, 3, K.tq6);
      // the arks
      arks.forEach((a, i) => {
        let x = a.x - p.fleet * 560 - (i % 3) * 20, y = a.y + Math.sin(t * 0.6 + i) * 4;
        if (p.mode === 'welcome') { const k = ease(age / 8); x += (sx + 140 + i * 18 - x) * k * 0.6; y += (sy + 30 + (i - 3) * 12 - y) * k * 0.6; }
        if (p.mode === 'drift') x += age * 18;
        if (p.mode === 'intercept' && i === 2 && age > 1.2) {
          if (age < 2.4) { halo(g, x + 40, y + 20, 30 + (age - 1.2) * 40, K.pink, 0.2, 4); halo(g, x + 40, y + 20, 14, K.white, 0.6, 2); }
          for (let k = 0; k < 8; k++) { const d = (age - 1.2) * 30; g.fillStyle = k % 2 ? K.pk5 : K.sl3; g.fillRect(Math.round(x + 40 + Math.cos(k) * d), Math.round(y + 20 + Math.sin(k * 1.7) * d), 2, 2); }
          return;
        }
        halo(g, x + 76, y + 25, 16, K.pk5, 0.1, 3);
        g.drawImage(ship!, Math.round(x), Math.round(y));
        if (p.mode === 'welcome' && age > 1 && i % 2 === 0) { g.strokeStyle = K.tq6; g.globalAlpha = 0.5; g.setLineDash([4, 4]); g.lineDashOffset = -t * 20; g.beginPath(); g.moveTo(x + 20, y + 25); g.lineTo(sx + 120, sy + 44); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
        if (p.mode === 'hold' && i % 3 === 0) { g.globalAlpha = 0.25 + Math.sin(t * 2 + i) * 0.1; g.fillStyle = K.tq4; g.beginPath(); g.moveTo(sx + 140, sy + 44); g.lineTo(x + 10, y + 10); g.lineTo(x + 10, y + 40); g.fill(); g.globalAlpha = 1; }
      });
      if (p.mode === 'intercept' && age > 0.3 && age < 1.4) for (let k = 0; k < 3; k++) { g.strokeStyle = k ? K.pink : K.white; g.lineWidth = k ? 3 : 1; g.beginPath(); g.moveTo(sx + 130, sy + 40); const a = arks[2]; g.lineTo(a.x - p.fleet * 560 - 40 + 40, a.y + 20); g.stroke(); }
      meteors(g, t, 5);
    },
  };
}

/** The Lattice: a ring of caretaker satellites around the home world. */
export function orbitHD() {
  let sky: HTMLCanvasElement | null = null, world: HTMLCanvasElement | null = null, moon: HTMLCanvasElement | null = null;
  const tw = twinkles(18, 40);
  const cam: Cam = { x: 0, y: 0, z: 1 };
  const p = { lattice: 'kite' as string, color: K.turq, strikeAt: null as number | null, lunaGone: false };
  const N = 28;
  return {
    hd: true, cam, p,
    draw(g: Ctx, t: number) {
      if (!sky) {
        sky = paintSky(HW + 60, HH, { seed: 31, flow: [[-40, 120], [300, 40], [600, 120], [1020, 30]], width: 100, cols: [K.vb1, K.vb2, K.vb3, K.periwinkle, K.phlox], core: K.phlox2, flow2: [[600, 560], [800, 380], [1020, 300]], cols2: [K.pk1, K.pk2, K.verbena] });
        world = planetSprite('terra', 230, 44, { light: -2.3 });
        moon = planetSprite('moon', 30, 3, { light: -2.3 });
      }
      const ox = -cam.x;
      g.drawImage(sky, Math.round(-30 + ox * 0.3), 0);
      drawTwinkles(g, tw, t, ox * 0.3, 0);
      if (!p.lunaGone) g.drawImage(moon!, Math.round(760 + ox * 0.5), 60);
      const cx = 480 + ox, cy = 300, rx = 420, ry = 112;
      const state = p.lattice, col = state === 'dark' ? K.sl3 : p.color;
      const nodes = Array.from({ length: N }, (_, i) => { const a = (i / N) * Math.PI * 2 + t * (state === 'dark' ? 0.004 : 0.03); return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry, front: Math.sin(a) > 0 }; });
      const links = (front: boolean) => {
        if (state === 'dark') return;
        g.strokeStyle = col; g.lineWidth = state === 'cage' ? 3 : 2;
        for (let i = 0; i < N; i++) {
          const a = nodes[i], b = nodes[(i + 1) % N];
          if (a.front !== front) continue;
          g.globalAlpha = 0.35 + 0.35 * Math.max(0, Math.sin(t * 2 - i * 0.6));
          g.beginPath(); g.moveTo(Math.round(a.x), Math.round(a.y)); g.lineTo(Math.round(b.x), Math.round(b.y)); g.stroke();
          if (state === 'web' || state === 'cage') { const c2 = nodes[(i + (state === 'web' ? 7 : 3)) % N]; g.globalAlpha = state === 'web' ? 0.25 : 0.5; g.strokeStyle = state === 'web' ? K.pk6 : col; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(c2.x, c2.y); g.stroke(); g.strokeStyle = col; }
        }
        g.globalAlpha = 1;
      };
      const sats = (front: boolean) => nodes.forEach((n, i) => {
        if (n.front !== front) return;
        const X = Math.round(n.x), Y = Math.round(n.y), z = front ? 1 : 0;
        g.fillStyle = K.sl4; g.fillRect(X - 3 - z, Y - 2, 7 + z * 2, 4 + z);
        g.fillStyle = K.sl2; g.fillRect(X - 3 - z, Y + 1 + z, 7 + z * 2, 1);
        g.fillStyle = K.at2; g.fillRect(X - 10 - z * 2, Y - 2, 6 + z, 4); g.fillRect(X + 5 + z, Y - 2, 6 + z, 4);
        g.fillStyle = K.at3; g.fillRect(X - 10 - z * 2, Y - 2, 6 + z, 1); g.fillRect(X + 5 + z, Y - 2, 6 + z, 1);
        if (state !== 'dark' && Math.sin(t * 3 + i) > 0.3) sparkle(g, n.x, n.y - 3, 2, col);
      });
      links(false); sats(false);
      g.drawImage(world!, Math.round(cx - world!.width / 2), Math.round(cy - world!.height / 2 + 40));
      if (state === 'cage') halo(g, cx, cy + 40, 300, col, 0.05, 3);
      links(true); sats(true);
      meteors(g, t, 8);
    },
  };
}

/** The Foundry moon and its mass-driver: Halcyon's industry, and its fates. */
export function launchHD() {
  let sky: HTMLCanvasElement | null = null, foundry: HTMLCanvasElement | null = null, scarred: HTMLCanvasElement | null = null, darkF: HTMLCanvasElement | null = null, luna: HTMLCanvasElement | null = null, giant: HTMLCanvasElement | null = null;
  const tw = twinkles(23, 40);
  const cam: Cam = { x: 0, y: 0, z: 1 };
  const p = { mode: 'launch', eventAt: 0, state: 'normal' as string };
  return {
    hd: true, cam, p,
    draw(g: Ctx, t: number) {
      if (!sky) {
        sky = paintSky(HW, HH, { seed: 41, flow: [[-40, 400], [300, 300], [520, 380], [1000, 260]], width: 110, cols: [K.pk1, K.pk2, K.vb2, K.verbena, K.pk3, K.pk5], core: K.pk6, flow2: [[600, -40], [800, 120], [1000, 60]], cols2: [K.vb1, K.vb2, K.periwinkle] });
        foundry = planetSprite('foundry', 190, 51, { light: -2.4 });
        scarred = planetSprite('foundry', 190, 51, { light: -2.4, scar: true });
        darkF = planetSprite('foundry', 190, 51, { light: -2.4, dark: true });
        luna = planetSprite('moon', 46, 61, { light: -2.4 });
        giant = planetSprite('amber', 70, 71, { ring: true, light: -2.4 });
      }
      const age = t - p.eventAt;
      g.drawImage(sky, 0, 0);
      drawTwinkles(g, tw, t);
      g.drawImage(giant!, 700, 30);
      const lunaAlive = !(p.mode === 'luna' && age > 2.6);
      if (lunaAlive) g.drawImage(luna!, 140, 70);
      if (p.mode === 'luna' && age > 2.6 && age < 6) {
        const k = age - 2.6;
        halo(g, 186, 116, 30 + k * 60, K.pink, 0.15, 4); halo(g, 186, 116, 20 + k * 10, K.white, 0.4 * Math.max(0, 1 - k / 2), 2);
        const r = rand(5); for (let i = 0; i < 40; i++) { const a = r() * 6.28, d = k * (30 + r() * 80); g.fillStyle = r() > 0.5 ? K.sl4 : K.ember; g.fillRect(Math.round(186 + Math.cos(a) * d), Math.round(116 + Math.sin(a) * d), 2, 2); }
      }
      const body = p.state === 'scar' ? scarred! : p.mode === 'dark' && age > 3 ? darkF! : foundry!;
      const fx = 300, fy = 210;
      g.drawImage(body, fx, fy);
      // the mass driver rail reaching off the limb
      const rx0 = fx + 330, ry0 = fy + 120;
      g.strokeStyle = K.sl3; g.lineWidth = 5; g.beginPath(); g.moveTo(rx0, ry0); g.lineTo(rx0 + 300, ry0 - 170); g.stroke();
      g.strokeStyle = K.peri0; g.lineWidth = 1; g.beginPath(); g.moveTo(rx0, ry0 - 3); g.lineTo(rx0 + 300, ry0 - 173); g.stroke();
      for (let k = 0; k < 10; k++) { const u = k / 10; g.fillStyle = (p.mode === 'dark' && age > 0.8 + k * 0.2) || p.mode === 'quiet' ? K.sl1 : Math.sin(t * 6 - k) > 0 ? K.amber : K.ember; g.fillRect(Math.round(rx0 + u * 300) - 1, Math.round(ry0 - u * 170) - 4, 3, 2); }
      const launching = p.mode === 'launch' || (p.mode === 'luna' && age < 2.6) || (p.mode === 'quiet' && age < 2);
      if (launching) for (let k = 0; k < 3; k++) {
        const u = ((t * 0.5 + k / 3) % 1);
        const x = rx0 + u * 420, y = ry0 - u * 238;
        for (let i = 0; i < 14; i++) { g.globalAlpha = 1 - i / 14; g.fillStyle = i < 3 ? K.cream : K.amber; g.fillRect(Math.round(x - i * 2.6), Math.round(y + i * 1.5), 2, 2); }
        g.globalAlpha = 1;
      }
      if (p.mode === 'strike' && age < 1.4) {
        const k = age / 0.6;
        g.strokeStyle = K.pink; g.lineWidth = 4; g.beginPath(); g.moveTo(980, 0); g.lineTo(fx + 160, fy + 200); g.stroke();
        g.strokeStyle = K.white; g.lineWidth = 1.4; g.beginPath(); g.moveTo(980, 0); g.lineTo(fx + 160, fy + 200); g.stroke();
        if (k > 1) halo(g, fx + 160, fy + 200, 40 + (k - 1) * 60, K.ember, 0.2, 4);
      }
      meteors(g, t, 3);
    },
  };
}

/** Year 3300: the same sky, a thousand years on. */
export interface FutureLook { sky: string; skyColor: string; mire: string; foundry: string; vanta: string; lunaGone: boolean; traffic: string[]; sela: boolean }
export function futureHD(f: FutureLook) {
  let sky: HTMLCanvasElement | null = null, world: HTMLCanvasElement | null = null, ark: HTMLCanvasElement | null = null, ship: HTMLCanvasElement | null = null;
  const crafts = new Map<string, HTMLCanvasElement>();
  const tw = twinkles(77, 60);
  const cam: Cam = { x: 0, y: 0, z: 1 };
  const bright = f.sky === 'web' || f.sky === 'kite';
  return {
    hd: true, cam, p: {},
    draw(g: Ctx, t: number) {
      if (!sky) {
        sky = paintSky(HW, HH, bright
          ? { seed: 300, flow: [[-40, 300], [240, 160], [520, 220], [760, 90], [1000, 140]], width: 140, cols: [K.vb2, K.periwinkle, K.peri3, K.phlox, K.mist, K.pk5], core: K.white, clouds: 'bottom', base: [K.night, K.deep, K.vb1] }
          : { seed: 301, flow: [[-40, 200], [400, 260], [1000, 160]], width: 70, cols: [K.vb0, K.vb1, K.sl2, K.ph2], core: K.vb3, dust: 2, base: [K.void, K.abyss, K.night] });
        world = planetSprite('terra', 200, 44, { light: -2.3, dark: f.sky === 'dark' });
        ark = arkSprite(0.55, f.sky === 'dark' ? 1 : 0.6);
        ship = selaShip(0.9);
      }
      g.drawImage(sky, 0, 0);
      drawTwinkles(g, tw, t);
      g.drawImage(world!, 520, 200);
      // the lattice, as history left it
      if (f.sky !== 'dark') {
        g.strokeStyle = f.skyColor; g.lineWidth = f.sky === 'iron' || f.sky === 'cage' ? 2 : 1;
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * Math.PI * 2 + t * 0.02, b = a + (f.sky === 'web' ? 0.9 : 0.16);
          g.globalAlpha = 0.25 + 0.2 * Math.sin(t + i);
          g.beginPath(); g.moveTo(720 + Math.cos(a) * 300, 400 + Math.sin(a) * 70); g.lineTo(720 + Math.cos(b) * 300, 400 + Math.sin(b) * 70); g.stroke();
        }
        g.globalAlpha = 1;
      }
      // traffic lanes
      f.traffic.forEach((who, i) => {
        let c = crafts.get(who);
        if (!c) { c = craft(1, who === 'vanta' ? K.pink : who === 'mirrow' ? K.gr6 : who === 'halcyon' ? K.amber : who === 'drift' ? K.phlox : K.turq); crafts.set(who, c); }
        const u = (t * (0.03 + (i % 3) * 0.01) + i * 0.17) % 1;
        g.drawImage(c, Math.round(-60 + u * 1100), Math.round(120 + ((i * 47) % 200) - u * 60));
      });
      if (f.sela) for (let i = 0; i < 3; i++) g.drawImage(ship!, Math.round(120 + i * 70 + Math.sin(t * 0.3 + i) * 10), Math.round(320 + i * 22));
      // the old ark, a relic now, drifting in the foreground
      g.drawImage(ark!, Math.round(-60 + Math.sin(t * 0.05) * 8), 300);
      meteors(g, t, 9);
    },
  };
}

export const SCENE_SIZE = { w: HW, h: HH };
void rgb;
export type { Scene };
