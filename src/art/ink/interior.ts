import { H, HH, HW, W, canvas, ctx2d, mix, type Ctx } from '../../engine/paint';
import type { Scene } from '../../engine/stage';
import { brush, cel, fill, glow, line, moved, oval, pixelate, poly, rand, shaft, smooth, sparkle, vgrad, within, type Pt } from './ink';
import { INK as K, MASTER } from './pal';
import { drawTwinkles, galaxyHD, halo, twinkles } from './space';

/**
 * INSIDE THE ARK. One-point perspective halls of pointed arches that fall back
 * into lavender haze, light shafts from tall windows, hanging growth, pink
 * crystal clusters and dark foreground silhouettes, painted then snapped to
 * the master palette.
 */

const gauss = (r: () => number) => (r() + r() + r() - 1.5) / 1.5;

/** A pointed (gothic) arch opening. */
export function arch(cx: number, base: number, w: number, h: number): Path2D {
  const p = new Path2D();
  const spring = base - h * 0.52, apex = base - h;
  p.moveTo(cx - w / 2, base);
  p.lineTo(cx - w / 2, spring);
  p.bezierCurveTo(cx - w / 2, apex + h * 0.18, cx - w * 0.16, apex + h * 0.04, cx, apex);
  p.bezierCurveTo(cx + w * 0.16, apex + h * 0.04, cx + w / 2, apex + h * 0.18, cx + w / 2, spring);
  p.lineTo(cx + w / 2, base);
  p.closePath();
  return p;
}

/** Crystal cluster: shards fanning from a base, cel-lit, glowing tips. */
export function crystals(g: Ctx, x: number, y: number, size: number, seed: number, cols = [K.pk1, K.pk3, K.pink, K.pk5]) {
  const r = rand(seed);
  const n = 3 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + gauss(r) * 0.7, h = size * (0.5 + r() * 0.7), w = size * (0.1 + r() * 0.08);
    const bx = x + gauss(r) * size * 0.25;
    const tip: Pt = [bx + Math.cos(a) * h, y + Math.sin(a) * h];
    const nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
    const shard = poly([[bx - nx, y - ny], [bx + Math.cos(a) * h * 0.78 - nx, y + Math.sin(a) * h * 0.78 - ny], tip, [bx + Math.cos(a) * h * 0.78 + nx, y + Math.sin(a) * h * 0.78 + ny], [bx + nx, y + ny]]);
    cel(g, shard, { base: cols[2], shade: cols[1], deep: cols[0], light: cols[3] }, [w * 0.9, 0], [-w * 0.4, 0]);
    line(g, [[bx, y], tip], 0.8, cols[3]);
  }
  glow(g, x, y - size * 0.4, size * 1.2, cols[2], 0.28);
}

/** Hanging vines with leaves and glowing pods. */
export function vines(g: Ctx, x0: number, x1: number, top: number, len: [number, number], n: number, seed: number, cols: { stem: string; leaf: string; pod?: string }) {
  const r = rand(seed);
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * (x1 - x0), L = len[0] + r() * (len[1] - len[0]);
    const pts: Pt[] = [];
    for (let k = 0; k <= 8; k++) pts.push([x + Math.sin(k * 0.8 + i) * (2 + k * 0.6), top + (k / 8) * L]);
    brush(g, pts, 2.4, 0.8, cols.stem);
    for (let k = 1; k < 8; k++) {
      const [px, py] = pts[k], s = k % 2 ? 1 : -1, ls = 3 + r() * 4;
      fill(g, smooth([[px, py], [px + s * ls, py - ls * 0.4], [px + s * ls * 1.4, py + ls * 0.4], [px + s * ls * 0.4, py + ls * 0.5]], true, 0.5), cols.leaf);
    }
    if (cols.pod && r() > 0.5) { const [px, py] = pts[8]; fill(g, oval(px, py + 2, 2, 3), cols.pod); glow(g, px, py + 2, 10, cols.pod, 0.4); }
  }
}

/** Broad leaves in silhouette (foreground framing). */
export function leaves(g: Ctx, x: number, y: number, size: number, n: number, seed: number, c: string, lit?: string) {
  const r = rand(seed);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + gauss(r) * 1.2, L = size * (0.5 + r() * 0.6);
    const tx = x + Math.cos(a) * L, ty = y + Math.sin(a) * L;
    brush(g, [[x, y], [(x + tx) / 2 + gauss(r) * 6, (y + ty) / 2], [tx, ty]], 2, 1, c);
    const w = L * 0.16, ll = L * 0.7, ex = tx + Math.cos(a) * ll, ey = ty + Math.sin(a) * ll + ll * 0.25;
    const nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
    const leaf = smooth([[tx, ty], [tx + Math.cos(a) * ll * 0.45 + nx, ty + Math.sin(a) * ll * 0.45 + ny], [ex, ey], [tx + Math.cos(a) * ll * 0.45 - nx, ty + Math.sin(a) * ll * 0.45 - ny]], true, 0.55);
    fill(g, leaf, c);
    if (lit) { within(g, leaf, () => fill(g, moved(leaf, -nx * 0.5, -ny * 0.5 - 2), lit)); line(g, [[tx, ty], [ex, ey]], 1, c); }
  }
}

/** Spores / dust drifting through light (per frame). */
export function spores(g: Ctx, t: number, seed: number, n: number, box: [number, number, number, number], cols: string[]) {
  const r = rand(seed);
  for (let i = 0; i < n; i++) {
    const x0 = box[0] + r() * box[2], y0 = box[1] + r() * box[3], sp = 4 + r() * 10, ph = r() * 6.28, c = cols[Math.floor(r() * cols.length)];
    const x = x0 + Math.sin(t * 0.3 + ph) * 18, y = box[1] + ((y0 - box[1] - t * sp + box[3] * 10) % box[3]);
    const k = 0.5 + 0.5 * Math.sin(t * 2 + ph);
    g.globalAlpha = 0.35 + k * 0.6; g.fillStyle = c;
    g.fillRect(Math.round(x), Math.round(y), k > 0.8 ? 2 : 1, k > 0.8 ? 2 : 1);
  }
  g.globalAlpha = 1;
}

/** Vignette (banded, cached). */
const vigCache = new Map<string, HTMLCanvasElement>();
export function vignette(g: Ctx, strength = 0.6, c = K.void) {
  const key = `${strength}|${c}`;
  let v = vigCache.get(key);
  if (!v) {
    v = canvas(HW, HH);
    const vg = ctx2d(v);
    const gr = vg.createRadialGradient(HW / 2, HH * 0.45, HH * 0.35, HW / 2, HH * 0.5, HW * 0.62);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, c);
    vg.globalAlpha = strength; vg.fillStyle = gr; vg.fillRect(0, 0, HW, HH);
    pixelate(v, { cut: 0.02, alphaSteps: 5 });
    vigCache.set(key, v);
  }
  g.drawImage(v, 0, 0);
}

/** A translucent overlay snapped to the palette with stepped alpha. */
function overlay(draw: (g: Ctx) => void, steps = 8) {
  const cv = canvas(HW, HH);
  draw(ctx2d(cv));
  return pixelate(cv, { pal: MASTER, cut: 0.03, alphaSteps: steps });
}
function solid(draw: (g: Ctx) => void, dither = 0.25) {
  const cv = canvas(HW, HH);
  draw(ctx2d(cv));
  return pixelate(cv, { pal: MASTER, dither });
}

// ---------------------------------------------------------------------------
// THE CORRIDOR — the ark's long nave, arches falling into haze

export function corridorHD() {
  let bg: HTMLCanvasElement | null = null, fg: HTMLCanvasElement | null = null, rays: HTMLCanvasElement | null = null;
  const VX = 480, VY = 250;
  const p = { lit: 1, door: false };
  const cam = { x: 0, y: 0, z: 1 };
  return {
    hd: true, p, cam,
    draw(g: Ctx, t: number) {
      if (!bg) {
        bg = solid((b) => {
          vgrad(b, 0, 0, HW, HH, [[0, K.sl0], [0.45, K.vb1], [1, K.night]]);
          // the light at the end of the hall
          glow(b, VX, VY - 20, 420, K.phlox, 0.45);
          glow(b, VX, VY - 30, 160, K.mist, 0.9);
          // floor: polished, perspective seams, a reflected glow down the centre
          b.fillStyle = K.night; b.fillRect(0, VY + 20, HW, HH);
          vgrad(b, 0, VY + 20, HW, HH - VY, [[0, K.vb2], [0.25, K.vb0], [1, K.abyss]]);
          for (let i = -12; i <= 12; i++) line(b, [[VX + i * 6, VY + 20], [VX + i * 140, HH + 20]], 1, i % 3 ? K.vb0 : K.vb1);
          for (let k = 1; k < 9; k++) { const y = VY + 20 + Math.pow(k / 8, 2.2) * 290; line(b, [[0, y], [HW, y]], 1, K.vb0); }
          b.globalAlpha = 0.6; b.fillStyle = K.vb2; b.fill(poly([[VX - 10, VY + 20], [VX + 10, VY + 20], [VX + 120, HH], [VX - 120, HH]])); b.fillStyle = K.vb3; b.fill(poly([[VX - 6, VY + 20], [VX + 6, VY + 20], [VX + 70, HH], [VX - 70, HH]])); b.globalAlpha = 1;
          // arches from far to near
          const N = 9;
          for (let i = 0; i < N; i++) {
            const d = i / (N - 1); // 0 far … 1 near
            const s = 0.16 + Math.pow(d, 1.6) * 1.35;
            const base = VY + 20 + 300 * s;
            const ow = 640 * s, oh = 560 * s;
            const col = mix(K.peri2, K.sl0, Math.pow(d, 0.7));
            const shade = mix(K.periwinkle, K.void, Math.pow(d, 0.6));
            const lit = mix(K.mist, K.peri0, d);
            const frame = new Path2D();
            frame.rect(-50, -50, HW + 100, base + 50);
            frame.addPath(arch(VX, base, ow, oh));
            b.fillStyle = col; b.fill(frame, 'evenodd');
            // inner reveal (thickness) on the arch edge: lit on the left, shadowed right
            b.save(); b.clip(frame, 'evenodd');
            b.lineWidth = 14 * s; b.strokeStyle = shade; b.stroke(arch(VX + 6 * s, base, ow + 6 * s, oh + 4 * s));
            b.lineWidth = 3 * s; b.strokeStyle = lit; b.stroke(arch(VX - 2 * s, base, ow - 4 * s, oh - 2 * s));
            // pilasters and ribs
            for (const f of [-1, 1]) {
              const px = VX + f * (ow / 2 + 40 * s);
              b.fillStyle = mix(col, K.void, 0.25); b.fillRect(px - 16 * s, base - oh * 0.9, 32 * s, oh * 0.9);
              b.fillStyle = mix(lit, col, 0.5); b.fillRect(px - 16 * s, base - oh * 0.9, 3 * s, oh * 0.9);
              // turquoise light strip
              if (d > 0.2) for (let y = base - oh * 0.8; y < base - 10 * s; y += 9 * s) { b.fillStyle = (y / s) % 3 < 1 ? K.tq6 : K.tq4; b.fillRect(px + f * 8 * s, y, 2 * s, 5 * s); }
              // wall screen
              if (d > 0.35 && d < 0.9) {
                const sx = VX + f * (ow / 2 + 110 * s), sy = base - oh * 0.5;
                b.fillStyle = K.void; b.fillRect(sx - 26 * s, sy - 18 * s, 52 * s, 34 * s);
                b.fillStyle = K.tq1; b.fillRect(sx - 23 * s, sy - 15 * s, 46 * s, 28 * s);
                for (let k = 0; k < 5; k++) { b.fillStyle = k === 2 ? K.pink : K.tq4; b.fillRect(sx - 20 * s, sy - 12 * s + k * 5 * s, (14 + ((k * 37) % 26)) * s, 2 * s); }
              }
            }
            b.restore();
            // growth hanging from the arch
            if (d > 0.25) vines(b, VX - ow * 0.45, VX + ow * 0.45, base - oh * 0.86, [20 * s, 120 * s], 4 + Math.floor(d * 6), 40 + i, { stem: mix(K.gr2, K.sl0, d * 0.6), leaf: mix(K.gr3, K.sl0, d * 0.5), pod: d > 0.5 ? K.tq6 : undefined });
            if (d > 0.3) for (const f of [-1, 1]) crystals(b, VX + f * (ow / 2 - 8 * s), base, 46 * s, 70 + i * 3 + f, d > 0.7 ? [K.pk0, K.pk2, K.pk3, K.pk5] : [K.pk1, K.pk3, K.pink, K.pk5]);
          }
        }, 0.3);
        rays = overlay((r) => {
          for (let i = 0; i < 6; i++) shaft(r, 200 + i * 120, -20, 160 + i * 150 + (i % 2) * 30, 560, 4 + i, 30 + i * 6, K.phlox, 0.09);
        });
        fg = solid((f) => {
          // the nearest frame in near-black silhouette, with growth and leaves
          const frame = new Path2D();
          frame.rect(-10, -10, HW + 20, HH + 20);
          frame.addPath(arch(VX, HH + 120, 1240, 860));
          f.fillStyle = K.void; f.fill(frame, 'evenodd');
          f.strokeStyle = K.vb1; f.lineWidth = 3; f.stroke(arch(VX - 3, HH + 120, 1234, 856));
          vines(f, 40, 920, -10, [60, 220], 14, 9, { stem: K.void, leaf: K.gr0, pod: K.pk5 });
          leaves(f, 30, HH + 10, 160, 9, 3, K.void, K.gr1);
          leaves(f, 930, HH + 10, 170, 9, 4, K.void, K.gr1);
          crystals(f, 150, HH + 4, 90, 5, [K.void, K.pk0, K.pk2, K.pink]);
          crystals(f, 820, HH + 4, 70, 6, [K.void, K.pk0, K.pk2, K.pink]);
        }, 0);
      }
      const bob = Math.sin(t * 1.6) * 1.5;
      g.drawImage(bg, 0, 0);
      halo(g, VX, VY - 30, 80 + Math.sin(t * 0.7) * 6, K.white, 0.05, 3);
      g.drawImage(rays!, Math.round(Math.sin(t * 0.25) * 6), 0);
      spores(g, t, 3, 90, [200, 40, 560, 460], [K.phlox, K.mist, K.tq6, K.pk5]);
      // light-strip pulse along the hall
      const ph = (t * 0.4) % 1;
      halo(g, VX, VY + 20 + ph * 260, 6 + ph * 30, K.tq6, 0.08, 2);
      g.drawImage(fg!, Math.round(Math.sin(t * 0.3) * 4), Math.round(bob));
      vignette(g, 0.55);
    },
  };
}

// ---------------------------------------------------------------------------
// THE OBSERVATORY GARDEN — a round window onto the galaxy, overgrown

export function gardenHD() {
  let room: HTMLCanvasElement | null = null, fg: HTMLCanvasElement | null = null, rays: HTMLCanvasElement | null = null;
  const sky = galaxyHD();
  const view = canvas(HW, HH), vg = ctx2d(view);
  const tw = twinkles(55, 20);
  const CX = 480, CY = 230, R = 210;
  return {
    hd: true, p: {}, cam: { x: 0, y: 0, z: 1 },
    draw(g: Ctx, t: number) {
      if (!room) {
        room = solid((b) => {
          const wall = new Path2D(); wall.rect(0, 0, HW, HH); wall.addPath(oval(CX, CY, R, R));
          b.save(); b.clip(wall, 'evenodd');
          vgrad(b, 0, 0, HW, HH, [[0, K.sl0], [0.6, K.vb0], [1, K.night]]);
          // dome ribs radiating from the window
          for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; line(b, [[CX + Math.cos(a) * (R + 30), CY + Math.sin(a) * (R + 30)], [CX + Math.cos(a) * 900, CY + Math.sin(a) * 900]], 6, k % 2 ? K.sl1 : K.vb0); line(b, [[CX + Math.cos(a) * (R + 30) - 2, CY + Math.sin(a) * (R + 30)], [CX + Math.cos(a) * 900 - 2, CY + Math.sin(a) * 900]], 1, K.vb2); }
          glow(b, CX, CY, R * 1.8, K.vb3, 0.5);
          b.restore();
          // the window ring: thick bezel, bolts, inner lit lip
          b.lineWidth = 34; b.strokeStyle = K.sl2; b.beginPath(); b.arc(CX, CY, R + 16, 0, 7); b.stroke();
          b.lineWidth = 4; b.strokeStyle = K.peri0; b.beginPath(); b.arc(CX, CY, R + 30, Math.PI * 0.9, Math.PI * 1.7); b.stroke();
          b.lineWidth = 3; b.strokeStyle = K.phlox; b.beginPath(); b.arc(CX, CY, R + 1, Math.PI * 0.8, Math.PI * 1.8); b.stroke();
          for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; fill(b, oval(CX + Math.cos(a) * (R + 16), CY + Math.sin(a) * (R + 16), 3, 3), K.sl4); }
          // cross mullions
          b.save(); b.clip(oval(CX, CY, R, R));
          b.fillStyle = K.sl1; b.fillRect(CX - 4, CY - R, 8, R * 2); b.fillRect(CX - R, CY - 4, R * 2, 8);
          b.fillStyle = K.peri0; b.fillRect(CX - 4, CY - R, 2, R * 2); b.fillRect(CX - R, CY - 4, R * 2, 2);
          b.restore();
          // the garden floor: terraces of planters, glowing plants, a bench
          vgrad(b, 0, 380, HW, 160, [[0, K.vb0], [1, K.abyss]]);
          for (const [x, w, y] of [[120, 260, 400], [600, 300, 410], [330, 300, 440]]) {
            cel(b, poly([[x, y], [x + w, y], [x + w - 10, y + 60], [x + 10, y + 60]]), { base: K.sl2, shade: K.sl0, light: K.sl4 }, [-8, -6], [2, 2]);
            for (let i = 0; i < 10; i++) leaves(b, x + 20 + i * (w - 40) / 9, y + 2, 34 + (i % 3) * 12, 4, x + i, i % 2 ? K.gr3 : K.gr4, K.gr5);
            for (let i = 0; i < 6; i++) { const mx = x + 30 + i * (w - 60) / 5; brush(b, [[mx, y], [mx + 1, y - 14 - (i % 3) * 6]], 2, 1.6, K.mist); fill(b, smooth([[mx - 6, y - 14 - (i % 3) * 6], [mx, y - 22 - (i % 3) * 6], [mx + 6, y - 14 - (i % 3) * 6]], true, 0.6), i % 2 ? K.tq4 : K.pk3); glow(b, mx, y - 18 - (i % 3) * 6, 18, i % 2 ? K.turq : K.pink, 0.35); }
          }
          // trees in great pots at the sides, their canopies glowing like the blue forest
          for (const [x, f] of [[90, 1], [870, -1]] as const) {
            brush(b, [[x, 470], [x + f * 10, 330], [x - f * 6, 200], [x + f * 30, 90]], 22, 8, K.sl1);
            const rr = rand(x);
            for (let i = 0; i < 40; i++) { const cx = x + f * 30 + gauss(rr) * 70, cy = 130 + gauss(rr) * 60, s2 = 8 + rr() * 16; fill(b, oval(cx + 3, cy + 4, s2, s2 * 0.8), K.tq0); }
            for (let i = 0; i < 40; i++) { const cx = x + f * 30 + gauss(rr) * 66, cy = 124 + gauss(rr) * 56, s2 = 6 + rr() * 14; fill(b, oval(cx, cy, s2, s2 * 0.8), K.tq1); fill(b, oval(cx - s2 * 0.3, cy - s2 * 0.35, s2 * 0.55, s2 * 0.4), cy < 110 ? K.tq3 : K.tq2); }
            glow(b, x + f * 30, 120, 90, K.turq, 0.18);
          }
          vines(b, 220, 740, -10, [40, 160], 14, 21, { stem: K.gr1, leaf: K.gr2, pod: K.tq6 });
        }, 0.3);
        rays = overlay((r) => { for (let i = 0; i < 5; i++) shaft(r, CX - 120 + i * 60, CY - 40, CX - 260 + i * 130, 560, 8, 46, K.phlox, 0.08); });
        fg = solid((f) => {
          leaves(f, 0, HH + 20, 220, 12, 8, K.void, K.gr0);
          leaves(f, HW, HH + 20, 220, 12, 9, K.void, K.gr0);
          crystals(f, 210, HH + 6, 60, 2, [K.void, K.pk0, K.pk2, K.pink]);
          vines(f, 0, HW, -10, [30, 120], 10, 5, { stem: K.void, leaf: K.gr0 });
        }, 0);
      }
      // the galaxy, framed by the round window
      sky.draw(vg, t);
      g.save(); g.beginPath(); g.arc(CX, CY, R, 0, Math.PI * 2); g.clip();
      g.drawImage(view, 0, 0, HW, HH, CX - R - 40, CY - R - 30, HW * 0.5, HH * 0.5 * 1.6);
      g.restore();
      g.drawImage(room, 0, 0);
      drawTwinkles(g, tw, t);
      g.drawImage(rays!, 0, 0);
      spores(g, t, 8, 70, [100, 120, 760, 400], [K.tq6, K.pk5, K.mist]);
      g.drawImage(fg!, Math.round(Math.sin(t * 0.2) * 5), 0);
      vignette(g, 0.5);
    },
  };
}

// ---------------------------------------------------------------------------
// THE COUNCIL CHAMBER — see council.ts (uses the pieces above)

export { overlay as paintOverlay, solid as paintSolid };
export const ROOM = { W: HW, H: HH, lowW: W, lowH: H };
export type { Scene };
void sparkle;
