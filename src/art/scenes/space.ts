import { H, W, bayer, ellipse, glow, line, mix, px, rect, type Ctx } from '../../engine/paint';
import { rng } from '../../engine/rng';
import type { Scene } from '../../engine/stage';
import { cam, type Cam } from '../../engine/tween';
import { burst, motes, withCam } from '../fx';
import { C, R } from '../palette';
import { drawPlanet, type PlanetKind, type PlanetState } from '../planets';
import { Starfield, bakeGalaxy, bakeNebula, drawMeteors, drawWarp } from '../sky';
import { drawShip, drawStation, type ShipKind } from '../ships';

// ---------------------------------------------------------------------------
// Shared: the Lattice, the satellite ring every civilisation depends on.
// ---------------------------------------------------------------------------

export type LatticeState = 'normal' | 'web' | 'cage' | 'vanta' | 'dark' | 'none';

const LATTICE_COLORS: Record<LatticeState, [string, string]> = {
  normal: [C.cyan, '#36a8c8'],
  web: [C.cyanHi, C.pinkHi],
  cage: [C.red, '#a01832'],
  vanta: [C.pink, '#a8326e'],
  dark: ['#45528f', '#2a3566'],
  none: ['#000', '#000'],
};

/** Draws half the ring (back or front) so the planet can sit between them. */
function lattice(g: Ctx, cx: number, cy: number, rx: number, ry: number, t: number, state: LatticeState, half: 'back' | 'front') {
  if (state === 'none') return;
  const [node, link] = LATTICE_COLORS[state];
  const n = state === 'cage' ? 22 : 14;
  const pts: [number, number, boolean][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + t * (state === 'dark' ? 0.01 : 0.06);
    const front = Math.sin(a) > 0;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, front]);
  }
  for (let i = 0; i < n; i++) {
    const [x0, y0, f0] = pts[i], [x1, y1, f1] = pts[(i + 1) % n];
    if ((half === 'front') !== (f0 && f1)) continue;
    if (state !== 'dark') line(g, x0, y0, x1, y1, half === 'back' ? mix(link, C.ink, 0.5) : link, 2, Math.floor(t * 6));
    if (state === 'web' || state === 'cage') {
      const [x2, y2] = pts[(i + 3) % n];
      if (half === 'front' && f0) line(g, x0, y0, x2, y2, mix(link, C.ink, 0.4), 3, Math.floor(t * 4));
    }
  }
  for (const [x, y, f] of pts) {
    if ((half === 'front') !== f) continue;
    const blink = state !== 'dark' && Math.sin(t * 3 + x) > 0.7;
    px(g, x, y, half === 'back' ? mix(node, C.ink, 0.4) : blink ? C.white : node);
    if (half === 'front') { px(g, x - 1, y, mix(node, C.ink, 0.5)); px(g, x + 1, y, mix(node, C.ink, 0.5)); }
  }
}

function ringedPlanet(g: Ctx, x: number, y: number, t: number) {
  glow(g, x, y, 4, 16, '#6a2a1a', 0.5);
  ellipse(g, x, y, 6, 6, (nx, ny, px_, py_) => R.warm[Math.max(1, Math.min(5, Math.round(3.6 - nx * 1.5 - ny * 1.2 + bayer(px_, py_) - 0.5)))]);
  for (let a = 0; a < Math.PI * 2; a += 0.05) {
    const rx = x + Math.cos(a) * 15, ry = y + Math.sin(a) * 4 - Math.cos(a) * 3;
    if (Math.sin(a) < 0 && Math.hypot(rx - x, ry - y) < 6) continue;
    px(g, rx, ry, Math.sin(a * 3 + t) > 0.5 ? C.amber : '#ff8a3a');
  }
}

// ---------------------------------------------------------------------------
// 1. Galaxy: the opening shot.
// ---------------------------------------------------------------------------

export function galaxyScene() {
  const neb = bakeNebula({ seed: 101, ramp: R.nebula, coverage: 0.42, mask: (x, y) => Math.max(0, 1.2 - Math.abs((x - 0.85) * 1.4 + (y - 0.2)) * 1.6) + Math.max(0, 0.9 - Math.hypot(x - 0.15, y - 0.95) * 2.2) });
  const gal = bakeGalaxy(5, 74, 30);
  const stars = new Starfield(17, 220, W + 80, H + 40);
  const c = cam(0, 0, 1);
  const scene: Scene & { cam: Cam } = {
    cam: c,
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40 - c.x * 0.2, -20 - c.y * 0.2);
        stars.draw(g, t, c.x * 0.5, c.y * 0.5);
        ringedPlanet(g, 36, 30, t);
        // Galaxy with a slow pulsing core glow
        glow(g, W / 2 + 6, H / 2, 6, 28 + Math.sin(t) * 2, '#e07ac8', 0.35);
        g.drawImage(gal, Math.round(W / 2 + 6 - gal.width / 2), Math.round(H / 2 - gal.height / 2));
        glow(g, W / 2 + 6, H / 2, 0, 5, C.white, 0.9);
        drawMeteors(g, t, 9, 4);
        // Drifting asteroid cluster, bottom right
        const r = rng(4);
        for (let i = 0; i < 9; i++) {
          const ax = 270 + r() * 50 + Math.sin(t * 0.2 + i) * 2, ay = 130 + r() * 45, s = 2 + r() * 5;
          ellipse(g, ax, ay, s, s * 0.8, (nx, ny, x, y) => R.slate[Math.max(0, Math.min(5, Math.round(3.4 - nx * 1.6 - ny * 1.6 + bayer(x, y) - 0.5)))]);
        }
      });
    },
  };
  return scene;
}

// ---------------------------------------------------------------------------
// 2. Terra + the Lattice.
// ---------------------------------------------------------------------------

export interface OrbitParams { lattice: LatticeState; traffic: boolean; alarm: boolean; flash: number; strikeAt: number | null; lunaGone: boolean }

export function orbitScene(params: Partial<OrbitParams> = {}) {
  const p: OrbitParams = { lattice: 'normal', traffic: true, alarm: false, flash: 0, strikeAt: null, lunaGone: false, ...params };
  const neb = bakeNebula({ seed: 202, ramp: R.slate, coverage: 0.4, mask: (x, y) => Math.max(0, 1 - Math.hypot(x - 0.85, y - 0.75) * 1.7) + Math.max(0, 0.6 - Math.hypot(x - 0.1, y - 0.1) * 2) });
  const stars = new Starfield(23, 160, W + 80, H + 40);
  const c = cam(0, 0, 1);
  const scene: Scene & { cam: Cam; p: OrbitParams } = {
    cam: c, p,
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40, -20);
        stars.draw(g, t, c.x * 0.4, 0);
        const px0 = 120, py0 = 96, pr = 46;
        lattice(g, px0, py0, pr * 1.75, pr * 0.42, t, p.lattice, 'back');
        drawPlanet(g, px0, py0, { kind: 'terra', r: pr, spin: t * 0.012 });
        lattice(g, px0, py0, pr * 1.75, pr * 0.42, t, p.lattice, 'front');
        // Luna
        const lx = 228, ly = 46;
        if (!p.lunaGone) drawPlanet(g, lx, ly, { kind: 'luna', r: 9, spin: t * 0.01 });
        else { for (let i = 0; i < 30; i++) { const r = rng(i); px(g, lx + (r() - 0.5) * 30, ly + (r() - 0.5) * 18, r() > 0.5 ? '#45528f' : '#c86a40'); } }
        drawStation(g, 236, 112, t, { alert: p.alarm });
        if (p.traffic) {
          const ships: [ShipKind, number, number, number][] = [['concord', 0.6, 30, 1], ['halcyon', 0.35, 150, -1], ['vanta', 0.9, 70, 1], ['concord', 0.45, 162, 1]];
          ships.forEach(([k, sp, y, dir], i) => {
            const span = W + 60;
            const x = dir > 0 ? ((t * 14 * sp + i * 90) % span) - 30 : W + 30 - ((t * 14 * sp + i * 70) % span);
            drawShip(g, k, x, y + Math.sin(t + i) * 2, t, dir);
          });
        }
        if (p.strikeAt !== null) burst(g, lx, ly, t - p.strikeAt, 3, 1.4, R.alert);
      });
    },
  };
  return scene;
}

// ---------------------------------------------------------------------------
// 3. A world close-up (intro montage, strike, future).
// ---------------------------------------------------------------------------

const WORLD_THEME: Record<PlanetKind, { ramp: readonly string[]; seed: number }> = {
  mire: { ramp: ['#0a1c1e', '#12322e', '#1e5a4a', '#2f8a5e', '#6ab890', '#b8e8c8'], seed: 31 },
  vanta: { ramp: R.nebulaPink, seed: 32 },
  foundry: { ramp: ['#1e0f12', '#3a1e1a', '#6e3424', '#a85a34', '#d8904a', '#f8c890'], seed: 33 },
  terra: { ramp: R.slate, seed: 34 },
  europa: { ramp: R.slate, seed: 35 },
  gas: { ramp: R.nebula, seed: 36 },
  luna: { ramp: R.slate, seed: 37 },
};

export interface WorldParams { state: PlanetState; strikeAt: number | null; ships: ShipKind | null; drift: number }

export function worldScene(kind: PlanetKind, params: Partial<WorldParams> = {}) {
  const p: WorldParams = { state: 'normal', strikeAt: null, ships: null, drift: 1, ...params };
  const th = WORLD_THEME[kind];
  const neb = bakeNebula({ seed: th.seed, ramp: th.ramp, coverage: 0.36, mask: (x, y) => Math.max(0, 1.1 - Math.hypot(x - 0.25, y - 0.4) * 1.8) });
  const stars = new Starfield(th.seed + 5, 150, W + 80, H + 40);
  const c = cam(0, 0, 1);
  const scene: Scene & { cam: Cam; p: WorldParams } = {
    cam: c, p,
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40 + Math.sin(t * 0.05) * 6, -20);
        stars.draw(g, t, t * 2 * p.drift, 0);
        const x = 210, y = 92;
        drawPlanet(g, x, y, { kind, state: p.state, r: 58, spin: t * 0.01 });
        if (p.ships) for (let i = 0; i < 6; i++) {
          const k = (t * 0.08 + i / 6) % 1;
          drawShip(g, p.ships, 150 + k * 40 - i * 12, 150 - k * 150 + i * 6, t, p.ships === 'mirrow' ? -1 : 1);
        }
        if (p.strikeAt !== null) {
          const age = t - p.strikeAt;
          if (age > -0.6 && age < 0) for (let i = 0; i < 3; i++) line(g, 20 + i * 30, 0, x - 10 + i * 8, y - 20, i === 1 ? C.white : C.red);
          burst(g, x - 8, y - 18, age, 7, 2, R.alert);
          burst(g, x + 14, y + 6, age - 0.35, 8, 1.4, R.warm);
        }
      });
    },
  };
  return scene;
}

// ---------------------------------------------------------------------------
// 4. Europa orbit: the unknown fleet (scenario 1).
// ---------------------------------------------------------------------------

export interface EuropaParams { fleet: number; mode: 'arrive' | 'welcome' | 'intercept' | 'hold' | 'vanta'; eventAt: number }

export function europaScene() {
  const p: EuropaParams = { fleet: 0, mode: 'arrive', eventAt: 0 };
  const neb = bakeNebula({ seed: 404, ramp: R.slate, coverage: 0.4, mask: (x, y) => Math.max(0, 1 - Math.hypot(x - 0.2, y - 0.25) * 1.9) });
  const stars = new Starfield(41, 140, W + 80, H + 40);
  const c = cam(0, 0, 1);
  const pods = Array.from({ length: 11 }, (_, i) => { const r = rng(i + 50); return { ox: r() * 70, oy: r() * 50, ph: r() * 6 }; });
  const scene: Scene & { cam: Cam; p: EuropaParams } = {
    cam: c, p,
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40, -20);
        stars.draw(g, t, c.x * 0.3, 0);
        // Jupiter, huge, top right
        drawPlanet(g, 292, 34, { kind: 'gas', r: 70, spin: t * 0.004, light: [-0.9, 0.2, 0.3] });
        // Europa: the curved horizon at the bottom (like the station reference)
        drawPlanet(g, 120, 250, { kind: 'europa', r: 110, spin: 0.2, light: [-0.4, -0.9, 0.3] });
        drawStation(g, 168, 74, t, { alert: p.mode === 'intercept' });
        const age = t - p.eventAt;
        pods.forEach((pod, i) => {
          if (p.mode === 'intercept' && i === 4 && age > 1.2) return; // one pod lost
          const bx = -60 + p.fleet * 150 + pod.ox, by = 40 + pod.oy + Math.sin(t * 0.8 + pod.ph) * 2;
          let x = bx, y = by;
          if (p.mode === 'welcome') { x = bx + Math.min(1, age * 0.15) * (200 - bx - i * 3) * 0.6; y = by + Math.min(1, age * 0.15) * (82 - by) * 0.6; }
          if (p.mode === 'hold' || p.mode === 'vanta') { x = bx - Math.min(1, age * 0.1) * 20; }
          drawShip(g, 'mirrow', x, y, t, 1);
          if (p.mode === 'welcome' && age > 1 && i % 3 === 0) line(g, x + 10, y + 3, 196, 82, mix(C.cyan, C.ink, 0.5), 2, Math.floor(t * 8));
        });
        if (p.mode === 'intercept') {
          for (let i = 0; i < 3; i++) drawShip(g, 'concord', 230 - Math.min(1, age * 0.4) * 60 + i * 10, 60 + i * 12, t, -1);
          if (age > 0.8 && age < 1.3) line(g, 172, 66, 60 + p.fleet * 150 + pods[4].ox, 44 + pods[4].oy, C.cyanHi);
          burst(g, -50 + p.fleet * 150 + pods[4].ox, 44 + pods[4].oy, age - 1.2, 5, 0.8, R.frog);
          if (age > 1.2) motes(g, t, 8, 20, [-60 + p.fleet * 150 + pods[4].ox - 20, 30 + pods[4].oy, 50, 30], ['#a8f0a0', '#5ec87a']);
        }
        if (p.mode === 'vanta') for (let i = 0; i < 4; i++) drawShip(g, 'vanta', W + 10 - Math.min(1, age * 0.3) * 130 + i * 14, 30 + i * 10, t, -1);
      });
    },
  };
  return scene;
}

// ---------------------------------------------------------------------------
// 5. The thousand-year jump.
// ---------------------------------------------------------------------------

export function timeJumpScene() {
  const stars = new Starfield(99, 200);
  const p = { speed: 0, kinds: ['terra', 'mire', 'vanta', 'foundry'] as PlanetKind[], states: ['normal', 'normal', 'normal', 'normal'] as PlanetState[] };
  const scene: Scene & { p: typeof p } = {
    p,
    draw(g, t) {
      rect(g, 0, 0, W, H, C.void);
      stars.draw(g, t, 0, 0, p.speed * 6);
      drawWarp(g, t, 0.5 + p.speed * 3, 3, t % 2 > 1 ? C.pinkHi : C.cyanHi);
      // Planets flicker through their futures as centuries pass
      const i = Math.floor(t * (1 + p.speed * 6)) % p.kinds.length;
      const st = (Math.floor(t * 3) % 2 === 0) ? 'normal' : p.states[i];
      drawPlanet(g, W / 2, H / 2, { kind: p.kinds[i], state: st, r: 22 + Math.sin(t * 4) * 2, spin: t * 0.5 });
      glow(g, W / 2, H / 2, 24, 40, C.cyanHi, 0.25 * p.speed);
    },
  };
  return scene;
}

// ---------------------------------------------------------------------------
// 6. The future: the whole system, 1,000 years later.
// ---------------------------------------------------------------------------

export interface FutureParams {
  lattice: LatticeState;
  mire: PlanetState;
  vanta: PlanetState;
  foundry: PlanetState;
  traffic: ShipKind[];
  lunaGone: boolean;
}

export function futureScene(fp: FutureParams) {
  const warm = fp.foundry === 'scar' || fp.lattice === 'cage';
  const neb = bakeNebula({ seed: 707, ramp: warm ? R.nebulaPink : R.nebula, coverage: 0.42, mask: (x, y) => Math.max(0, 1 - Math.abs(y - 0.5 - (x - 0.5) * 0.6) * 2.4) });
  const stars = new Starfield(77, 200, W + 80, H + 40);
  const c = cam(0, 0, 1);
  const scene: Scene & { cam: Cam } = {
    cam: c,
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40 + Math.sin(t * 0.03) * 8, -20);
        stars.draw(g, t, t * 1.5, 0);
        // Distant worlds along the diagonal
        drawPlanet(g, 262, 40, { kind: 'vanta', state: fp.vanta, r: 16, spin: t * 0.02 });
        drawPlanet(g, 214, 118, { kind: 'foundry', state: fp.foundry, r: 13, spin: t * 0.02 });
        drawPlanet(g, 292, 132, { kind: 'mire', state: fp.mire, r: 22, spin: t * 0.015 });
        // Terra and its Lattice in front
        lattice(g, 92, 84, 64, 16, t, fp.lattice, 'back');
        drawPlanet(g, 92, 84, { kind: 'terra', r: 34, spin: t * 0.01 });
        lattice(g, 92, 84, 64, 16, t, fp.lattice, 'front');
        if (!fp.lunaGone) drawPlanet(g, 160, 34, { kind: 'luna', r: 6, spin: t * 0.01 });
        fp.traffic.forEach((k, i) => {
          const sp = 0.4 + (i % 3) * 0.2;
          const x = ((t * 12 * sp + i * 57) % (W + 40)) - 20;
          drawShip(g, k, x, 150 - (i * 23) % 120 - x * 0.15, t, 1);
        });
      });
    },
  };
  return scene;
}
