import { H, W, bayer, ellipse, glow, line, mix, px, rect, type Ctx } from '../../engine/paint';
import { rng } from '../../engine/rng';
import type { Scene } from '../../engine/stage';
import { cam, type Cam } from '../../engine/tween';
import { burst, motes, withCam } from '../fx';
import { C, R } from '../palette';
import { drawPlanet, type PlanetState } from '../planets';
import { Starfield, bakeGalaxy, bakeNebula, drawMeteors, drawWarp } from '../sky';
import { drawBigStation, drawShip, drawSela, type ShipKind } from '../ships';

type Cs = Scene & { cam: Cam; p: Record<string, unknown> };

// Shared nebula composition helper: a diagonal river of cloud, like the reference
const river = (slope: number, off: number, width = 2.4) => (x: number, y: number) => Math.max(0, 1.2 - Math.abs((y - off) - (x - 0.5) * slope) * width);

// ---------------------------------------------------------------------------
// Galaxy: title + opening
// ---------------------------------------------------------------------------

export function galaxyScene(): Cs {
  const neb = bakeNebula({ seed: 101, ramp: R.deep, coverage: 0.48, scale: 0.0055, mask: (x, y) => river(-0.9, 0.62, 2)(x, y) + Math.max(0, 0.8 - Math.hypot(x - 0.9, y - 0.15) * 2.4) });
  const gal = bakeGalaxy(5, 110, 44);
  const stars = new Starfield(17, 320, W + 80, H + 40);
  const c = cam();
  return {
    cam: c, p: {},
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40 - c.x * 0.2, -20 - c.y * 0.2);
        stars.draw(g, t, c.x * 0.5, c.y * 0.5);
        ringed(g, 54, 46, t);
        glow(g, W / 2 + 10, H / 2 - 6, 8, 44 + Math.sin(t) * 2, '#e07ac8', 0.3);
        g.drawImage(gal, Math.round(W / 2 + 10 - gal.width / 2), Math.round(H / 2 - 6 - gal.height / 2));
        glow(g, W / 2 + 10, H / 2 - 6, 0, 7, C.white, 0.9);
        drawMeteors(g, t, 9, 5);
        asteroids(g, 400, 200, 70, 60, t, 4);
      });
    },
  };
}

function ringed(g: Ctx, x: number, y: number, t: number) {
  glow(g, x, y, 6, 22, '#6a2a1a', 0.45);
  ellipse(g, x, y, 9, 9, (nx, ny, px_, py_) => R.warm[Math.max(1, Math.min(5, Math.round(3.6 - nx * 1.6 - ny * 1.3 + bayer(px_, py_) - 0.5)))]);
  for (let a = 0; a < Math.PI * 2; a += 0.03) {
    const rx = x + Math.cos(a) * 22, ry = y + Math.sin(a) * 6 - Math.cos(a) * 4;
    if (Math.sin(a) < 0 && Math.hypot(rx - x, ry - y) < 9) continue;
    px(g, rx, ry, Math.sin(a * 3 + t) > 0.4 ? C.amber : '#ff8a3a');
  }
}

export function asteroids(g: Ctx, x0: number, y0: number, w: number, h: number, t: number, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < 12; i++) {
    const ax = x0 + r() * w + Math.sin(t * 0.2 + i) * 2, ay = y0 + r() * h, s = 2 + r() * 6;
    ellipse(g, ax, ay, s, s * 0.8, (nx, ny, x, y) => R.slate[Math.max(0, Math.min(5, Math.round(3.4 - nx * 1.8 - ny * 1.8 + bayer(x, y) - 0.5)))]);
  }
}

// ---------------------------------------------------------------------------
// Era 1: Europa
// ---------------------------------------------------------------------------

export function europaScene(): Cs {
  const neb = bakeNebula({ seed: 404, ramp: R.deep, coverage: 0.45, mask: river(0.7, 0.35) });
  const stars = new Starfield(41, 220, W + 80, H + 40);
  const c = cam();
  const p = { fleet: 0, mode: 'arrive', eventAt: 0 };
  const pods = Array.from({ length: 13 }, (_, i) => { const r = rng(i + 50); return { ox: r() * 110, oy: r() * 70, ph: r() * 6, s: r() > 0.7 }; });
  return {
    cam: c, p,
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40, -20);
        stars.draw(g, t, c.x * 0.3, 0);
        drawPlanet(g, 420, 54, { kind: 'gas', r: 96, spin: t * 0.003, light: [-0.9, 0.2, 0.3] });
        drawPlanet(g, 170, 390, { kind: 'europa', r: 170, spin: 0.2, light: [-0.4, -0.9, 0.3] });
        drawBigStation(g, 236, 96, t, p.mode === 'intercept');
        const age = t - p.eventAt;
        pods.forEach((pod, i) => {
          if (p.mode === 'intercept' && i === 4 && age > 1.2) return;
          let x = -110 + p.fleet * 230 + pod.ox, y = 54 + pod.oy + Math.sin(t * 0.8 + pod.ph) * 2;
          if (p.mode === 'welcome') { const k = Math.min(1, age * 0.12); x += (290 - x) * k * 0.5; y += (118 - y) * k * 0.5; }
          if (p.mode === 'drift') x += age * 12;
          drawSela(g, x, y, t + pod.ph, pod.s);
          if (p.mode === 'welcome' && age > 1 && i % 3 === 0) line(g, x + 10, y + 3, 270, 112, mix(C.cyan, C.ink, 0.5), 2, Math.floor(t * 8));
        });
        if (p.mode === 'intercept') {
          for (let i = 0; i < 4; i++) drawShip(g, i % 2 ? 'vanta' : 'concord', 330 - Math.min(1, age * 0.4) * 90 + i * 14, 70 + i * 16, t, -1);
          const tx = -110 + p.fleet * 230 + pods[4].ox, ty = 56 + pods[4].oy;
          if (age > 0.8 && age < 1.3) line(g, 250, 90, tx, ty, C.cyanHi);
          burst(g, tx, ty, age - 1.2, 5, 1, R.frog);
          if (age > 1.2) motes(g, t, 8, 30, [tx - 30, ty - 10, 70, 40], ['#a8f0a0', '#5ec87a']);
        }
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Era 2: the Lattice (Terra, the ring, the big station)
// ---------------------------------------------------------------------------

export function orbitScene(): Cs {
  const neb = bakeNebula({ seed: 202, ramp: R.deep, coverage: 0.5, mask: river(-0.8, 0.7) });
  const stars = new Starfield(23, 240, W + 80, H + 40);
  const c = cam();
  const p = { lattice: 'kite' as string, color: C.cyan, strikeAt: null as number | null, lunaGone: false };
  return {
    cam: c, p,
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40 - c.x * 0.3, -20);
        stars.draw(g, t, c.x * 0.5, 0);
        const px0 = 150, py0 = 160, pr = 74;
        ring(g, px0, py0, pr * 1.6, pr * 0.36, t, p.lattice, p.color, 'back');
        drawPlanet(g, px0, py0, { kind: 'terra', r: pr, spin: t * 0.008 });
        ring(g, px0, py0, pr * 1.6, pr * 0.36, t, p.lattice, p.color, 'front');
        if (!p.lunaGone) drawPlanet(g, 330, 210, { kind: 'luna', r: 18, spin: t * 0.006 });
        drawBigStation(g, 300, 40, t, false);
        const ships: [ShipKind, number, number, number][] = [['concord', 0.6, 30, 1], ['halcyon', 0.35, 240, -1], ['vanta', 0.9, 122, 1]];
        ships.forEach(([k, sp, y, dir], i) => {
          const span = W + 60;
          const x = dir > 0 ? ((t * 16 * sp + i * 120) % span) - 30 : W + 30 - ((t * 16 * sp + i * 90) % span);
          drawShip(g, k, x, y, t, dir);
        });
        if (p.strikeAt !== null) burst(g, 330, 210, t - p.strikeAt, 3, 2, R.alert);
      });
    },
  };
}

function ring(g: Ctx, cx: number, cy: number, rx: number, ry: number, t: number, state: string, color: string, half: 'back' | 'front') {
  const n = 22;
  const link = state === 'dark' ? '#2a3566' : mix(color, C.ink, 0.35);
  const pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + t * (state === 'dark' ? 0.004 : 0.04); return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, Math.sin(a) > 0] as const; });
  for (let i = 0; i < n; i++) {
    const [x0, y0, f0] = pts[i], [x1, y1, f1] = pts[(i + 1) % n];
    if ((half === 'front') !== (f0 && f1)) continue;
    if (state !== 'dark') line(g, x0, y0, x1, y1, half === 'back' ? mix(link, C.ink, 0.5) : link, 2, Math.floor(t * 6));
    if (state === 'web' && half === 'front' && f0) { const [x2, y2] = pts[(i + 5) % n]; line(g, x0, y0, x2, y2, mix(C.pinkHi, C.ink, 0.5), 3); }
  }
  for (const [x, y, f] of pts) {
    if ((half === 'front') !== f) continue;
    const c = state === 'dark' ? '#45528f' : Math.sin(t * 3 + x) > 0.7 ? C.white : color;
    px(g, x, y, half === 'back' ? mix(c, C.ink, 0.45) : c);
    if (half === 'front') { px(g, x - 1, y, mix(c, C.ink, 0.5)); px(g, x + 1, y, mix(c, C.ink, 0.5)); px(g, x, y - 1, mix(c, C.ink, 0.6)); }
  }
}

// ---------------------------------------------------------------------------
// Era 4: the launch from the Foundry
// ---------------------------------------------------------------------------

export function launchScene(): Cs {
  const neb = bakeNebula({ seed: 33, ramp: ['#0e0a14', '#1e1020', '#3a1a2a', '#6e3424', '#a85a34', '#d8904a', '#f8c890'], coverage: 0.4, mask: (x, y) => Math.max(0, 1.1 - Math.hypot(x - 0.2, y - 0.3) * 1.9) });
  const stars = new Starfield(38, 200, W + 80, H + 40);
  const c = cam();
  const p = { mode: 'launch', eventAt: 0, state: 'normal' as PlanetState };
  return {
    cam: c, p,
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40, -20);
        stars.draw(g, t, t * 2, 0);
        const fx = 330, fy = 150;
        drawPlanet(g, fx, fy, { kind: 'foundry', state: p.state, r: 88, spin: t * 0.006 });
        drawPlanet(g, 70, 60, { kind: 'luna', r: 16, spin: t * 0.01 });
        const age = t - p.eventAt;
        if (p.mode === 'launch' || p.mode === 'luna' || p.mode === 'quiet' || p.mode === 'dark') {
          // The missile: from the Foundry towards Luna
          const k = p.mode === 'launch' ? Math.min(0.55, (t % 30) / 30) : Math.min(1, 0.55 + age / 6);
          const turn = p.mode === 'quiet' ? Math.min(1, age / 4) : 0;
          const mx = fx - 60 - k * 190, my = fy - 50 - k * 50 + turn * 60;
          if (!(p.mode === 'luna' && age > 2.6) && !(p.mode === 'dark' && age > 3)) {
            for (let i = 0; i < 24; i++) px(g, mx + i * 1.2, my + i * 0.35 - turn * i * 0.4, i < 2 ? C.white : i < 8 ? C.red : '#5a0f26');
            glow(g, mx, my, 0, 4, C.red, 0.6);
          }
          if (p.mode === 'luna') burst(g, 70, 60, age - 2.6, 3, 2.2, R.alert);
        }
        if (p.mode === 'strike') {
          if (age < 0.6) for (let i = 0; i < 4; i++) line(g, i * 40, 0, fx - 30 + i * 12, fy - 40, i === 1 ? C.white : C.red);
          burst(g, fx - 20, fy - 30, age - 0.5, 7, 2.6, R.alert);
          burst(g, fx + 24, fy + 10, age - 0.9, 8, 1.8, R.warm);
        }
        if (p.mode === 'dark' && age > 0.8) {
          // Everything goes dark: dither the scene down
          const k = Math.min(0.85, (age - 0.8) / 2);
          g.fillStyle = C.void;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (bayer(x, y) < k) g.fillRect(x, y, 1, 1);
        }
      });
    },
  };
}

// ---------------------------------------------------------------------------
// The thousand years
// ---------------------------------------------------------------------------

export function timeJumpScene() {
  const stars = new Starfield(99, 260);
  const p = { speed: 0, states: ['normal', 'normal', 'normal', 'normal'] as PlanetState[] };
  const kinds = ['terra', 'mire', 'vanta', 'foundry'] as const;
  const scene: Scene & { p: typeof p } = {
    p,
    draw(g, t) {
      rect(g, 0, 0, W, H, C.void);
      stars.draw(g, t, 0, 0, p.speed * 6);
      drawWarp(g, t, 0.5 + p.speed * 3, 3, t % 2 > 1 ? C.pinkHi : C.cyanHi);
      const i = Math.floor(t * (1 + p.speed * 6)) % kinds.length;
      const st = Math.floor(t * 3) % 2 === 0 ? 'normal' : p.states[i];
      drawPlanet(g, W / 2, H / 2 - 20, { kind: kinds[i], state: st, r: 30 + Math.sin(t * 4) * 2, spin: t * 0.5 });
      glow(g, W / 2, H / 2 - 20, 32, 54, C.cyanHi, 0.25 * p.speed);
    },
  };
  return scene;
}

// ---------------------------------------------------------------------------
// Year 3300: the system after a thousand years
// ---------------------------------------------------------------------------

export interface FutureLook { sky: string; skyColor: string; mire: PlanetState; foundry: PlanetState; vanta: PlanetState; lunaGone: boolean; traffic: ShipKind[]; sela: boolean }

export function futureScene(fl: FutureLook): Cs {
  const warm = fl.foundry === 'scar';
  const neb = bakeNebula({ seed: 707, ramp: warm ? R.nebulaPink : R.deep, coverage: 0.48, mask: river(0.6, 0.5) });
  const stars = new Starfield(77, 280, W + 80, H + 40);
  const c = cam();
  return {
    cam: c, p: {},
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40 + Math.sin(t * 0.03) * 8, -20);
        stars.draw(g, t, t * 1.5, 0);
        drawPlanet(g, 392, 52, { kind: 'vanta', state: fl.vanta, r: 24, spin: t * 0.02 });
        drawPlanet(g, 320, 176, { kind: 'foundry', state: fl.foundry, r: 19, spin: t * 0.02 });
        drawPlanet(g, 432, 206, { kind: 'mire', state: fl.mire, r: 32, spin: t * 0.015 });
        ring(g, 136, 124, 104, 26, t, fl.sky, fl.skyColor, 'back');
        drawPlanet(g, 136, 124, { kind: 'terra', r: 52, spin: t * 0.01 });
        ring(g, 136, 124, 104, 26, t, fl.sky, fl.skyColor, 'front');
        if (!fl.lunaGone) drawPlanet(g, 240, 46, { kind: 'luna', r: 9, spin: t * 0.01 });
        else for (let i = 0; i < 60; i++) { const r = rng(i); const a = r() * 6.28 + t * 0.02, d = 6 + r() * 16; px(g, 240 + Math.cos(a) * d, 46 + Math.sin(a) * d * 0.5, r() > 0.5 ? '#45528f' : '#c86a40'); }
        fl.traffic.forEach((k, i) => {
          const sp = 0.4 + (i % 3) * 0.2;
          const x = ((t * 14 * sp + i * 71) % (W + 40)) - 20;
          if (k === 'mirrow' && fl.sela) drawSela(g, x, 232 - (i * 37) % 190 - x * 0.12, t + i, i % 2 === 0);
          else drawShip(g, k, x, 232 - (i * 37) % 190 - x * 0.12, t, 1);
        });
      });
    },
  };
}

