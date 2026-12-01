import { Buf, H, W, bayer, canvas, ctx2d, ellipse, glow, line, mix, poly, px, ramp, rect } from '../../engine/paint';
import { rng } from '../../engine/rng';
import type { Scene } from '../../engine/stage';
import { motes } from '../fx';
import { C, R } from '../palette';
import { drawPlanet } from '../planets';
import { Starfield } from '../sky';
import { drawShip } from '../ships';

/**
 * Mire: home of the Mirrow. A dusk swamp under a ringed sky, lily-pad homes,
 * bioluminescent spires, and water that mirrors everything.
 * States: 'normal' | 'thriving' | 'drained' | 'empty'.
 */
export type MireState = 'normal' | 'thriving' | 'drained' | 'empty';
const HZ = 156;

const mixMemo = new Map<string, string>();
const mixC = (a: string, b: string, t: number) => { const k = a + b + t; let v = mixMemo.get(k); if (!v) { v = mix(a, b, t); mixMemo.set(k, v); } return v; };

export function mireScene(initial: MireState = 'normal') {
  const p = { state: initial as MireState, oru: true };
  const stars = new Starfield(61, 130, W, HZ);
  const r = rng(616);
  const spires = Array.from({ length: 12 }, (_, i) => ({ x: 10 + i * 40 + r() * 20, h: 40 + r() * 76, w: 2 + r() * 4, cap: 8 + r() * 12, ring: r() > 0.5 }));
  const pads: [number, number, number][] = [[80, 194, 32], [226, 178, 22], [322, 206, 38], [156, 228, 26], [430, 186, 20]];
  const reeds = Array.from({ length: 40 }, (_, i) => { const q = rng(i + 3); return { x: i < 20 ? q() * 80 : 400 + q() * 80, h: 26 + q() * 46, cat: q() > 0.6 }; });
  const waterBuf = new Buf(W, H - HZ);
  const waterCv = canvas(W, H - HZ);
  const waterG = waterCv.getContext('2d')!;
  const skyCache = new Map<string, HTMLCanvasElement>();

  function sky(drained: boolean) {
    const k = drained ? 'd' : 'n';
    let c = skyCache.get(k);
    if (c) return c;
    c = canvas(W, HZ);
    const g = ctx2d(c);
    const sr = drained ? ['#1e1418', '#3a2228', '#5a3034', '#8a4038', '#c86a40'] : ['#0b0f22', '#1f1a4a', '#3a2a78', '#2f6a6e', '#5ec8a0'];
    for (let y = 0; y < HZ; y++) for (let x = 0; x < W; x++) px(g, x, y, ramp(sr, (y / HZ) ** 1.6 * 0.95, x, y, 0.6));
    skyCache.set(k, c);
    return c;
  }

  const scene: Scene & { p: typeof p } = {
    p,
    draw(g, t) {
      const st = p.state, drained = st === 'drained';
      const skyRamp = drained ? ['#1e1418', '#3a2228', '#5a3034', '#8a4038', '#c86a40'] : ['#0b0f22', '#1f1a4a', '#3a2a78', '#2f6a6e', '#5ec8a0'];
      g.drawImage(sky(drained), 0, 0);
      stars.draw(g, t, 0, 0);
      // The ringed giant rising over the swamp
      drawPlanet(g, 356, 64, { kind: 'gas', r: 44, spin: t * 0.004, light: [-0.8, 0.3, 0.4] });
      for (let a = 0; a < Math.PI * 2; a += 0.012) {
        const x = 356 + Math.cos(a) * 78, y = 64 + Math.sin(a) * 10 - Math.cos(a) * 9;
        if (Math.sin(a) < 0 && Math.hypot(x - 356, y - 64) < 44) continue;
        px(g, x, y, bayer(Math.round(x), Math.round(y)) > 0.5 ? '#f8e0b0' : '#9a5038');
      }
      // Far spires: tall stalks with glowing caps
      for (const s of spires) {
        const col = drained ? '#2a1a20' : '#0f2a28';
        rect(g, s.x, HZ - s.h, s.w, s.h, col);
        rect(g, s.x, HZ - s.h, 1, s.h, drained ? '#3a2228' : '#1e5040');
        ellipse(g, s.x + s.w / 2, HZ - s.h, s.cap, s.cap * 0.42, (nx, ny, x, y) => (ny > 0.3 ? null : drained ? '#3a2228' : ramp(['#0f2a28', '#1e5a4a', '#2f8a5e', '#5ec87a'], 0.55 - ny - nx * 0.3, x, y)));
        if (s.ring && !drained) for (let k = 0; k < 3; k++) rect(g, s.x - 1, HZ - s.h * (0.3 + k * 0.2), s.w + 2, 1, '#1e5a4a');
        if (!drained && st !== 'empty') for (let k = 0; k < 5; k++) if (Math.sin(t * 1.5 + s.x + k) > 0.2) px(g, s.x + s.w / 2 + (k - 2) * s.cap * 0.35, HZ - s.h + 1, st === 'thriving' ? C.cyanHi : '#a8f0a0');
      }
      // Water / salt, into a buffer (fast)
      for (let y = HZ; y < H; y++) {
        const depth = (y - HZ) / (H - HZ);
        for (let x = 0; x < W; x++) {
          let c: string;
          if (drained) c = ramp(R.salt, 0.55 - depth * 0.35 + (Math.abs(Math.sin(x * 0.2 + y * 0.6) * Math.cos(x * 0.07)) < 0.05 ? -0.3 : 0), x, y, 0.6);
          else {
            const ry = HZ - (y - HZ) * 1.3 - 1;
            const rx = x + Math.round(Math.sin(y * 0.5 + t * 1.6) * (1 + depth * 3));
            const src = ry >= 0 ? ramp(skyRamp, (ry / HZ) ** 1.6 * 0.95, rx, Math.round(ry), 0.6) : skyRamp[0];
            c = (y + Math.floor(t * 4)) % 11 === 0 && bayer(x, y) > 0.6 ? mixC(src, C.white, 0.2) : mixC(src, '#07060f', Math.round((0.25 + depth * 0.4) * 10) / 10);
          }
          waterBuf.set(x, y - HZ, c);
        }
      }
      waterG.putImageData(waterBuf.data, 0, 0);
      g.drawImage(waterCv, 0, HZ);
      if (!drained) for (let i = 0; i < 44; i++) px(g, 356 + Math.sin(i + t * 2) * 9 * (i / 44) + (i % 5) * 4 - 8, HZ + 14 + i * 1.3, '#9a5038');
      // Lily-pad homes
      for (const [x, y, s] of pads) {
        if (drained) {
          ellipse(g, x, y + 2, s, s * 0.2, '#8a8490');
          if (s > 25) ellipse(g, x, y - 4, s * 0.4, s * 0.3, (_nx, ny) => (ny > 0.2 ? null : '#5a5460'));
          continue;
        }
        ellipse(g, x, y, s, s * 0.22, (nx, ny, px_, py_) => ramp(R.frog, (st === 'empty' ? 0.35 : 0.58) - ny * 0.4 - nx * 0.15, px_, py_));
        line(g, x, y, x + s * 0.7, y - s * 0.1, '#12322e');
        for (let k = 0; k < 6; k++) px(g, x - s * 0.6 + k * s * 0.22, y + 1, '#1e5a4a');
        if (st === 'empty') continue;
        ellipse(g, x - 3, y - s * 0.18, s * 0.42, s * 0.36, (nx, ny, px_, py_) => (ny > 0.25 ? null : ramp(['#2e1a52', '#4a2f7e', '#6a3fa0', '#8c5cc8', '#b48ae6'], 0.62 - nx * 0.4 - ny * 0.3, px_, py_)));
        // woven roof lines
        for (let k = -2; k <= 2; k++) line(g, x - 3 + k * s * 0.1, y - s * 0.5, x - 3 + k * s * 0.17, y - s * 0.12, '#2e1a52');
        const wx = x - 3, wy = Math.round(y - s * 0.24);
        rect(g, wx - 1, wy, 4, 4, Math.sin(t * 2 + x) > -0.6 ? C.amber : '#b0502a');
        glow(g, wx + 1, wy + 2, 2, 10, C.amber, 0.22);
        for (let k = 0; k < 5; k++) px(g, wx + Math.sin(t * 3 + k) * 2, y + 5 + k * 2, '#b0502a');
      }
      // Halcyon pump rigs when drained
      if (drained) for (const [x, y] of [[170, 150], [380, 140]] as const) {
        rect(g, x - 3, y - 44, 6, 60, '#3a1e1a'); line(g, x - 18, y + 16, x, y - 44, '#6e3424'); line(g, x + 18, y + 16, x, y - 44, '#6e3424');
        rect(g, x - 9, y - 50, 18, 7, '#a85a34'); rect(g, x - 9, y - 50, 18, 1, '#d8904a');
        if (Math.sin(t * 4 + x) > 0) px(g, x, y - 52, '#ff8a3a');
        for (let k = 0; k < 8; k++) px(g, x + Math.sin(t + k) * 4 + k, y - 56 - k * 4 - ((t * 6) % 6), '#5a3034');
      }
      // Seed-ships rising (thriving)
      if (st === 'thriving') for (let i = 0; i < 6; i++) { const k = (t * 0.05 + i * 0.17) % 1; drawShip(g, 'mirrow', 50 + i * 70 + k * 30, HZ - k * 160, t, 1); }
      // Oru on the near pad, lantern raised
      if (p.oru && !drained && st !== 'empty') {
        const ox = 322, oy = 194;
        poly(g, [[ox - 9, oy + 3], [ox - 7, oy - 12], [ox + 7, oy - 12], [ox + 9, oy + 3]], '#4a2f7e');
        line(g, ox - 7, oy - 12, ox - 9, oy + 3, '#8c5cc8');
        ellipse(g, ox, oy - 16, 8, 4.5, (nx, ny, x, y) => ramp(R.frog, 0.6 - nx * 0.3 - ny * 0.3, x, y));
        ellipse(g, ox - 5, oy - 20, 3, 3, '#5ec87a'); ellipse(g, ox + 5, oy - 20, 3, 3, '#5ec87a');
        px(g, ox - 5, oy - 20, C.amber); px(g, ox + 5, oy - 20, C.amber);
        line(g, ox + 11, oy + 3, ox + 14, oy - 28, '#6e3424');
        glow(g, ox + 14, oy - 31, 0, 12, '#a8f0a0', 0.45);
        ellipse(g, ox + 14, oy - 31, 2, 2, C.white);
      }
      // Reeds
      for (let i = 0; i < reeds.length; i++) {
        const rd = reeds[i], sway = Math.sin(t * 1.2 + i) * 2;
        line(g, rd.x, H, rd.x + sway, H - rd.h, drained ? '#3a2228' : '#07060f');
        if (rd.cat && !drained) rect(g, rd.x + sway - 1, H - rd.h - 6, 3, 7, '#0d0b1e');
      }
      if (!drained) motes(g, t, 12, st === 'empty' ? 8 : 40, [0, 80, W, 170], st === 'thriving' ? [C.cyanHi, '#a8f0a0', C.white] : ['#a8f0a0', '#5ec87a']);
      else motes(g, t, 13, 18, [0, 60, W, 180], ['#8a4038', '#5a3034']);
    },
  };
  return scene;
}
