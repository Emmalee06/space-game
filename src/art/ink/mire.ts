import { HH, HW, mix, type Ctx } from '../../engine/paint';
import { brush, cel, fill, glow, line, oval, poly, rand, shaft, smooth, vgrad, type Pt } from './ink';
import { crystals, leaves, paintOverlay as overlay, paintSolid as solid, spores, vignette, vines } from './interior';
import { INK as K } from './pal';
import { person } from './people';
import { craft, drawTwinkles, halo, twinkles } from './space';

/**
 * THE MIRE: home of the Mirrow. A bioluminescent forest standing in still water,
 * layered into haze, with lily-pad homes and lanterns, and Oru on the near pad.
 * States: normal | thriving | drained (pumped to salt) | empty (the lanterns out).
 */
export type MireHDState = 'normal' | 'thriving' | 'drained' | 'empty';

const HZ = 318; // waterline
const HOMES = [[200, 392, 66], [340, 352, 44], [700, 380, 60], [610, 346, 38]] as const;
const gauss = (r: () => number) => (r() + r() + r() - 1.5) / 1.5;

/** A glowing canopy tree: crooked trunk, layered blob crown lit from above. */
function tree(g: Ctx, x: number, base: number, h: number, seed: number, c: { trunk: string; dark: string; mid: string; lit: string; hi: string; glow?: string }, bare = false) {
  const r = rand(seed);
  const lean = (r() - 0.5) * h * 0.25;
  brush(g, [[x, base], [x + lean * 0.3, base - h * 0.4], [x + lean, base - h * 0.85]], Math.max(3, h * 0.07), Math.max(1.5, h * 0.025), c.trunk);
  // roots into the water
  for (let k = -2; k <= 2; k++) brush(g, [[x + k * h * 0.04, base - h * 0.08], [x + k * h * 0.09, base + 2]], h * 0.018, h * 0.006, c.trunk);
  const cx = x + lean, cy = base - h * 0.85, R = h * 0.32;
  if (bare) {
    for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (r() - 0.5) * 2.2; brush(g, [[cx, cy], [cx + Math.cos(a) * R * 0.6, cy + Math.sin(a) * R * 0.6], [cx + Math.cos(a) * R, cy + Math.sin(a) * R - R * 0.1]], h * 0.02, 1, c.trunk); }
    return;
  }
  const n = Math.round(14 + h / 6);
  for (let i = 0; i < n; i++) { const bx = cx + gauss(r) * R, by = cy + gauss(r) * R * 0.6 + R * 0.1, s = R * (0.22 + r() * 0.3); fill(g, oval(bx + s * 0.15, by + s * 0.2, s, s * 0.78), c.dark); }
  for (let i = 0; i < n; i++) {
    const bx = cx + gauss(r) * R * 0.92, by = cy + gauss(r) * R * 0.55, s = R * (0.18 + r() * 0.26);
    fill(g, oval(bx, by, s, s * 0.76), c.mid);
    fill(g, oval(bx - s * 0.25, by - s * 0.3, s * 0.6, s * 0.42), by < cy ? c.lit : c.mid);
    if (by < cy - R * 0.2 && r() > 0.5) fill(g, oval(bx - s * 0.35, by - s * 0.42, s * 0.28, s * 0.18), c.hi);
  }
  // hanging glow-pods
  if (c.glow) for (let k = 0; k < 4; k++) { const px = cx + gauss(r) * R, py = cy + R * 0.4 + r() * R * 0.5; line(g, [[px, cy + R * 0.2], [px, py]], 1, c.dark); fill(g, oval(px, py, 2.2, 3), c.glow); glow(g, px, py, 10, c.glow, 0.4); }
}

/** A domed lily-pad home. */
function home(g: Ctx, x: number, y: number, s: number, st: MireHDState) {
  // pad
  cel(g, oval(x, y, s, s * 0.24), { base: st === 'drained' ? K.sl2 : K.gr3, shade: st === 'drained' ? K.sl0 : K.gr1, light: st === 'drained' ? K.sl4 : K.gr5 }, [0, 3], [-2, -1.5]);
  if (st !== 'drained') { line(g, [[x, y], [x + s * 0.8, y - s * 0.12]], 1.2, K.gr1); for (let k = 0; k < 8; k++) line(g, [[x, y], [x + Math.cos(k * 0.8) * s * 0.9, y + Math.sin(k * 0.8) * s * 0.2]], 0.8, K.gr2); }
  if (st === 'drained') return;
  // woven dome
  const dome = smooth([[x - s * 0.46, y - 2], [x - s * 0.42, y - s * 0.34], [x - s * 0.1, y - s * 0.58], [x + s * 0.2, y - s * 0.5], [x + s * 0.44, y - s * 0.22], [x + s * 0.46, y - 2]], true, 0.5);
  cel(g, dome, { base: K.vb3, shade: K.vb1, deep: K.vb0, light: K.phlox }, [s * 0.12, s * 0.04], [-s * 0.06, -s * 0.05]);
  for (let k = -3; k <= 3; k++) line(g, [[x + k * s * 0.05, y - s * 0.55], [x + k * s * 0.14, y - 3]], 1, K.vb1);
  // door + lantern window
  const on = st !== 'empty';
  fill(g, smooth([[x - s * 0.1, y - 2], [x - s * 0.1, y - s * 0.2], [x, y - s * 0.27], [x + s * 0.1, y - s * 0.2], [x + s * 0.1, y - 2]], true, 0.4), on ? K.amber : K.night);
  if (on) { fill(g, oval(x, y - s * 0.12, s * 0.05, s * 0.08), K.cream); glow(g, x, y - s * 0.12, s * 0.7, K.amber, 0.35); }
  // a hanging lantern on a pole
  brush(g, [[x + s * 0.55, y], [x + s * 0.62, y - s * 0.72]], 2, 1.2, K.sl0);
  line(g, [[x + s * 0.62, y - s * 0.72], [x + s * 0.74, y - s * 0.68]], 1.2, K.sl0);
  fill(g, oval(x + s * 0.74, y - s * 0.6, 3, 4), on ? K.tq6 : K.sl1);
}

export function mireHD() {
  const p = { state: 'normal' as MireHDState, oru: true };
  const cache = new Map<string, { bg: HTMLCanvasElement; mid: HTMLCanvasElement; fg: HTMLCanvasElement; rays: HTMLCanvasElement; lip: HTMLCanvasElement }>();
  const tw = twinkles(77, 60, HW, HZ - 80);
  let oru: HTMLCanvasElement | null = null;
  const seed = craft(0.5, K.gr5);

  function bake(st: MireHDState) {
    const dr = st === 'drained';
    const lay = (d: number) => dr
      ? { trunk: mix(K.sl1, K.rust, 0.3 * (1 - d)), dark: K.sl0, mid: K.sl1, lit: K.sl2, hi: K.sl3 }
      : { trunk: mix(K.night, K.at2, 0.6 * (1 - d)), dark: mix(K.tq0, K.at2, 0.7 * (1 - d)), mid: mix(K.tq1, K.periwinkle, 0.55 * (1 - d)), lit: mix(K.tq3, K.peri2, 0.5 * (1 - d)), hi: mix(K.tq6, K.mist, 0.5 * (1 - d)), glow: d > 0.4 ? (st === 'thriving' ? K.tq7 : K.tq6) : undefined };
    const sky = (b: Ctx) => {
      if (dr) vgrad(b, 0, 0, HW, HZ, [[0, K.night], [0.4, K.rust2], [0.8, K.rust], [1, K.amber]]);
      else vgrad(b, 0, 0, HW, HZ, [[0, K.phthalo], [0.35, K.atlantis], [0.75, K.periwinkle], [1, K.phlox]]);
      // the ringed giant low in the sky
      const gx = 700, gy = 120, gr = 70;
      glow(b, gx, gy, gr * 2.4, dr ? K.amber : K.phlox, 0.35);
      cel(b, oval(gx, gy, gr, gr), { base: dr ? K.rust : K.peri2, shade: dr ? K.rust2 : K.periwinkle, deep: dr ? K.night : K.atlantis, light: dr ? K.cream : K.mist }, [-gr * 0.35, gr * 0.2], [gr * 0.08, -gr * 0.06]);
      b.save(); b.clip(oval(gx, gy, gr, gr)); for (let k = -3; k <= 3; k++) { b.globalAlpha = 0.35; line(b, [[gx - gr, gy + k * 16], [gx + gr, gy + k * 16 - 14]], 5, dr ? K.rust2 : K.peri3); } b.globalAlpha = 1; b.restore();
      b.lineWidth = 3; b.strokeStyle = dr ? K.cream : K.mist; b.beginPath(); b.ellipse(gx, gy, gr * 1.8, gr * 0.26, -0.2, Math.PI * 0.05, Math.PI * 0.95, true); b.stroke();
      // soft cloud banks
      const r = rand(5);
      for (let i = 0; i < 26; i++) { const cx = r() * HW, cy = 150 + r() * 120, s = 30 + r() * 60; fill(b, oval(cx, cy, s * 1.8, s * 0.35), dr ? mix(K.rust2, K.amber, r() * 0.5) : mix(K.peri2, K.phlox, r())); }
    };
    const bg = solid((b) => {
      sky(b);
      // forest layers, far → near, each hazier
      const layers: [number, number, number, number][] = [[0, HZ, 60, 26], [0.25, HZ + 2, 90, 18], [0.55, HZ + 4, 140, 12], [0.8, HZ + 6, 200, 9]];
      for (const [d, base, h, n] of layers) {
        for (let i = 0; i < n; i++) tree(b, (i + 0.5) * HW / n + Math.sin(i * 7.3 + d) * 30, base, h * (0.7 + ((i * 37) % 10) / 22), 100 + i + d * 50, lay(d), dr && d > 0.3);
        // mist band at the foot of each layer
        b.globalAlpha = 0.5; vgrad(b, 0, base - 26, HW, 30, [[0, 'rgba(0,0,0,0)'], [1, dr ? K.rust : K.peri2]]); b.globalAlpha = 1;
      }
      // the water mirrors the sky and the forest
      b.save(); b.translate(0, HZ * 2 + 12); b.scale(1, -1); b.drawImage(b.canvas, 0, 0, HW, HZ + 6, 0, 0, HW, HZ + 6); b.restore();
      if (dr) {
        // salt flats where the water was
        vgrad(b, 0, HZ + 6, HW, HH - HZ, [[0, K.sl3], [0.4, K.sl2], [1, K.sl0]]);
        const r = rand(9);
        for (let i = 0; i < 160; i++) { const x = r() * HW, y = HZ + 10 + Math.pow(r(), 1.5) * (HH - HZ); line(b, [[x, y], [x + 10 + r() * 30, y + (r() - 0.5) * 6], [x + 20 + r() * 40, y + (r() - 0.5) * 8]], 1, K.sl1); }
      } else {
        b.globalAlpha = 0.55; vgrad(b, 0, HZ + 6, HW, HH - HZ, [[0, K.at2], [0.5, K.phthalo], [1, K.abyss]]); b.globalAlpha = 1;
        for (let k = 0; k < 40; k++) { const y = HZ + 8 + Math.pow(k / 40, 1.8) * (HH - HZ); line(b, [[((k * 97) % HW) - 40, y], [((k * 97) % HW) + 60 + k * 3, y]], 1, k % 3 ? K.peri2 : K.mist); }
      }
    }, 0.3);
    const mid = solid((m) => {
      for (const [x, y, s] of HOMES) home(m, x, y, s, st);
      // Oru's open pad, front and centre
      cel(m, oval(480, 452, 92, 20), { base: dr ? K.sl2 : K.gr3, shade: dr ? K.sl0 : K.gr1, light: dr ? K.sl4 : K.gr5 }, [0, 4], [-2, -2]);
      if (!dr) for (let k = 0; k < 10; k++) line(m, [[480, 452], [480 + Math.cos(k * 0.63) * 84, 452 + Math.sin(k * 0.63) * 17]], 1, K.gr2);
      // reeds and glowing stalks along the banks
      const r = rand(31);
      for (let i = 0; i < 70; i++) {
        const x = i < 35 ? r() * 260 : 700 + r() * 260, base = HZ + 30 + r() * 60, h = 30 + r() * 70, sway = (r() - 0.5) * 12;
        brush(m, [[x, base], [x + sway * 0.5, base - h * 0.5], [x + sway, base - h]], 2.2, 0.6, dr ? K.sl1 : K.gr1);
        if (!dr && r() > 0.7) { fill(m, oval(x + sway, base - h - 4, 2.5, 6), K.gr2); }
        if (!dr && st !== 'empty' && r() > 0.8) { fill(m, oval(x + sway, base - h, 2, 2), K.tq7); glow(m, x + sway, base - h, 8, K.tq6, 0.4); }
      }
      if (dr) for (const x of [260, 640]) {
        // Halcyon pump rigs
        line(m, [[x - 40, 420], [x, 250]], 5, K.rust2); line(m, [[x + 40, 420], [x, 250]], 5, K.rust2); line(m, [[x - 28, 370], [x + 28, 370]], 3, K.rust2);
        cel(m, poly([[x - 26, 236], [x + 26, 236], [x + 22, 256], [x - 22, 256]]), { base: K.rust, shade: K.rust2, light: K.amber });
        brush(m, [[x, 420], [x + 6, 470], [x + 80, 500]], 7, 7, K.sl0);
      }
      // glowing mushrooms on the near bank
      if (!dr) for (const [x, y, s] of [[90, 470, 18], [118, 486, 12], [860, 462, 20], [834, 482, 13], [470, 500, 10]] as const) {
        brush(m, [[x, y + s], [x + 1, y]], s * 0.25, s * 0.18, K.mist);
        cel(m, smooth([[x - s, y], [x - s * 0.6, y - s * 0.6], [x, y - s * 0.75], [x + s * 0.6, y - s * 0.6], [x + s, y]], true, 0.5), { base: st === 'empty' ? K.vb2 : K.pk3, shade: K.pk1, light: K.pk5 });
        if (st !== 'empty') glow(m, x, y - s * 0.3, s * 3, K.pink, 0.3);
      }
    }, 0.2);
    const fg = solid((f) => {
      leaves(f, -10, HH + 30, 170, 11, 4, K.void, dr ? K.sl0 : K.gr0);
      leaves(f, HW + 10, HH + 30, 180, 11, 5, K.void, dr ? K.sl0 : K.gr0);
      vines(f, 0, HW, -10, [40, 160], 12, 17, { stem: K.void, leaf: dr ? K.sl0 : K.gr0, pod: dr ? undefined : K.tq6 });
      crystals(f, 900, HH + 4, 70, 3, [K.void, K.pk0, K.pk2, K.pink]);
      // a hanging silhouette bough across the top
      brush(f, [[-20, 18], [180, 34], [360, 22]], 18, 4, K.void);
      brush(f, [[980, 10], [800, 30], [640, 20]], 16, 4, K.void);
    }, 0);
    const rays = overlay((r) => { for (let i = 0; i < 5; i++) shaft(r, 520 + i * 60, -20, 380 + i * 120, HZ + 40, 6, 40 + i * 8, dr ? K.amber : K.phlox, 0.08); });
    // the front lip of Oru's pad (drawn over his robe hem), with lilies
    const lip = solid((l) => {
      l.save(); l.beginPath(); l.rect(0, 448, HW, 60); l.clip();
      cel(l, oval(480, 452, 92, 20), { base: dr ? K.sl2 : K.gr3, shade: dr ? K.sl0 : K.gr1, light: dr ? K.sl4 : K.gr5 }, [0, 4], [-2, -2]);
      l.restore();
      if (!dr) for (const [x, y] of [[412, 458], [552, 462], [470, 468]] as const) { fill(l, oval(x, y, 9, 4), K.pk3); fill(l, oval(x, y - 2, 5, 3), K.pk5); fill(l, oval(x, y - 3, 2, 1.5), K.cream); }
    }, 0);
    return { bg, mid, fg, rays, lip };
  }

  return {
    hd: true, p, cam: { x: 0, y: 0, z: 1 },
    draw(g: Ctx, t: number) {
      const st = p.state;
      let L = cache.get(st);
      if (!L) { L = bake(st); cache.set(st, L); }
      const dr = st === 'drained';
      g.drawImage(L.bg, 0, 0);
      if (!dr) drawTwinkles(g, tw, t);
      // ripples drift across the mirror
      if (!dr) for (let k = 0; k < 9; k++) { const y = HZ + 20 + k * 22 + Math.sin(t * 0.6 + k) * 3, x = ((t * 14 + k * 173) % (HW + 200)) - 100; g.fillStyle = k % 2 ? K.peri2 : K.mist; g.globalAlpha = 0.35; g.fillRect(Math.round(x), Math.round(y), 40 + k * 6, 2); }
      g.globalAlpha = 1;
      g.drawImage(L.rays, Math.round(Math.sin(t * 0.2) * 5), 0);
      g.drawImage(L.mid, 0, 0);
      // seed-ships rising out of the canopy
      if (st === 'thriving') for (let i = 0; i < 6; i++) { const k = (t * 0.04 + i * 0.17) % 1; g.globalAlpha = Math.min(1, (1 - k) * 3); g.drawImage(seed, Math.round(80 + i * 150 + k * 40), Math.round(HZ - 20 - k * 300)); g.globalAlpha = 1; halo(g, 80 + i * 150 + k * 40 + 10, HZ - 14 - k * 300, 10, K.tq6, 0.1, 2); }
      // lantern flicker
      if (st !== 'empty' && !dr) for (const [x, y, s] of HOMES) halo(g, x + s * 0.74, y - s * 0.6, 8 + Math.sin(t * 3 + x) * 2, K.tq6, 0.12, 2);
      // Oru on the near pad with the wisp light
      if (p.oru && !dr && st !== 'empty') {
        if (!oru) oru = person('oru', 0.72, { mood: 'warm' }).cv;
        const ch = Math.round(oru.height * 0.8), ox = Math.round(480 - oru.width / 2), oy = Math.round(458 - ch + Math.sin(t * 1.1));
        // reflection first, then Oru, then the pad's front lip over the hem
        g.save(); g.globalAlpha = 0.22; g.translate(ox, 458 * 2 - oy + 10); g.scale(1, -1); g.drawImage(oru, 0, 0, oru.width, ch, 0, 0, oru.width, ch); g.restore();
        g.drawImage(oru, 0, 0, oru.width, ch, ox, oy, oru.width, ch);
        g.drawImage(L.lip, 0, 0);
        halo(g, 480 + 40, oy + 120, 26 + Math.sin(t * 2) * 3, K.tq6, 0.1, 3);
      }
      spores(g, t, 12, dr ? 30 : 110, [0, 60, HW, 440], dr ? [K.amber, K.cream] : [K.tq6, K.tq7, K.pk5, K.mist]);
      g.drawImage(L.fg, Math.round(Math.sin(t * 0.25) * 5), Math.round(Math.sin(t * 0.9) * 1.5));
      vignette(g, 0.55);
    },
  };
}

export type { Pt };
