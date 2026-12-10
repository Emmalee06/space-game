import { W, H, type Ctx } from '../engine/paint';
import type { Scene } from '../engine/stage';
import { dotLine, drift, ease, halo, letterbox, plates } from './cine';

/**
 * The two openings, painted in plates (art/galaxy.py, art/exterior.py):
 *
 *   galaxyScene    2240: the galaxy turning far off; humanity's colonies
 *                  kindle one by one across its arms, lanes running between them
 *   exteriorScene  the Elysium over the banded giant: engines breathing, the
 *                  rose window, beacons on the spires, shuttles coming and going
 */

interface GalaxyJson { w: number; h: number; parallax: Record<string, number>; colonies: [number, number][]; lanes: [number, number][] }
interface ExteriorJson { w: number; h: number; parallax: Record<string, number>; beacons: [number, number][]; engines: [number, number][]; windows: [number, number][]; rose: [number, number]; lantern: [number, number] }

let galaxyLoad: Promise<{ j: GalaxyJson; img: Record<string, HTMLImageElement> }> | null = null;
export const galaxyArt = () => (galaxyLoad ??= plates<GalaxyJson>('galaxy', 'galaxy.json', ['sky', 'dust', 'world', 'fore']));
let extLoad: Promise<{ j: ExteriorJson; img: Record<string, HTMLImageElement> }> | null = null;
export const exteriorArt = () => (extLoad ??= plates<ExteriorJson>('exterior', 'exterior.json', ['sky', 'giant', 'ship', 'light', 'fore']));

/** A meteor now and then: a short bright streak with a fading tail. */
function meteor(g: Ctx, t: number, seed: number) {
  const period = 7 + (seed % 5);
  const ph = ((t + seed * 1.7) % period) / 1.1;
  if (ph > 1) return;
  const x0 = (seed * 97) % W, y0 = 20 + ((seed * 53) % 80);
  const x = x0 + ph * 90, y = y0 + ph * 34;
  for (let i = 0; i < 9; i++) {
    g.fillStyle = i < 2 ? '#ffffff' : i < 5 ? '#caa9f3' : '#62389c';
    g.fillRect(Math.round(x - i * 2.6), Math.round(y - i), 1, 1);
  }
}

export function galaxyScene() {
  let art: Awaited<ReturnType<typeof galaxyArt>> | null = null;
  void galaxyArt().then((a) => { art = a; });
  const p = { mode: '', eventAt: 0 };
  return {
    p,
    draw(g: Ctx, t: number) {
      g.fillStyle = '#020310'; g.fillRect(0, 0, W, H);
      if (!art) return;
      g.imageSmoothingEnabled = false;
      const { j, img } = art;
      const P = j.parallax;
      const cam = drift(t, j.w - W, 120);
      const at = (k: number) => -Math.round(cam * k);
      const age = t - p.eventAt;
      g.drawImage(img.sky, at(P.sky), 0);
      // humanity's colonies kindling across the arms, lanes reaching between them
      const ox = at(P.sky);
      const lit = (i: number) => ease((age - 0.4 - i * 0.22) / 0.6);
      for (const [a, b] of j.lanes) {
        const k = Math.min(lit(a), lit(b));
        if (k <= 0) continue;
        const [x0, y0] = j.colonies[a], [x1, y1] = j.colonies[b];
        dotLine(g, x0 + ox, y0, x0 + ox + (x1 - x0) * k, y0 + (y1 - y0) * k, '#f6b468', 3, t * 6);
        if (k >= 1) { const u = (t * 0.2 + a * 0.37) % 1; g.fillStyle = '#fff6dc'; g.fillRect(Math.round(x0 + ox + (x1 - x0) * u), Math.round(y0 + (y1 - y0) * u), 1, 1); }
      }
      for (const [i, [x, y]] of j.colonies.entries()) {
        const k = lit(i);
        if (k <= 0) continue;
        const tw = Math.sin(t * 2.2 + i * 1.3) > -0.3;
        halo(g, x + ox, y, 2 + k * 2, '#f6b468', tw ? 6 : 3);
        g.fillStyle = tw ? '#fff6dc' : '#ffe0a0'; g.fillRect(x + ox, y, 1, 1);
      }
      g.drawImage(img.dust, at(P.dust), 0);
      g.drawImage(img.world, at(P.world), 0);
      for (let s = 0; s < 3; s++) meteor(g, t, 3 + s * 11);
      g.drawImage(img.fore, at(P.fore) + Math.round(Math.sin(t * 0.2) * 2), Math.round(Math.cos(t * 0.17) * 2));
      letterbox(g);
    },
  } satisfies Scene & { p: typeof p };
}

export function exteriorScene() {
  let art: Awaited<ReturnType<typeof exteriorArt>> | null = null;
  void exteriorArt().then((a) => { art = a; });
  const p = { mode: '', eventAt: 0 };
  return {
    p,
    draw(g: Ctx, t: number) {
      g.fillStyle = '#020310'; g.fillRect(0, 0, W, H);
      if (!art) return;
      g.imageSmoothingEnabled = false;
      const { j, img } = art;
      const P = j.parallax;
      const cam = drift(t, j.w - W, 130);
      const at = (k: number) => -Math.round(cam * k);
      g.drawImage(img.sky, at(P.sky), 0);
      g.drawImage(img.giant, at(P.giant), 0);
      for (let s = 0; s < 2; s++) meteor(g, t, 5 + s * 17);
      // the ship, heaving gently
      const sx = at(P.ship), sy = Math.round(Math.sin(t * 0.45) * 1.4);
      // engine plumes streaming back from the stern
      for (const [k, [ex, ey]] of j.engines.entries()) {
        const x = ex + sx, y = ey + sy;
        halo(g, x - 6, y, 10 + Math.sin(t * 14 + k) * 1.5, '#55dcc6', 3, 0.5);
        for (let i = 0; i < 16; i++) {
          const ph = (t * 1.8 + i / 16 + k * 0.3) % 1;
          g.fillStyle = ph < 0.2 ? '#dcfff6' : ph < 0.5 ? '#55dcc6' : ph < 0.8 ? '#178c8e' : '#0f6670';
          g.fillRect(Math.round(x - 2 - ph * 46), Math.round(y + Math.sin(i * 2.1 + t * 9) * (1 + ph * 2)), ph < 0.4 ? 2 : 1, 1);
        }
      }
      g.drawImage(img.ship, sx, sy);
      // windows going on and off as the ship wakes
      for (const [i, [x, y]] of j.windows.entries()) if (Math.sin(t * 0.7 + i * 2.3) > 0.8) { g.fillStyle = '#191f4c'; g.fillRect(x + sx, y + sy, 2, 2); }
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.8 + Math.sin(t * 1.2) * 0.12;
      g.drawImage(img.light, sx, sy);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      // the rose window breathing, the beacons on the spires and the mast
      const [rx, ry] = j.rose;
      halo(g, rx + sx, ry + sy, 17 + Math.sin(t * 1.2) * 1.5, '#ff7cc8', 2);
      for (const [i, [bx, by]] of j.beacons.entries()) {
        if (Math.sin(t * 2.4 + i * 2) < 0.5) continue;
        halo(g, bx + sx, by + sy, 4, '#ff7cc8', 5);
        g.fillStyle = '#ffffff'; g.fillRect(bx + sx, by + sy, 1, 1);
        g.fillStyle = '#ffb4e0'; g.fillRect(bx + sx - 1, by + sy, 1, 1); g.fillRect(bx + sx + 1, by + sy, 1, 1); g.fillRect(bx + sx, by + sy - 1, 1, 1); g.fillRect(bx + sx, by + sy + 1, 1, 1);
      }
      // shuttles coming and going
      for (let k = 0; k < 3; k++) {
        const u = (t * 0.045 + k * 0.33) % 1;
        const x = -20 + u * (W + 40), y = 200 - k * 18 - u * 60;
        g.fillStyle = '#7880b8'; g.fillRect(Math.round(x), Math.round(y), 5, 2);
        g.fillStyle = '#c8caea'; g.fillRect(Math.round(x) + 1, Math.round(y), 3, 1);
        g.fillStyle = k === 1 ? '#ff7cc8' : '#55dcc6'; g.fillRect(Math.round(x) - 1, Math.round(y) + 1, 1, 1);
      }
      g.drawImage(img.fore, at(P.fore) + Math.round(Math.sin(t * 0.21) * 2), Math.round(Math.cos(t * 0.16) * 2));
      letterbox(g);
    },
  } satisfies Scene & { p: typeof p };
}
