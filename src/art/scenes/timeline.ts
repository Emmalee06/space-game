import { H, W, bayer, canvas, ctx2d, ellipse, glow, line, mix, poly, px, ramp, rect } from '../../engine/paint';
import { rng } from '../../engine/rng';
import type { Scene } from '../../engine/stage';
import { cam, type Cam } from '../../engine/tween';
import { burst, motes, withCam } from '../fx';
import { C, R } from '../palette';
import { drawPlanet, type PlanetKind } from '../planets';
import { Starfield, bakeGalaxy, bakeNebula } from '../sky';
import { drawBigStation, drawSela, drawShip, type ShipKind } from '../ships';

type Cs = Scene & { cam: Cam; p: { mode: string; at: number } };

// ---------------------------------------------------------------------------
// The Elysium from outside
// ---------------------------------------------------------------------------

export function shipExterior(): Cs {
  const neb = bakeNebula({ seed: 303, ramp: R.deep, coverage: 0.5, mask: (x, y) => Math.max(0, 1.1 - Math.abs(y - 0.4 - (x - 0.5) * -0.5) * 2.2) });
  const gal = bakeGalaxy(8, 60, 20);
  const stars = new Starfield(5, 260, W + 80, H + 40);
  const c = cam();
  const p = { mode: 'idle', at: 0 };
  return {
    cam: c, p,
    draw(g, t) {
      withCam(g, c, (g) => {
        g.drawImage(neb, -40, -20);
        stars.draw(g, t, t * 2, 0);
        g.drawImage(gal, 340, 30);
        drawPlanet(g, 70, 300, { kind: 'terra', r: 120, spin: t * 0.004, light: [-0.3, -0.9, 0.3] });
        for (let i = 0; i < 13; i++) drawSela(g, 380 + (i % 5) * 16 + Math.sin(t * 0.5 + i) * 2, 160 + Math.floor(i / 5) * 14, t + i, i === 6);
        drawBigStation(g, 220, 110, t, false);
        // Cryo-pod windows glow in sequence: the delegates waking
        for (let i = 0; i < 5; i++) if (Math.sin(t * 1.4 - i * 0.6) > 0) glow(g, 196 + i * 12, 150, 0, 3, [C.amber, C.cyan, '#a8f0a0', '#b896d8', C.pink][i], 0.9);
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Branch A: the city of two peoples (2250 and 2550)
// ---------------------------------------------------------------------------

function bakeSkyline(seed: number, occupied: boolean) {
  const cv = canvas(W, H);
  const g = ctx2d(cv);
  const r = rng(seed);
  for (let layer = 0; layer < 2; layer++) {
    let x = -10;
    while (x < W) {
      const w = 18 + r() * 34, h = (layer ? 60 : 90) + r() * (layer ? 60 : 80);
      const top = 210 - h + layer * 20;
      const col = layer ? (occupied ? '#1e0610' : '#141a38') : occupied ? '#0e0a10' : '#0b0f22';
      rect(g, x, top, w, H - top, col);
      if (r() > 0.6) { rect(g, x + w / 2 - 1, top - 12, 2, 12, col); px(g, x + w / 2, top - 13, C.red); }
      for (let wy = top + 6; wy < 205; wy += 7) for (let wx = x + 3; wx < x + w - 3; wx += 5) {
        if (r() > (occupied ? 0.85 : 0.55)) rect(g, wx, wy, 2, 3, occupied ? (r() > 0.5 ? '#ff8a3a' : '#5a0f26') : r() > 0.8 ? C.cyanHi : C.amber);
      }
      x += w + 2;
    }
  }
  return cv;
}

export function cityScene(): Cs {
  const sky = canvas(W, H);
  const sg = ctx2d(sky);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px(sg, x, y, ramp(R.deep, 0.05 + (y / H) * 0.55, x, y));
  const skyRed = canvas(W, H);
  const rg = ctx2d(skyRed);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px(rg, x, y, ramp(R.alert, 0.05 + (y / H) * 0.7, x, y));
  const city = bakeSkyline(12, false);
  const ruined = bakeSkyline(12, true);
  const stars = new Starfield(31, 160, W, 150);
  const c = cam();
  const p = { mode: 'protest', at: 0 };
  const crowd = Array.from({ length: 34 }, (_, i) => { const r = rng(i + 400); return { x: r() * W, sela: r() > 0.55, sp: (r() - 0.5) * 10, h: 9 + r() * 4, sign: r() > 0.6 }; });
  return {
    cam: c, p,
    draw(g, t) {
      const occ = p.mode === 'occupied';
      const age = t - p.at;
      withCam(g, c, (g) => {
        g.drawImage(occ ? skyRed : sky, 0, 0);
        if (!occ) stars.draw(g, t, 0, 0);
        // The Moon, with the Sela settlement on it
        ellipse(g, 400, 54, 30, 30, (nx, ny, x, y) => ramp(occ ? R.ash : R.slate, 0.6 - nx * 0.3 - ny * 0.35, x, y));
        if (!occ) for (let i = 0; i < 6; i++) ellipse(g, 384 + i * 6, 66 + Math.abs(i - 2.5), 2, 1.5, C.cyanHi);
        // Sela stations circling like lanterns, or warships
        for (let i = 0; i < 7; i++) {
          const a = t * 0.05 + i * 0.9;
          const x = 240 + Math.cos(a) * 220, y = 50 + Math.sin(a) * 26;
          if (occ) {
            poly(g, [[x - 26, y], [x - 6, y - 7], [x + 22, y - 3], [x + 26, y + 2], [x - 6, y + 6]], '#1a1030');
            line(g, x - 22, y, x + 20, y, '#a01832'); glow(g, x + 22, y, 0, 5, C.red, 0.7);
          } else { glow(g, x, y, 1, 9, '#e0ccf2', 0.4); ellipse(g, x, y, 4, 3, '#b896d8'); px(g, x, y, C.white); }
        }
        g.drawImage(occ ? ruined : city, 0, 0);
        // Street
        rect(g, 0, 214, W, H - 214, occ ? '#1e0610' : '#0d0b1e');
        rect(g, 0, 214, W, 1, occ ? '#a01832' : '#2c2766');
        // Mode-specific foreground
        if (p.mode === 'protest' || p.mode === 'control' || p.mode === 'equal') {
          // The Sela quarter on the right: domes
          for (let i = 0; i < 3; i++) ellipse(g, 330 + i * 46, 214, 24, 22, (nx, ny, x, y) => (ny > 0 ? null : ramp(['#2e1a52', '#6a5ab8', '#b896d8', '#e0ccf2'], 0.6 - nx * 0.3 - ny * 0.3, x, y)));
          // The border line, and the dome that crossed it
          if (p.mode === 'protest') { for (let y = 160; y < 262; y += 4) rect(g, 300, y, 2, 2, C.amber); ellipse(g, 292, 214, 16, 14, (nx, ny, x, y) => (ny > 0 ? null : ramp(['#2e1a52', '#6a5ab8', '#b896d8'], 0.6 - nx * 0.3 - ny * 0.3, x, y))); }
          if (p.mode === 'control') for (let x = 296; x < W; x += 6) { const k = 0.6 + Math.sin(t * 6 + x) * 0.4; line(g, x, 150, x, 214, bayer(x, Math.floor(t * 10)) < k ? C.red : '#5a0f26'); }
          if (p.mode === 'equal') for (let i = 0; i < 20; i++) { const x = 20 + i * 23, y = 150 + Math.sin(i + t * 2) * 4; line(g, x, 140, x, y, '#4a4a8e'); glow(g, x, y, 0, 4, i % 2 ? C.amber : '#e0ccf2', 0.8); }
        }
        if (p.mode === 'attack') {
          // The diplomatic centre
          ellipse(g, 300, 214, 60, 48, (nx, ny, x, y) => (ny > 0 ? null : ramp(['#2e1a52', '#6a5ab8', '#b896d8', '#e0ccf2', '#f4eeff'], 0.6 - nx * 0.3 - ny * 0.3, x, y)));
          for (let i = 0; i < 5; i++) rect(g, 266 + i * 16, 190, 3, 24, '#e0ccf2');
          burst(g, 300, 180, age - 1.2, 9, 3, R.warm);
          burst(g, 320, 196, age - 1.6, 4, 2, R.alert);
          if (age > 1.4) for (let i = 0; i < 8; i++) { const k = ((age - 1.4) * 0.2 + i / 8) % 1; ellipse(g, 290 + i * 4 + k * 20, 170 - k * 120, 6 + k * 14, 4 + k * 8, bayer(i, Math.floor(age * 6)) < 1 - k ? '#3a3640' : '#1e1418'); }
        }
        if (occ) {
          // Searchlights and fires
          for (let i = 0; i < 3; i++) { const a = Math.sin(t * 0.6 + i * 2) * 0.5; for (let d = 0; d < 180; d += 2) if (bayer(Math.round(120 + i * 120 + Math.sin(a) * d), d) < 0.18) px(g, 120 + i * 120 + Math.sin(a) * d, 50 + d, '#ffb8b8'); }
          for (const fx of [60, 210, 380]) motes(g, t, fx, 14, [fx - 14, 160, 30, 54], [C.amber, '#ff8a3a', C.red]);
        }
        // The crowd
        for (const m of crowd) {
          const x = ((m.x + t * m.sp) % (W + 20) + W + 20) % (W + 20) - 10;
          const y = 232 + (m.h % 3) * 8;
          if (occ && !m.sela) {
            // Humans in lines, heads down
            rect(g, x - 2, y - m.h + 2, 4, m.h - 2, '#0e0a10'); ellipse(g, x, y - m.h + 2, 2, 2, '#0e0a10');
            if (Math.floor(m.x) % 3 === 0) line(g, x + 3, y - 6, x + 12, y - 6, '#565c4e');
            continue;
          }
          if (m.sela) {
            if (occ) { rect(g, x - 3, y - m.h - 6, 6, m.h + 6, '#1a1030'); px(g, x - 1, y - m.h - 4, C.red); px(g, x + 1, y - m.h - 4, C.red); continue; }
            ellipse(g, x, y - m.h / 2, 5, m.h / 2, '#4a2f7e'); ellipse(g, x, y - m.h - 2, 2.5, 2.5, '#b896d8');
          } else {
            rect(g, x - 2, y - m.h + 3, 4, m.h - 3, p.mode === 'attack' ? '#1a1030' : '#141a38'); ellipse(g, x, y - m.h + 2, 2, 2, '#2c2766');
            if (m.sign && p.mode === 'protest') { line(g, x + 2, y - m.h, x + 2, y - m.h - 10, '#9a94a0'); rect(g, x - 4, y - m.h - 16, 12, 7, '#ece6ea'); rect(g, x - 3, y - m.h - 14, 10, 1, C.red); }
          }
        }
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Branch B: the race for space (2250 and 2550)
// ---------------------------------------------------------------------------

const FACTION = [
  { ship: 'concord' as ShipKind, color: C.cyan },
  { ship: 'vanta' as ShipKind, color: C.pink },
  { ship: 'halcyon' as ShipKind, color: C.amber },
  { ship: 'drift' as ShipKind, color: '#a8f0a0' },
];
const WORLDS: { x: number; y: number; kind: PlanetKind; r: number; owner: number }[] = [
  { x: 70, y: 70, kind: 'luna', r: 12, owner: 0 }, { x: 170, y: 190, kind: 'foundry', r: 16, owner: 2 }, { x: 250, y: 60, kind: 'europa', r: 14, owner: 1 },
  { x: 330, y: 160, kind: 'mire', r: 18, owner: 3 }, { x: 420, y: 80, kind: 'titan', r: 13, owner: 1 }, { x: 410, y: 220, kind: 'vanta', r: 12, owner: 0 }, { x: 90, y: 200, kind: 'gas', r: 20, owner: 2 },
];

export function raceScene(): Cs {
  const neb = bakeNebula({ seed: 515, ramp: R.deep, coverage: 0.46, mask: (x, y) => Math.max(0, 1.2 - Math.abs(y - 0.55 - (x - 0.5) * 0.4) * 2) });
  const nebRed = bakeNebula({ seed: 515, ramp: R.nebulaPink, coverage: 0.5, mask: (x, y) => Math.max(0, 1.2 - Math.abs(y - 0.55 - (x - 0.5) * 0.4) * 2) });
  const stars = new Starfield(88, 260, W + 80, H + 40);
  const c = cam();
  const p = { mode: 'race', at: 0 };
  return {
    cam: c, p,
    draw(g, t) {
      const m = p.mode, age = t - p.at;
      const dom = m === 'dominion' || m === 'coalition' || m === 'compete';
      withCam(g, c, (g) => {
        g.drawImage(dom ? nebRed : neb, -40 + Math.sin(t * 0.02) * 6, -20);
        stars.draw(g, t, t, 0);
        // Borders between regions (cooperation)
        if (m === 'cooperate' || m === 'alliance' || m === 'bases') for (let i = 0; i < 5; i++) for (let y = 0; y < H; y += 5) px(g, 100 + i * 80 + Math.sin(y * 0.03 + i) * 16, y, mix(FACTION[i % 4].color, '#07060f', 0.5));
        // Trade lanes
        if (m === 'cooperate' || m === 'alliance') for (let i = 0; i < WORLDS.length - 1; i++) { const a = WORLDS[i], b = WORLDS[i + 1]; line(g, a.x, a.y, b.x, b.y, '#2c2766', 3, Math.floor(t * 6)); }
        WORLDS.forEach((w, i) => {
          drawPlanet(g, w.x, w.y, { kind: w.kind, r: w.r, spin: t * 0.01 + i * 0.1, state: dom && i % 3 === 0 ? 'scar' : 'normal' });
          let owner = w.owner;
          if (m === 'compete') owner = age > i * 0.6 ? 1 : w.owner;
          if (m === 'dominion' || m === 'coalition') owner = 1;
          if (m === 'race' && age < 0.8 + i * 0.5) return;
          const col = FACTION[owner].color;
          line(g, w.x, w.y - w.r, w.x, w.y - w.r - 12, '#d4d4e6');
          rect(g, w.x + 1, w.y - w.r - 12, 7, 4, col);
          if (m === 'bases' && (i === 1 || i === 4 || i === 6)) { rect(g, w.x - 4, w.y + w.r - 2, 8, 4, '#2a2a3a'); if (Math.floor(t * 3) % 2) px(g, w.x, w.y + w.r - 3, C.red); glow(g, w.x, w.y, w.r, w.r + 8, C.red, 0.25); }
        });
        // Ships
        if (m === 'race' || m === 'compete') for (let i = 0; i < 12; i++) {
          const f = FACTION[i % 4], wd = WORLDS[i % WORLDS.length];
          const k = ((t * 0.12 + i * 0.13) % 1);
          const x = -20 + (wd.x + 20) * k, y = 135 + (wd.y - 135) * k + Math.sin(i) * 10;
          drawShip(g, f.ship, x, y, t, 1);
          if (m === 'compete' && i % 3 === 0 && Math.sin(t * 2 + i) > 0.8) line(g, x + 10, y, x + 40, y - 10, C.red);
        }
        if (m === 'cooperate' || m === 'alliance') for (let i = 0; i < 6; i++) { const a = WORLDS[i], b = WORLDS[i + 1]; const k = (t * 0.08 + i * 0.2) % 1; drawShip(g, FACTION[i % 4].ship, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, t, b.x > a.x ? 1 : -1); }
        if (m === 'dominion' || m === 'coalition') {
          for (let i = 0; i < 5; i++) drawShip(g, 'vanta', 200 + i * 30 + Math.sin(t + i) * 3, 120 + (i % 2) * 20, t, 1);
          const r = rng(4); for (let i = 0; i < 30; i++) px(g, r() * W, r() * H, r() > 0.5 ? '#565c4e' : '#8a4038');
        }
        if (m === 'coalition') for (let i = 0; i < 9; i++) { const f = FACTION[[0, 2, 3][i % 3]]; drawShip(g, f.ship, -30 + Math.min(1, age * 0.2) * 110 + (i % 3) * 14, 60 + i * 18, t, 1); }
        if (m === 'compete' || m === 'dominion') burst(g, 330, 160, (age % 3) - 0.5, 3, 1.2, R.alert);
      });
    },
  };
}
