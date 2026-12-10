import { W, H, type Ctx } from '../engine/paint';
import { ditherPattern, type Scene } from '../engine/stage';
import { data, image } from './assets';

/**
 * 2240, high orbit (art/orbit.py): Earth below, the ring station and the
 * dockyard on the orbit line, and the Sela fleet coming out of the nebula,
 * living ships like lanterns. One plate, three beats, each told differently:
 *
 *   approach  the fleet glides out of the dark and holds at the border;
 *             every beacon on the stations blinks amber
 *   accept    the dock opens: teal guide beams, the ships stream in one by
 *             one, lantern-pods drift down to the ring, flares go up
 *   reject    defence cutters slide out into a picket line, the beacons go
 *             red, and the fleet turns away into the nebula, lights dimming
 *
 * `p.mode` and `p.eventAt` as in the other cinematic scenes.
 */

interface Frame { name: string; x: number; y: number; w: number; h: number }
interface OrbitJson { w: number; h: number; beacons: [number, number][]; dock: [number, number]; frames: Frame[] }
interface Art { sky: HTMLImageElement; earth: HTMLImageElement; station: HTMLImageElement; light: HTMLImageElement; ships: HTMLImageElement; j: OrbitJson; f: Map<string, Frame> }

let loading: Promise<Art> | null = null;
function orbitArt(): Promise<Art> {
  loading ??= (async () => {
    const j = await data<OrbitJson>('scenes/orbit/orbit.json');
    const [sky, earth, station, light, ships] = await Promise.all(['sky', 'earth', 'station', 'light', 'ships'].map((n) => image(`scenes/orbit/${n}.png`)));
    return { sky, earth, station, light, ships, j, f: new Map(j.frames.map((f) => [f.name, f])) };
  })();
  return loading;
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const BEACON: Record<string, string> = { approach: '#f6b468', accept: '#55dcc6', reject: '#ff5fb4' };

// The fleet holding at the border (art pixels in the 520-wide plate): size 0 big … 2 small.
const FLEET = [
  { x: 96, y: 74, s: 0 }, { x: 150, y: 128, s: 0 }, { x: 52, y: 150, s: 0 },
  { x: 168, y: 62, s: 1 }, { x: 34, y: 96, s: 1 }, { x: 112, y: 182, s: 1 }, { x: 196, y: 168, s: 1 },
  { x: 18, y: 54, s: 2 }, { x: 136, y: 34, s: 2 }, { x: 70, y: 214, s: 2 }, { x: 206, y: 104, s: 2 }, { x: 10, y: 196, s: 2 }, { x: 178, y: 214, s: 2 },
];

export function orbitScene() {
  let art: Art | null = null;
  void orbitArt().then((a) => { art = a; });
  const p = { mode: 'approach', eventAt: 0 };

  const sprite = (g: Ctx, name: string, x: number, y: number, flip = false) => {
    const f = art!.f.get(name);
    if (!f) return;
    const dx = Math.round(x - f.w / 2), dy = Math.round(y - f.h / 2);
    if (flip) {
      g.save(); g.translate(Math.round(x) * 2, 0); g.scale(-1, 1);
      g.drawImage(art!.ships, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h);
      g.restore();
    } else g.drawImage(art!.ships, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h);
  };

  /** A soft dithered glow (the ships' light, flares, beacons). */
  const halo = (g: Ctx, x: number, y: number, r: number, c: string, lvl: number) => {
    g.fillStyle = ditherPattern(g, lvl, c);
    g.beginPath(); g.ellipse(Math.round(x), Math.round(y), r, r * 0.8, 0, 0, Math.PI * 2); g.fill();
  };

  return {
    p,
    draw(g: Ctx, t: number) {
      g.fillStyle = '#020310'; g.fillRect(0, 0, W, H);
      if (!art) return;
      g.imageSmoothingEnabled = false;
      const a = art, age = t - p.eventAt;
      const span = a.j.w - W;
      const cam = Math.round(span / 2 + Math.sin(t * 0.08) * (span / 2 - 2));
      g.drawImage(a.sky, -Math.round(cam * 0.4), 0);
      g.drawImage(a.earth, -Math.round(cam * 0.8), 0);
      g.drawImage(a.station, -cam, 0);
      const [dkx, dky] = a.j.dock;
      const dock = { x: dkx - cam, y: dky };

      // the beacons: amber on alert, teal to welcome, red to warn
      const bc = BEACON[p.mode] ?? BEACON.approach;
      const rate = p.mode === 'reject' ? 5 : 2.2;
      for (const [i, [bx, by]] of a.j.beacons.entries()) {
        if (Math.sin(t * rate - i * 0.7) < 0.2) continue;
        halo(g, bx - cam, by, 4, bc, 4);
        g.fillStyle = bc; g.fillRect(bx - cam, by, 1, 1);
        g.fillStyle = '#ffffff'; g.fillRect(bx - cam, by - 1, 1, 1);
      }

      // the defence picket, sliding out into a line between the stations and the fleet
      if (p.mode === 'reject') {
        const n = 7;
        const pts: [number, number][] = [];
        for (let i = 0; i < n; i++) {
          const k = ease((age - 0.4 - i * 0.22) / 1.6);
          if (k <= 0) continue;
          const tx = 222 - Math.abs(i - 3) * 6, ty = 40 + i * 30;
          const x = tx + (1 - k) * 140 - cam, y = ty + (1 - k) * 30 + Math.sin(t * 1.3 + i) * 1.5;
          pts.push([x, y]);
          sprite(g, `picket_${Math.floor(t * 8 + i) % 2}`, x, y);
        }
        // the line they hold
        if (age > 2 && pts.length > 1) {
          g.fillStyle = ditherPattern(g, Math.sin(t * 6) > 0 ? 6 : 4, '#ff5fb4');
          for (let i = 0; i < pts.length - 1; i++) {
            const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
            const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
            for (let s = 6; s < steps - 6; s += 2) g.fillRect(Math.round(x0 - 7 + ((x1 - x0) * s) / steps), Math.round(y0 + ((y1 - y0) * s) / steps), 1, 1);
          }
        }
      }

      // the fleet
      for (const [i, f] of FLEET.entries()) {
        let x = f.x, y = f.y + Math.sin(t * 0.6 + i) * 2, alpha = 1, flip = false;
        let size = f.s;
        if (p.mode === 'approach') {
          const k = ease((age - i * 0.12) / 6);
          x -= (1 - k) * 170; y -= (1 - k) * 70; alpha = Math.min(1, 0.2 + k * 1.2);
        } else if (p.mode === 'accept') {
          // one by one they leave the border and glide to the dock, getting smaller as they go in
          const k = ease((age - 0.8 - i * 0.55) / 4.2);
          const cx = (x + dock.x + cam) / 2 + 10, cy = Math.min(y, dock.y) - 40;
          const u = 1 - k;
          x = u * u * x + 2 * u * k * cx + k * k * (dock.x + cam);
          y = u * u * y + 2 * u * k * cy + k * k * dock.y;
          if (k > 0.55) size = Math.min(2, size + 1);
          if (k > 0.85) size = 2;
          alpha = k >= 1 ? 0 : 1 - Math.max(0, (k - 0.9) * 10);
        } else if (p.mode === 'reject') {
          // they wait, then turn and go back into the dark
          const k = ease((age - 2.6 - i * 0.18) / 5);
          flip = age > 2.4 + i * 0.18;
          x -= k * 230; y -= k * 90; alpha = 1 - k * 0.95;
        }
        if (alpha <= 0.02) continue;
        const sx = x - cam;
        g.globalAlpha = alpha * (0.7 + Math.sin(t * 2 + i) * 0.15);
        halo(g, sx + (flip ? -4 : 4), y, [16, 11, 7][size], p.mode === 'reject' && flip ? '#842070' : '#ff7cc8', 3);
        g.globalAlpha = alpha;
        sprite(g, `sela${size}_${Math.floor(t * 4 + i) % 3}`, sx, y, flip);
        g.globalAlpha = 1;
        // docking: a teal guide beam from the dock to each ship on its way in
        if (p.mode === 'accept' && alpha > 0.1 && x - cam < dock.x - 6 && age > 0.8 + i * 0.55) {
          g.fillStyle = ditherPattern(g, 8, '#55dcc6');
          const steps = Math.ceil(Math.hypot(dock.x - sx, dock.y - y));
          const off = Math.floor(t * 20) % 4;
          for (let s = off; s < steps; s += 4) g.fillRect(Math.round(sx + ((dock.x - sx) * s) / steps), Math.round(y + ((dock.y - y) * s) / steps), 1, 1);
        }
      }

      // welcome: lantern-pods drifting down to the ring, and flares over the stations
      if (p.mode === 'accept' && age > 2) {
        for (let i = 0; i < 16; i++) {
          const ph = (t * 0.12 + i / 16) % 1;
          const x = dock.x - 60 + ((i * 37) % 120) - ph * 10, y = dock.y - 50 + ph * 70 + Math.sin(t + i) * 2;
          g.globalAlpha = Math.sin(ph * Math.PI);
          halo(g, x, y, 2.5, '#ffb4e0', 6);
          g.fillStyle = '#ffe6f4'; g.fillRect(Math.round(x), Math.round(y), 1, 1);
          g.globalAlpha = 1;
        }
        for (let i = 0; i < 4; i++) {
          const ph = (age * 0.5 + i * 0.27) % 1;
          const fx = 230 + ((i * 53) % 120) - cam, fy = 70 + ((i * 29) % 50) - ph * 10;
          const r = 2 + ph * 9;
          if (ph > 0.75) continue;
          g.globalAlpha = 1 - ph;
          g.fillStyle = i % 2 ? '#55dcc6' : '#f6b468';
          for (let k = 0; k < 8; k++) { const an = (k / 8) * Math.PI * 2; g.fillRect(Math.round(fx + Math.cos(an) * r), Math.round(fy + Math.sin(an) * r * 0.8), 1, 1); }
          g.globalAlpha = 1;
        }
      }

      // the visitors' one message, while they wait at the border: a slow pulse of light
      if (p.mode === 'approach' && age > 5.5) {
        const ph = ((age - 5.5) * 0.4) % 1;
        const r = 8 + ph * 120;
        g.globalAlpha = 1 - ph;
        g.fillStyle = '#ffb4e0';
        const n = Math.round(r * 2.2);
        for (let k = 0; k < n; k++) { const an = (k / n) * Math.PI * 2; g.fillRect(Math.round(96 - cam + Math.cos(an) * r), Math.round(74 + Math.sin(an) * r * 0.7), 1, 1); }
        g.globalAlpha = 1;
      }

      // the stations' and Earth's light
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.8 + Math.sin(t * 1.3) * 0.1;
      g.drawImage(a.light, -cam, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      // a red wash over everything while the line holds
      if (p.mode === 'reject' && age > 0.8 && age < 3.2 && Math.sin(t * 5) > 0.3) { g.fillStyle = ditherPattern(g, 1, '#842070'); g.fillRect(0, 0, W, H); }
      // letterbox
      g.fillStyle = '#05061a'; g.fillRect(0, 0, W, 10); g.fillRect(0, H - 10, W, 10);
    },
  } satisfies Scene & { p: typeof p };
}
