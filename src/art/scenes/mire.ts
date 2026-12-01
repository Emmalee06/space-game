import { Buf, H, W, bayer, canvas, ctx2d, ellipse, glow, line, mix, poly, px, ramp, rect } from '../../engine/paint';

const mixMemo = new Map<string, string>();
/** mix() is called per pixel per frame here; memoise it. */
function mixCache(a: string, b: string, t: number) {
  const k = a + b + t;
  let v = mixMemo.get(k);
  if (!v) { v = mix(a, b, t); mixMemo.set(k, v); }
  return v;
}
import { rng } from '../../engine/rng';
import type { Scene } from '../../engine/stage';
import { motes } from '../fx';
import { C, R } from '../palette';
import { drawPlanet } from '../planets';
import { Starfield } from '../sky';
import { drawShip } from '../ships';

/**
 * Mire: home of the Mirrow. A dusk swamp under a ringed sky, lily-pad homes,
 * bioluminescent spires, and a water surface that mirrors everything.
 * States: 'normal' | 'thriving' (seed-ships rising) | 'drained' (salt flats,
 * Halcyon pump rigs) | 'empty' (the Mirrow left).
 */
export type MireState = 'normal' | 'thriving' | 'drained' | 'empty';
const HORIZON = 104;

export function mireScene(state: MireState = 'normal') {
  const p = { state, oru: true };
  const drained = state === 'drained';
  const stars = new Starfield(61, 90, W, HORIZON);
  const r = rng(616);

  // Sky + far spires (baked)
  const back = canvas(W, HORIZON);
  const bg = ctx2d(back);
  const skyRamp = drained ? ['#1e1418', '#3a2228', '#5a3034', '#8a4038', '#c86a40'] : ['#0d0b1e', '#1f1a4a', '#3a2a78', '#2f6a6e', '#5ec8a0'];
  for (let y = 0; y < HORIZON; y++) for (let x = 0; x < W; x++) px(bg, x, y, ramp(skyRamp, (y / HORIZON) ** 1.6 * 0.95, x, y, 0.6));
  const spires: { x: number; h: number; w: number; cap: number }[] = [];
  for (let i = 0; i < 9; i++) spires.push({ x: 10 + i * 36 + r() * 16, h: 30 + r() * 50, w: 2 + r() * 3, cap: 6 + r() * 8 });

  const waterBuf = new Buf(W, H - HORIZON);
  const waterCanvas = canvas(W, H - HORIZON);
  const waterCtx = waterCanvas.getContext('2d')!;

  const scene: Scene & { p: typeof p } = {
    p,
    draw(g, t) {
      g.drawImage(back, 0, 0);
      stars.draw(g, t, 0, 0);
      // A ringed giant rising over the swamp
      drawPlanet(g, 238, 44, { kind: 'gas', r: 30, spin: t * 0.005, light: [-0.8, 0.3, 0.4] });
      for (let a = 0; a < Math.PI * 2; a += 0.02) {
        const x = 238 + Math.cos(a) * 52, y = 44 + Math.sin(a) * 7 - Math.cos(a) * 6;
        if (Math.sin(a) < 0 && Math.hypot(x - 238, y - 44) < 30) continue;
        px(g, x, y, bayer(Math.round(x), Math.round(y)) > 0.5 ? '#f8e0b0' : '#9a5038');
      }
      // Far spires: tall stalks with glowing caps
      for (const s of spires) {
        const col = drained ? '#2a1a20' : '#12322e';
        rect(g, s.x, HORIZON - s.h, s.w, s.h, col);
        ellipse(g, s.x + s.w / 2, HORIZON - s.h, s.cap, s.cap * 0.45, (nx, ny, x, y) => (ny > 0.3 ? null : drained ? '#3a2228' : ramp(['#12322e', '#1e5a4a', '#2f8a5e'], 0.6 - ny - nx * 0.3, x, y)));
        if (!drained) for (let k = 0; k < 4; k++) if (Math.sin(t * 1.5 + s.x + k) > 0.2) px(g, s.x + s.w / 2 + (k - 1.5) * s.cap * 0.4, HORIZON - s.h + 1, state === 'thriving' ? C.cyanHi : '#a8f0a0');
      }
      // Water (or salt): written into an ImageData buffer, then blitted once.
      const wb = waterBuf;
      for (let y = HORIZON; y < H; y++) {
        const depth = (y - HORIZON) / (H - HORIZON);
        for (let x = 0; x < W; x++) {
          let c: string;
          if (drained) c = ramp(R.salt, 0.55 - depth * 0.35 + (Math.abs(Math.sin(x * 0.3 + y * 0.9) * Math.cos(x * 0.11)) < 0.06 ? -0.3 : 0), x, y, 0.6);
          else {
            // Mirror the sky with a ripple offset
            const ry = HORIZON - (y - HORIZON) * 1.4 - 1;
            const rx = x + Math.round(Math.sin(y * 0.6 + t * 1.6) * (1 + depth * 2));
            const src = ry >= 0 ? ramp(skyRamp, (ry / HORIZON) ** 1.6 * 0.95, rx, Math.round(ry), 0.6) : skyRamp[0];
            c = (y + Math.floor(t * 4)) % 9 === 0 && bayer(x, y) > 0.6 ? mixCache(src, C.white, 0.2) : mixCache(src, '#07060f', Math.round((0.25 + depth * 0.35) * 10) / 10);
          }
          wb.set(x, y - HORIZON, c);
        }
      }
      waterCtx.putImageData(wb.data, 0, 0);
      g.drawImage(waterCanvas, 0, HORIZON);
      // Reflection of the giant
      if (!drained) for (let i = 0; i < 30; i++) { const yy = HORIZON + 10 + i * 1.2; px(g, 238 + Math.sin(i + t * 2) * 6 * (i / 30) + (i % 5) * 3 - 6, yy, '#9a5038'); }
      // Lily-pad homes
      const pads: [number, number, number][] = [[54, 128, 22], [150, 118, 16], [214, 136, 26], [104, 150, 18], [286, 122, 14]];
      for (const [x, y, s] of pads) {
        if (drained) {
          ellipse(g, x, y + 2, s, s * 0.22, '#8a8490');
          if (state === 'drained' && s > 20) { // dead hut shell
            ellipse(g, x, y - 3, s * 0.4, s * 0.3, (_nx, ny) => (ny > 0.2 ? null : '#5a5460'));
          }
          continue;
        }
        if (state === 'empty') { ellipse(g, x, y, s, s * 0.22, (_nx, ny, px_, py_) => ramp(R.frog, 0.4 - ny * 0.3, px_, py_)); continue; }
        ellipse(g, x, y, s, s * 0.22, (nx, ny, px_, py_) => ramp(R.frog, 0.55 - ny * 0.4 - nx * 0.15, px_, py_));
        line(g, x, y, x + s * 0.7, y - s * 0.1, '#12322e');
        // dome hut
        ellipse(g, x - 2, y - s * 0.18, s * 0.42, s * 0.36, (nx, ny, px_, py_) => (ny > 0.25 ? null : ramp(['#2e1a52', '#4a2f7e', '#6a3fa0', '#8c5cc8'], 0.6 - nx * 0.4 - ny * 0.3, px_, py_)));
        const wx = x - 2, wy = Math.round(y - s * 0.22);
        rect(g, wx - 1, wy, 3, 3, Math.sin(t * 2 + x) > -0.6 ? C.amber : '#b0502a');
        glow(g, wx, wy + 1, 2, 7, C.amber, 0.25);
        // reflection of window light
        for (let k = 0; k < 4; k++) px(g, wx + Math.sin(t * 3 + k) * 1.5, y + 4 + k * 2, '#b0502a');
      }
      // Halcyon pump rigs when drained
      if (drained) for (const [x, y] of [[120, 98], [250, 92]] as const) {
        rect(g, x - 2, y - 30, 4, 40, '#3a1e1a'); line(g, x - 12, y + 10, x, y - 30, '#6e3424'); line(g, x + 12, y + 10, x, y - 30, '#6e3424');
        rect(g, x - 6, y - 34, 12, 5, '#a85a34');
        if (Math.sin(t * 4 + x) > 0) px(g, x, y - 36, '#ff8a3a');
        for (let k = 0; k < 6; k++) px(g, x + Math.sin(t + k) * 3 + k, y - 40 - k * 3 - (t * 6 % 6), '#5a3034');
      }
      // Seed-ships rising (thriving)
      if (state === 'thriving') for (let i = 0; i < 5; i++) {
        const k = ((t * 0.06 + i * 0.2) % 1);
        drawShip(g, 'mirrow', 40 + i * 60 + k * 20, HORIZON - k * 110, t, 1);
      }
      // Oru on the near pad, with a lantern
      if (p.oru && !drained && state !== 'empty') {
        const ox = 214, oy = 128;
        poly(g, [[ox - 6, oy + 2], [ox - 5, oy - 8], [ox + 5, oy - 8], [ox + 6, oy + 2]], '#4a2f7e');
        ellipse(g, ox, oy - 11, 5, 3, '#2f8a5e');
        ellipse(g, ox - 3, oy - 14, 2, 2, '#5ec87a'); ellipse(g, ox + 3, oy - 14, 2, 2, '#5ec87a');
        px(g, ox - 3, oy - 14, C.amber); px(g, ox + 3, oy - 14, C.amber);
        line(g, ox + 7, oy + 2, ox + 9, oy - 18, '#6e3424');
        glow(g, ox + 9, oy - 20, 0, 8, '#a8f0a0', 0.45);
        px(g, ox + 9, oy - 20, C.white);
      }
      // Reeds in the foreground
      for (let i = 0; i < 26; i++) {
        const rr = rng(i + 3); const x = i < 13 ? rr() * 50 : 270 + rr() * 50, h = 18 + rr() * 30;
        const sway = Math.sin(t * 1.2 + i) * 2;
        line(g, x, H, x + sway, H - h, drained ? '#3a2228' : '#07060f');
        if (rr() > 0.6 && !drained) rect(g, x + sway - 1, H - h - 4, 2, 5, '#0d0b1e');
      }
      // Fireflies
      if (!drained) motes(g, t, 12, state === 'empty' ? 6 : 26, [0, 60, W, 110], state === 'thriving' ? [C.cyanHi, '#a8f0a0', C.white] : ['#a8f0a0', '#5ec87a']);
      else motes(g, t, 13, 12, [0, 40, W, 120], ['#8a4038', '#5a3034']); // dust
    },
  };
  return scene;
}
