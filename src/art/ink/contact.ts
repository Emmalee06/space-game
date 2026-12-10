import { HH, HW, type Ctx } from '../../engine/paint';
import { ditherPattern } from '../../engine/stage';
import { brush, cel, fill, line, oval, poly, rand, render, smooth, sparkle, vgrad, type Pt } from './ink';
import { INK as K, MASTER } from './pal';
import { burst, dots, glow, horizon, lanterns, ring, smoke, vignette, wash } from './moods';
import { craft, drawTwinkles, halo, meteors, paintSky, planetSprite, twinkles } from './space';

/**
 * FIRST CONTACT, painted. Three scenes, each with a mode per beat of the
 * decision tree, so the same place can be shown before and after a choice:
 *
 *   arrivalHD   2240: Earth, the border markers and the visitors' fleet.
 *               approach | accept | reject
 *   cityHD      a human city at night, and what living together did to it.
 *               mixed | overflow | protest | equal | control | flourish |
 *               rebellion | occupied | attack | punish | peace
 *   frontierHD  the worlds humanity raced for, and who holds them.
 *               race | cooperate | compete | divided | fraying
 *               claims | unite | expand          (Outcome 3; p.power = the rising faction)
 *               war | uprising | negotiate | destroy   (Outcome 4; p.power = the empire)
 *
 * Each scene exposes `p` (mode, eventAt) the way the other cinematic scenes
 * do: set p.mode and p.eventAt = stage time to play a beat.
 */

const FACTION_COLS = ['#5ee8f0', '#ff5fb4', '#ffc46a', '#a8f0a0', '#b48ae6'];
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** A visitor vessel: grown, not built. A coral body with branching, glowing tips. */
export function coralShip(scale: number, seed: number, war = false): HTMLCanvasElement {
  return render(130, 70, scale, (g) => {
    const r = rand(seed);
    const body = smooth([[122, 36], [96, 20], [60, 16], [28, 24], [12, 36], [28, 48], [62, 54], [98, 50]], true, 0.5);
    // branches first, so the body sits over their roots
    for (let i = 0; i < 6; i++) {
      const x0 = 34 + r() * 60, up = r() > 0.5 ? -1 : 1;
      const pts: Pt[] = [[x0, 36], [x0 - 8 - r() * 10, 36 + up * (14 + r() * 8)], [x0 - 18 - r() * 14, 36 + up * (24 + r() * 8)]];
      brush(g, pts, 6, 1.5, war ? K.pk2 : K.vb2);
      fill(g, oval(pts[2][0], pts[2][1], 2.2, 2.2), war ? K.pink : K.pk5);
    }
    cel(g, body, { base: war ? K.pk1 : K.vb3, shade: war ? K.pk0 : K.vb1, light: war ? K.pk3 : K.phlox }, [-4, -5], [1, 1]);
    for (let i = 0; i < 5; i++) line(g, [[30 + i * 14, 30 + r() * 4], [44 + i * 14, 40 + r() * 4]], 1, war ? K.pink : K.pk3);
    fill(g, oval(110, 36, 5, 4), war ? K.ember : K.tq6);
  }, { pal: MASTER, outline: war ? K.pk0 : K.vb0, outlineMix: 1 });
}

// ---------------------------------------------------------------------------

/** 2240. Earth, the line of border markers, and the visitors' vessels on the far side of it. */
export function arrivalHD() {
  let sky: HTMLCanvasElement | null = null, earth: HTMLCanvasElement | null = null, moon: HTMLCanvasElement | null = null;
  let ships: HTMLCanvasElement[] = [], picket: HTMLCanvasElement | null = null;
  const tw = twinkles(52, 44);
  const p = { mode: 'approach', eventAt: 0 };
  const fleet = Array.from({ length: 9 }, (_, i) => ({ x: 690 + (i % 3) * 80 + ((i * 37) % 30), y: 90 + ((i * 71) % 320), s: i % 3, ph: i * 0.7 }));
  const beacons = Array.from({ length: 12 }, (_, i) => ({ x: 600 - Math.sin(i / 11 * Math.PI) * 40, y: 20 + i * 46 }));
  return {
    hd: true, p, cam: { x: 0, y: 0, z: 1 },
    draw(g: Ctx, t: number) {
      if (!sky) {
        sky = paintSky(HW, HH, { seed: 61, flow: [[1000, 40], [760, 160], [560, 120], [300, 220], [-40, 160]], width: 110, cols: [K.vb1, K.vb2, K.periwinkle, K.phlox, K.mist], core: K.white, flow2: [[600, 600], [900, 420], [1000, 380]], cols2: [K.pk1, K.pk2, K.verbena] });
        earth = planetSprite('terra', 230, 44, { light: -0.6 });
        moon = planetSprite('moon', 34, 3, { light: -0.6 });
        ships = [coralShip(1.3, 3), coralShip(1, 9), coralShip(0.75, 14)];
        picket = craft(1.2, K.pink);
      }
      const age = t - p.eventAt;
      g.drawImage(sky, 0, 0);
      drawTwinkles(g, tw, t);
      g.drawImage(earth!, -180, 180);
      g.drawImage(moon!, 330, 80);
      // the border: human space ends here
      const bcol = p.mode === 'accept' ? K.turq : p.mode === 'reject' ? K.pink : K.amber;
      for (const [i, b] of beacons.entries()) {
        const on = Math.sin(t * 2.2 - i * 0.5) > 0;
        g.fillStyle = K.sl3; g.fillRect(Math.round(b.x) - 2, Math.round(b.y) - 2, 5, 5);
        if (on) { halo(g, b.x, b.y, 10, bcol, 0.14, 3); sparkle(g, b.x, b.y, 3, bcol); }
        if (p.mode === 'reject' && i < beacons.length - 1) { g.globalAlpha = 0.25 + 0.15 * Math.sin(t * 4 + i); g.strokeStyle = K.pink; g.lineWidth = 1; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(beacons[i + 1].x, beacons[i + 1].y); g.stroke(); g.globalAlpha = 1; }
      }
      // a picket of human ships along the line, when the answer is no
      if (p.mode === 'reject') for (let i = 0; i < 5; i++) {
        const k = ease((age - i * 0.3) / 1.5);
        if (k <= 0) continue;
        g.drawImage(picket!, Math.round(520 - 60 * (1 - k)), Math.round(70 + i * 96 + Math.sin(t + i) * 3));
      }
      // the fleet
      const arrive = p.mode === 'approach' ? 0.35 + 0.65 * ease(age / 5) : 1;
      for (const [i, f] of fleet.entries()) {
        let x = f.x + (1 - arrive) * 420, y = f.y + Math.sin(t * 0.5 + f.ph) * 5, alpha = 1;
        if (p.mode === 'accept') { const k = ease((age - 1 - i * 0.2) / 10); x -= k * (360 + (i % 3) * 40); y += k * (300 - f.y) * 0.4; }
        if (p.mode === 'reject') { const k = ease((age - 2 - i * 0.15) / 7); x += k * 520; alpha = 1 - k * 0.8; }
        const sp = ships[f.s];
        halo(g, x + sp.width - 8, y + sp.height / 2, 14, K.pk5, 0.08 * alpha, 3);
        g.globalAlpha = alpha;
        if (p.mode === 'reject' && age > 2) { g.save(); g.translate(Math.round(x + sp.width / 2), Math.round(y)); g.scale(-1, 1); g.drawImage(sp, -Math.round(sp.width / 2), 0); g.restore(); }
        else g.drawImage(sp, Math.round(x), Math.round(y));
        g.globalAlpha = 1;
        // docking corridors, drawn toward Earth
        if (p.mode === 'accept' && age > 1.5 && i % 2 === 0) { g.strokeStyle = K.tq6; g.globalAlpha = 0.45; g.setLineDash([4, 5]); g.lineDashOffset = -t * 24; g.beginPath(); g.moveTo(x + 10, y + sp.height / 2); g.lineTo(160, 380); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
      }
      // the visitors' one message: a slow pulse of light
      if (p.mode === 'approach' && age > 4) halo(g, 780, 260, 40 + Math.sin(t * 1.4) * 10, K.phlox, 0.05, 3);
      meteors(g, t, 23);
    },
  };
}

// ---------------------------------------------------------------------------

interface Tower { x: number; w: number; h: number; seed: number }
function towers(seed: number, n: number, x0: number, x1: number, h0: number, h1: number, w0: number, w1: number): Tower[] {
  const r = rand(seed);
  return Array.from({ length: n }, (_, i) => ({ x: x0 + (i / n) * (x1 - x0) + r() * 20, w: w0 + r() * (w1 - w0), h: h0 + r() * (h1 - h0), seed: i * 13 + seed }));
}

/** The sky over the city in each outcome: a colour rising from the horizon, and how strong. */
const CITY_SKY: Record<string, [string, number]> = {
  equal: [K.pk3, 1], flourish: [K.amber, 1.4], peace: [K.pk5, 1], protest: [K.pk2, 0.7],
  control: [K.ph2, 1.2], punish: [K.peri0, 1], attack: [K.ember, 1.3], occupied: [K.pk1, 1.6], rebellion: [K.ember, 1.6],
};

/** A human city at night: towers, a street, and (when they live here) the visitors' domes and spires. */
export function cityHD() {
  const GROUND = 468;
  const layers: Record<string, HTMLCanvasElement> = {};
  let warship: HTMLCanvasElement | null = null, small: HTMLCanvasElement | null = null;
  const tw = twinkles(81, 30, HW, 260);
  const p = { mode: 'mixed', eventAt: 0 };
  const r0 = rand(5);
  const walkers = Array.from({ length: 26 }, (_, i) => ({ x: r0() * HW, v: (r0() > 0.5 ? 1 : -1) * (8 + r0() * 14), alien: i % 3 === 0, c: [K.amber, K.cream, K.peri3, K.ember][i % 4], y: GROUND + 14 + r0() * 50 }));
  const crowd = Array.from({ length: 46 }, () => ({ dx: r0() * 300, dy: r0() * 46, sign: r0() > 0.55, c: [K.cream, K.peri3, K.amber][Math.floor(r0() * 3)] }));
  const build = () => {
    layers.sky = paintSky(HW, HH, { seed: 88, flow: [[-40, 60], [300, 140], [620, 80], [1000, 150]], width: 90, cols: [K.vb0, K.vb1, K.vb2, K.periwinkle], core: K.phlox, base: [K.abyss, K.night, K.vb1], dust: 0.6 });
    layers.far = render(HW, HH, 1, (g) => {
      for (const tw2 of towers(3, 26, -20, HW, 110, 250, 26, 52)) fill(g, poly([[tw2.x, GROUND], [tw2.x, GROUND - tw2.h], [tw2.x + tw2.w, GROUND - tw2.h - 6], [tw2.x + tw2.w, GROUND]]), K.sl1);
    }, { pal: MASTER });
    const near = (tall: number) => render(HW, HH, 1, (g) => {
      for (const t2 of towers(tall ? 19 : 7, tall ? 11 : 13, 0, HW, tall ? 220 : 90, tall ? 400 : 210, 40, 70)) {
        const r = rand(t2.seed);
        cel(g, poly([[t2.x, GROUND], [t2.x, GROUND - t2.h], [t2.x + t2.w * 0.5, GROUND - t2.h - 10], [t2.x + t2.w, GROUND - t2.h], [t2.x + t2.w, GROUND]]), { base: K.sl2, shade: K.sl0, light: K.sl3 }, [4, 0], [-2, 0]);
        for (let y = GROUND - t2.h + 10; y < GROUND - 8; y += 9) for (let x = t2.x + 5; x < t2.x + t2.w - 5; x += 8) if (r() > 0.55) { g.fillStyle = r() > 0.8 ? K.cream : K.amber; g.fillRect(x, y, 3, 4); }
        if (tall && r() > 0.5) { g.fillStyle = K.sl3; g.fillRect(t2.x + t2.w, GROUND - t2.h * 0.6, 60, 4); }
      }
    }, { pal: MASTER, outline: K.void, outlineMix: 0.6 });
    layers.near = near(0);
    layers.future = near(1);
    const dome = (g: Ctx, x: number, w: number, h: number, seed: number) => {
      const r = rand(seed);
      cel(g, smooth([[x - w, GROUND], [x - w * 0.9, GROUND - h * 0.6], [x - w * 0.4, GROUND - h], [x + w * 0.4, GROUND - h], [x + w * 0.9, GROUND - h * 0.6], [x + w, GROUND]], true, 0.5), { base: K.vb2, shade: K.vb0, light: K.verbena }, [-4, -4], [2, 2]);
      for (let i = 0; i < 4; i++) line(g, [[x - w * 0.8 + i * w * 0.5, GROUND - 4], [x - w * 0.5 + i * w * 0.35, GROUND - h * (0.5 + r() * 0.4)]], 1.2, K.pk3);
      brush(g, [[x + w * 0.2, GROUND - h * 0.9], [x + w * 0.3, GROUND - h * 1.5], [x + w * 0.1, GROUND - h * 1.9]], 7, 1.5, K.vb3);
      fill(g, oval(x + w * 0.1, GROUND - h * 1.9, 3, 3), K.pk5);
    };
    layers.alien = render(HW, HH, 1, (g) => { dome(g, 190, 46, 70, 1); dome(g, 470, 34, 54, 2); dome(g, 700, 40, 62, 3); }, { pal: MASTER, outline: K.vb0, outlineMix: 0.8 });
    layers.overflow = render(HW, HH, 1, (g) => { for (let i = 0; i < 4; i++) dome(g, 830 + i * 40, 22 + (i % 2) * 8, 34 + (i % 3) * 10, 10 + i); }, { pal: MASTER, outline: K.vb0, outlineMix: 0.8 });
    layers.embassy = render(HW, HH, 1, (g) => {
      // the diplomatic centre: a human hall with the visitors' crown grown over it
      cel(g, poly([[540, GROUND], [540, GROUND - 92], [660, GROUND - 92], [660, GROUND]]), { base: K.sl3, shade: K.sl1, light: K.peri0 }, [4, 0]);
      for (let x = 550; x < 650; x += 16) { g.fillStyle = K.sl1; g.fillRect(x, GROUND - 84, 6, 84); }
      cel(g, smooth([[530, GROUND - 92], [560, GROUND - 140], [600, GROUND - 156], [640, GROUND - 140], [670, GROUND - 92]], true, 0.5), { base: K.vb3, shade: K.vb1, light: K.phlox }, [-3, -3]);
      line(g, [[600, GROUND - 156], [600, GROUND - 190]], 1.5, K.sl4);
      fill(g, poly([[601, GROUND - 190], [622, GROUND - 184], [601, GROUND - 178]]), K.pk5);
    }, { pal: MASTER, outline: K.void, outlineMix: 0.8 });
    layers.ground = render(HW, HH, 1, (g) => {
      vgrad(g, 0, GROUND, HW, HH - GROUND, [[0, K.sl1], [1, K.void]]);
      g.fillStyle = K.sl3; g.fillRect(0, GROUND, HW, 2);
      for (let x = 20; x < HW; x += 90) { g.fillStyle = K.sl2; g.fillRect(x, GROUND - 40, 3, 40); g.fillStyle = K.amber; g.fillRect(x - 3, GROUND - 42, 9, 3); }
    }, { pal: MASTER });
    warship = coralShip(2.6, 21, true);
    small = coralShip(1, 7, true);
  };
  const has = (...ms: string[]) => ms.includes(p.mode);
  return {
    hd: true, p, cam: { x: 0, y: 0, z: 1 },
    draw(g: Ctx, t: number) {
      if (!layers.sky) build();
      const age = t - p.eventAt;
      const late = has('flourish', 'rebellion', 'occupied', 'attack', 'punish', 'peace');
      const occupied = has('rebellion', 'occupied');
      g.drawImage(layers.sky, 0, 0);
      drawTwinkles(g, tw, t);
      // the colour of the sky says what kind of years these are
      const glowSky = CITY_SKY[p.mode];
      if (glowSky) horizon(g, glowSky[0], GROUND - 320, GROUND, glowSky[1]);
      if (has('flourish', 'peace')) {
        // a sun coming up behind the towers
        const sy = GROUND - 70 - ease(age / 9) * (has('peace') ? 170 : 120);
        for (const [r, c, l] of [[110, K.amber, 3], [80, K.amber, 6], [56, K.cream, 10], [40, K.white, 16]] as [number, string, number][]) { g.fillStyle = ditherPattern(g, l, c); g.beginPath(); g.arc(480, Math.round(sy), r, 0, Math.PI * 2); g.fill(); }
      }
      g.drawImage(layers.far, 0, 0);
      g.drawImage(late ? layers.future : layers.near, 0, 0);
      // curfew: the windows go dark
      if (has('control', 'occupied')) wash(g, K.void, has('occupied') ? 6 : 5);
      // the visitors live here (their light breathes)
      const dim = has('control', 'peace') ? 0.45 : 1;
      g.globalAlpha = dim; g.drawImage(layers.alien, 0, 0); g.globalAlpha = 1;
      for (const x of [190, 470, 700]) halo(g, x, GROUND - 40, 46 + Math.sin(t * 1.3 + x) * 4, K.verbena, 0.06 * dim, 3);
      if (has('overflow', 'flourish', 'equal')) { const k = has('overflow') ? ease(age / 6) : 1; g.globalAlpha = k; g.drawImage(layers.overflow, 0, 0); g.globalAlpha = 1; }
      if (late || has('equal')) g.drawImage(layers.embassy, 0, 0);
      // the good years: sky-bridges between the towers, gardens on the roofs
      if (has('flourish')) {
        for (const [y, x0, x1] of [[GROUND - 180, 90, 420], [GROUND - 240, 520, 860], [GROUND - 120, 300, 700]] as [number, number, number][]) {
          g.fillStyle = K.sl3; g.fillRect(x0, y, x1 - x0, 4);
          g.fillStyle = K.peri3; g.fillRect(x0, y, x1 - x0, 1);
          for (let k = 0; k < 4; k++) { const u = (t * 0.06 + k / 4) % 1; g.fillStyle = k % 2 ? K.pk5 : K.cream; g.fillRect(Math.round(x0 + u * (x1 - x0)), y - 2, 3, 2); }
        }
        const r = rand(44);
        for (let i = 0; i < 26; i++) { const x = Math.round(r() * HW), y = Math.round(GROUND - 160 - r() * 220); g.fillStyle = i % 3 ? K.gr4 : K.gr5; g.fillRect(x, y, 8 + Math.round(r() * 10), 4); g.fillStyle = K.gr6; g.fillRect(x + 2, y - 1, 3, 1); }
      }
      // control: the district wall, watchtowers, a gate, drones
      if (has('control')) {
        const top = GROUND - 96;
        g.fillStyle = K.sl1; g.fillRect(0, top, HW, GROUND - top);
        // courses of plate, buttresses lit from the city side, slits that watch
        g.fillStyle = K.sl0; for (const y of [top + 30, top + 62]) g.fillRect(0, y, HW, 1);
        for (let x = 0; x < HW; x += 96) {
          g.fillStyle = K.sl2; g.fillRect(x, top + 4, 3, GROUND - top - 4);
          g.fillStyle = K.sl0; g.fillRect(x + 3, top + 4, 9, GROUND - top - 4);
          g.fillStyle = ditherPattern(g, 6, K.sl0); g.fillRect(x + 12, top + 4, 6, GROUND - top - 4);
          for (let k = 0; k < 3; k++) { g.fillStyle = Math.sin(t * 1.7 + x * 0.3 + k) > 0.7 ? K.pink : K.pk1; g.fillRect(x + 34 + k * 16, top + 16, 6, 2); }
        }
        g.fillStyle = ditherPattern(g, 6, K.void); g.fillRect(0, GROUND - 26, HW, 26);
        for (let x = 404; x < 556; x += 8) { g.fillStyle = (x / 8) % 2 ? K.amber : K.void; g.fillRect(x, GROUND - 66, 8, 4); }
        g.fillStyle = K.sl3; g.fillRect(0, top, HW, 3);
        g.fillStyle = K.sl2; for (let x = 0; x < HW; x += 6) g.fillRect(x, top - 4, 2, 4);
        for (let x = 12; x < HW; x += 24) if (Math.sin(t * 2 + x * 0.05) > -0.4) { g.fillStyle = K.amber; g.fillRect(x, top - 3, 3, 2); }
        for (const x of [120, 470, 820]) { g.fillStyle = K.sl2; g.fillRect(x - 10, top - 60, 20, 60); g.fillStyle = K.sl3; g.fillRect(x - 14, top - 64, 28, 6); g.fillStyle = Math.sin(t * 3 + x) > 0 ? K.pink : K.pk2; g.fillRect(x - 2, top - 70, 4, 4); }
        g.fillStyle = K.void; g.fillRect(440, GROUND - 60, 80, 60);
        g.fillStyle = Math.sin(t * 2) > 0 ? K.pink : K.gr6; g.fillRect(476, GROUND - 70, 8, 4);
        for (let k = 0; k < 4; k++) {
          const x = ((t * (26 + k * 7) + k * 260) % (HW + 80)) - 40, y = 150 + k * 46 + Math.sin(t * 1.5 + k) * 6;
          g.fillStyle = K.sl0; g.fillRect(Math.round(x) - 7, Math.round(y) - 2, 14, 4); g.fillRect(Math.round(x) - 2, Math.round(y) - 5, 4, 3);
          g.fillStyle = Math.sin(t * 6 + k) > 0 ? K.pink : K.pk2; g.fillRect(Math.round(x) - 1, Math.round(y) + 1, 2, 2);
          g.fillStyle = ditherPattern(g, 2, K.pink); g.beginPath(); g.moveTo(Math.round(x), Math.round(y) + 2); g.lineTo(Math.round(x) - 26, GROUND); g.lineTo(Math.round(x) + 26, GROUND); g.fill();
        }
      }
      g.drawImage(layers.ground, 0, 0);
      // a fence: the permitted line (overflow), or the district wall (control, occupation)
      if (has('overflow', 'control', 'occupied')) {
        const fx0 = has('overflow') ? 790 : 0, fx1 = has('overflow') ? 800 : HW;
        g.fillStyle = has('occupied') ? K.pk2 : K.amber;
        if (has('overflow')) { for (let y = GROUND - 30; y < GROUND + 60; y += 6) g.fillRect(fx0, y, 3, 3); g.fillRect(fx0, GROUND - 34, fx1 - fx0 + 6, 2); }
        else for (let x = fx0; x < fx1; x += 14) { g.fillRect(x, GROUND + 4, 2, 26); if (x % 28 === 0) g.fillRect(x, GROUND + 6, 14, 2); }
      }
      // sky traffic in the good years
      if (has('flourish', 'equal')) for (let k = 0; k < 6; k++) { const u = (t * 0.04 + k / 6) % 1; g.fillStyle = k % 2 ? K.pk5 : K.cream; g.fillRect(Math.round(-20 + u * (HW + 40)), 120 + k * 22, 4, 2); }
      // people in the street: humans upright, visitors floating
      if (!has('occupied')) for (const w of walkers) {
        if (w.alien && has('control')) continue;
        const x = (((w.x + w.v * t) % (HW + 40)) + HW + 40) % (HW + 40) - 20;
        if (w.alien) { fill(g, oval(x, w.y - 6 + Math.sin(t * 3 + w.x) * 1.5, 3, 3), K.phlox); g.fillStyle = K.verbena; g.fillRect(Math.round(x) - 2, Math.round(w.y - 3), 1, 3); g.fillRect(Math.round(x) + 1, Math.round(w.y - 3), 1, 3); }
        else { g.fillStyle = w.c; g.fillRect(Math.round(x), Math.round(w.y - 8), 2, 6); g.fillStyle = K.cream; g.fillRect(Math.round(x), Math.round(w.y - 10), 2, 2); }
      }
      // festival: lanterns going up from the street; strings of pennants across it
      if (has('equal')) {
        for (let x = 20; x < HW; x += 90) for (let k = 0; k < 9; k++) { const px = x + k * 10, py = GROUND - 42 + Math.sin((k / 8) * Math.PI) * 12; g.fillStyle = k % 2 ? K.turq : K.pk5; g.fillRect(px, Math.round(py), 4, 5); }
        lanterns(g, t, 28, 12, [K.pk5, K.amber, K.tq6], GROUND, 0.9);
      }
      if (has('flourish')) lanterns(g, t, 18, 31, [K.cream, K.pk5, K.tq6], GROUND, 0.7);
      if (has('peace')) lanterns(g, t, 60, 57, [K.amber, K.pk5, K.cream, K.tq6], GROUND, 0.6);
      // the march
      if (has('protest')) {
        // police lights washing the street
        const blue = Math.sin(t * 9) > 0;
        for (const [x, b] of [[60, blue], [900, !blue]] as [number, boolean][]) glow(g, x, GROUND + 10, 240, b ? K.at3 : K.pink, 0.9);
        // a line of shields across the street, facing the march
        for (let k = 0; k < 12; k++) {
          const x = 700 + k * 13, y = GROUND + 26 + (k % 2) * 8;
          g.fillStyle = K.sl0; g.fillRect(x, y - 12, 5, 12); g.fillRect(x + 1, y - 15, 3, 3);
          g.fillStyle = K.sl2; g.fillRect(x - 2, y - 11, 3, 10);
          g.fillStyle = (k + Math.floor(t * 3)) % 4 ? K.peri2 : K.at3; g.fillRect(x + 2, y - 14, 2, 1);
        }
        for (const x of [60, 900]) { g.fillStyle = K.sl2; g.fillRect(x - 12, GROUND + 22, 24, 10); g.fillStyle = blue ? K.at3 : K.pink; g.fillRect(x - 8, GROUND + 18, 7, 4); g.fillStyle = blue ? K.pink : K.at3; g.fillRect(x + 1, GROUND + 18, 7, 4); }
      }
      if (has('punish')) {
        // the tribunal: every light in the city turned on the hall
        for (const x of [120, 340, 860, 1000]) { g.fillStyle = ditherPattern(g, 2, K.mist); g.beginPath(); g.moveTo(x - 30, 0); g.lineTo(x + 30, 0); g.lineTo(618, GROUND - 120); g.lineTo(582, GROUND - 120); g.fill(); }
      }
      if (has('protest', 'punish')) {
        const cx = has('protest') ? 120 + ((t * 10) % 200) : 300;
        for (const c of crowd) {
          const x = Math.round(cx + c.dx), y = Math.round(GROUND + 14 + c.dy), bob = Math.round(Math.sin(t * 5 + c.dx) * 1);
          g.fillStyle = c.c; g.fillRect(x, y - 8 + bob, 2, 6); g.fillStyle = K.cream; g.fillRect(x, y - 10 + bob, 2, 2);
          if (c.sign) { g.fillStyle = K.sl4; g.fillRect(x + 1, y - 18 + bob, 1, 8); g.fillStyle = has('punish') ? K.amber : K.pk5; g.fillRect(x - 3, y - 22 + bob, 9, 5); }
        }
      }
      // searchlights and patrols
      if (has('control', 'occupied', 'rebellion', 'punish')) for (let k = 0; k < 3; k++) {
        const a = Math.sin(t * 0.6 + k * 2) * 0.5, x = 160 + k * 320;
        g.globalAlpha = 0.09; g.fillStyle = occupied ? K.pk5 : K.mist;
        g.beginPath(); g.moveTo(x, GROUND); g.lineTo(x + Math.sin(a) * 600 - 40, 0); g.lineTo(x + Math.sin(a) * 600 + 40, 0); g.fill(); g.globalAlpha = 1;
      }
      if (has('punish')) for (let k = 0; k < 4; k++) { if (Math.sin(t * 8 + k) > 0) sparkle(g, 260 + k * 90, GROUND + 8, 3, k % 2 ? K.pink : K.at3); }
      // the rebellion: the visitors' own warships over the city
      if (occupied) {
        const k = has('rebellion') ? ease(age / 5) : 1;
        g.drawImage(warship!, Math.round(520 - (1 - k) * 600), Math.round(40 + Math.sin(t * 0.4) * 4));
        g.drawImage(small!, Math.round(120 + (1 - k) * 700), 170);
        g.drawImage(small!, Math.round(780 - (1 - k) * 300), 220);
        if (has('rebellion') && Math.sin(t * 3) > 0.6) { g.strokeStyle = K.pink; g.lineWidth = 2; g.beginPath(); g.moveTo(640, 140); g.lineTo(300 + Math.sin(t * 7) * 200, GROUND - 60); g.stroke(); }
      }
      // fires
      if (has('rebellion', 'occupied', 'attack')) {
        const spots = has('attack') ? (age > 1.2 ? [[600, GROUND - 100]] : []) : [[260, GROUND - 120], [610, GROUND - 160], [860, GROUND - 90]];
        for (const [x, y] of spots) { halo(g, x, y, 22 + Math.sin(t * 9 + x) * 4, K.ember, 0.18, 3); halo(g, x, y - 6, 9, K.amber, 0.5, 2); for (let i = 0; i < 6; i++) { g.globalAlpha = 0.35; fill(g, oval(x + Math.sin(t + i) * 8, y - 20 - ((t * 20 + i * 14) % 90), 8 + i, 6 + i), K.sl2); } g.globalAlpha = 1; }
      }
      if (has('attack') && age > 1.2) smoke(g, t, [[600, GROUND - 120]]);
      if (has('rebellion', 'occupied')) smoke(g, t, [[260, GROUND - 130], [610, GROUND - 170], [860, GROUND - 100]], has('rebellion'));
      if (has('rebellion') && age > 3) {
        // the occupation's flagship is hit: fire along its hull
        for (let k = 0; k < 3; k++) burst(g, 600 + k * 40, 60 + k * 10, ((age - 3 + k * 0.4) % 1.6) / 1.6, K.ember, 34);
      }
      // the attack on the diplomatic centre
      if (has('attack') && age > 0.8 && age < 3.5) { const k = age - 0.8; halo(g, 600, GROUND - 110, 30 + k * 70, K.ember, 0.22 * Math.max(0, 1 - k / 2.7), 4); halo(g, 600, GROUND - 110, 20, K.white, 0.7 * Math.max(0, 1 - k), 2); }
      // after the peace: candles at the embassy door
      if (has('peace')) for (let i = 0; i < 18; i++) { const x = 548 + i * 6, y = GROUND + 6 + (i % 3) * 3; if (Math.sin(t * 6 + i * 2) > -0.6) { g.fillStyle = K.amber; g.fillRect(x, y, 1, 2); } }
      // the mood of the city
      if (occupied) { g.globalAlpha = 0.16; g.fillStyle = K.pk1; g.fillRect(0, 0, HW, HH); g.globalAlpha = 1; }
      if (has('peace', 'control')) { g.globalAlpha = 0.14; g.fillStyle = K.phthalo; g.fillRect(0, 0, HW, HH); g.globalAlpha = 1; }
      meteors(g, t, 61);
    },
  };
}

// ---------------------------------------------------------------------------

/** The worlds humanity raced for. Each glows in the colour of whoever holds it. */
export function frontierHD() {
  let sky: HTMLCanvasElement | null = null;
  const bodies: { x: number; y: number; cv: HTMLCanvasElement | null; kind: Parameters<typeof planetSprite>[0]; R: number; seed: number; owner: number }[] = [
    { x: 150, y: 330, cv: null, kind: 'ice', R: 58, seed: 9, owner: 0 },
    { x: 360, y: 150, cv: null, kind: 'foundry', R: 44, seed: 51, owner: 2 },
    { x: 520, y: 380, cv: null, kind: 'moon', R: 36, seed: 3, owner: 3 },
    { x: 690, y: 190, cv: null, kind: 'amber', R: 52, seed: 71, owner: 1 },
    { x: 840, y: 420, cv: null, kind: 'mire', R: 40, seed: 12, owner: 4 },
    { x: 860, y: 80, cv: null, kind: 'ice', R: 26, seed: 33, owner: 3 },
  ];
  const lanes: [number, number][] = [[0, 1], [1, 3], [0, 2], [2, 4], [3, 4], [3, 5], [1, 2]];
  const ships = new Map<string, HTMLCanvasElement>();
  const ship = (c: string) => { let s = ships.get(c); if (!s) { s = craft(0.8, c); ships.set(c, s); } return s; };
  const tw = twinkles(91, 50);
  const p = { mode: 'race', eventAt: 0, power: 1 };
  const has = (...ms: string[]) => ms.includes(p.mode);
  /** Who holds world i in the 2550 modes: the power spreads (claims/expand/war/uprising/destroy) or is held back. */
  const holder = (i: number, age: number) => {
    const b = bodies[i];
    if (b.owner === p.power) return p.power;
    if (has('claims')) return i % 2 === 0 && age > 1 + i * 0.6 ? p.power : b.owner;
    if (has('expand')) return age > 0.8 + i * 0.7 ? p.power : b.owner;
    if (has('war', 'uprising', 'negotiate')) return i % 3 === 2 ? b.owner : p.power;
    if (has('destroy')) return p.power;
    return b.owner;
  };
  return {
    hd: true, p, cam: { x: 0, y: 0, z: 1 },
    draw(g: Ctx, t: number) {
      if (!sky) {
        sky = paintSky(HW, HH, { seed: 73, flow: [[-40, 480], [260, 300], [600, 360], [1000, 200]], width: 120, cols: [K.ph3, K.atlantis, K.periwinkle, K.vb3, K.phlox], core: K.mist, flow2: [[500, -40], [700, 100], [1000, 40]], cols2: [K.vb1, K.vb2, K.pk2] });
        for (const b of bodies) b.cv = planetSprite(b.kind, b.R, b.seed, { light: -2.2 });
      }
      const age = t - p.eventAt;
      g.drawImage(sky, 0, 0);
      drawTwinkles(g, tw, t);
      const pc = FACTION_COLS[p.power];
      // the mood of the frontier in each outcome
      if (has('destroy')) wash(g, K.void, 7 + Math.min(4, Math.floor(age)));                 // a night with no stars
      if (has('compete', 'war')) vignette(g, K.pk1, 1.1);
      if (has('uprising')) vignette(g, K.ember, 0.9 + 0.25 * Math.sin(t * 2.4));
      if (has('cooperate')) glow(g, 520, 270, 260, K.amber, 0.7);
      if (has('unite')) { vignette(g, K.amber, 0.55); glow(g, 500, 260, 340, K.amber, 0.4); }
      if (has('divided', 'fraying')) {
        // two territories, a wall between them
        g.fillStyle = ditherPattern(g, 2, K.tq3); g.fillRect(0, 0, 470, HH);
        g.fillStyle = ditherPattern(g, 2, K.pk2); g.fillRect(530, 0, HW - 530, HH);
        for (let y = 0; y < HH; y += 8) { const x = 500 + Math.sin(y * 0.03) * 24; g.fillStyle = K.sl3; g.fillRect(Math.round(x) - 1, y, 3, 6); if ((y / 8) % 6 === 0 && Math.sin(t * 3 + y) > 0) { g.fillStyle = K.amber; g.fillRect(Math.round(x) - 1, y, 3, 2); } }
      }
      if (has('expand')) {
        // the empire's colour floods outward from its capital world
        const r = Math.min(760, 40 + age * 110);
        g.fillStyle = ditherPattern(g, 3, pc); g.beginPath(); g.arc(360, 150, r, 0, Math.PI * 2); g.fill();
        ring(g, 360, 150, r, pc, 2);
      }
      if (has('compete')) {
        // the contested border, jagged across the map
        let px = 470, py = 0;
        for (let y = 24; y <= HH; y += 24) { const x = 470 + Math.sin(y * 0.05 + 1) * 40 + ((y * 7) % 23); dots(g, px, py, x, y, K.pink, 6, t); px = x; py = y; }
      }
      const ordered = has('cooperate', 'divided', 'fraying', 'claims', 'unite', 'negotiate');
      // trade lanes between held worlds
      if (ordered) for (const [i, [a, b]] of lanes.entries()) {
        const A = bodies[a], B = bodies[b];
        const broken = has('fraying') && i % 2 === 0 && Math.sin(t * 2 + i) > -0.2;
        if (broken && Math.sin(t * 6 + i) > 0) continue;
        g.strokeStyle = broken ? K.pink : K.peri2; g.globalAlpha = broken ? 0.35 : 0.3; g.lineWidth = 1;
        g.setLineDash(broken ? [2, 9] : [5, 5]); g.lineDashOffset = -t * 18;
        g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        if (!broken) { const u = (t * 0.07 + i * 0.21) % 1; g.fillStyle = K.cream; g.fillRect(Math.round(A.x + (B.x - A.x) * u), Math.round(A.y + (B.y - A.y) * u), 3, 2); }
      }
      // worlds and their claims
      for (const [i, b] of bodies.entries()) {
        let owner = holder(i, age);
        if (has('compete')) owner = (b.owner + Math.floor((t + i * 1.7) / 3)) % 5;
        const col = FACTION_COLS[owner];
        if (has('race')) for (let k = 0; k < 3; k++) { g.strokeStyle = FACTION_COLS[(b.owner + k) % 5]; g.globalAlpha = 0.35 + 0.3 * Math.sin(t * 3 + k * 2 + i); g.lineWidth = 1; g.beginPath(); g.arc(b.x, b.y, b.R + 10 + k * 5, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; }
        else { halo(g, b.x, b.y, b.R + 26, col, has('fraying') && i % 2 ? 0.05 + 0.04 * Math.sin(t * 5) : 0.06, 3); g.strokeStyle = col; g.globalAlpha = 0.6; g.lineWidth = has('divided', 'fraying') ? 2 : 1; g.beginPath(); g.arc(b.x, b.y, b.R + 12, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; }
        g.drawImage(b.cv!, Math.round(b.x - b.cv!.width / 2), Math.round(b.y - b.cv!.height / 2));
        // stations, three hundred years on
        // military bases on claimed worlds
        if (has('claims', 'expand', 'war', 'uprising', 'destroy') && owner === p.power && b.owner !== p.power) { g.fillStyle = K.ember; g.fillRect(Math.round(b.x - b.R - 14), Math.round(b.y + b.R * 0.4), 6, 5); g.fillStyle = FACTION_COLS[p.power]; g.fillRect(Math.round(b.x - b.R - 12), Math.round(b.y + b.R * 0.4 - 3), 2, 3); }
        if (has('divided', 'fraying', 'claims', 'unite')) { g.fillStyle = K.sl4; g.fillRect(Math.round(b.x + b.R + 18 + Math.cos(t * 0.3 + i) * 6), Math.round(b.y - b.R - 4), 8, 3); g.fillStyle = col; g.fillRect(Math.round(b.x + b.R + 21 + Math.cos(t * 0.3 + i) * 6), Math.round(b.y - b.R - 5), 2, 1); }
      }
      // ships: racing for the worlds, or shadowing each other
      // the others close ranks around the claimed worlds
      if (has('unite')) for (let k = 0; k < 8; k++) {
        const b = bodies[(k * 2) % bodies.length], a = k * 0.8 + t * 0.4, rr = b.R + 30 + ease(age / 3) * 6;
        g.drawImage(ship(FACTION_COLS[(p.power + 1 + (k % 4)) % 5]), Math.round(b.x + Math.cos(a) * rr - 8), Math.round(b.y + Math.sin(a) * rr - 4));
      }
      // the coalition gathers on one side, the empire on the other
      if (has('uprising', 'destroy', 'negotiate')) for (let k = 0; k < 12; k++) {
        const rebel = k % 2 === 0;
        if (has('destroy') && rebel && age > 1.5 + k * 0.15) continue;
        const x = rebel ? 80 + (k % 4) * 26 : 900 - (k % 4) * 26, y = 120 + Math.floor(k / 4) * 110 + Math.sin(t + k) * 6;
        const k2 = has('uprising') ? ease(age / 4) : 1;
        g.drawImage(ship(rebel ? FACTION_COLS[(p.power + 1 + (k % 4)) % 5] : FACTION_COLS[p.power]), Math.round(rebel ? x + k2 * 60 : x - k2 * 60), Math.round(y));
        if (has('destroy') && rebel && age > 1 + k * 0.15 && age < 1.6 + k * 0.15) halo(g, x + 60, y + 4, 16, K.ember, 0.5, 2);
      }
      // united: every world joined by a golden thread
      if (has('unite')) for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) dots(g, bodies[i].x, bodies[i].y, bodies[j].x, bodies[j].y, (i + j) % 2 ? K.amber : K.cream, 9, t * 0.6, 2);
      // cooperation: one shared station between the worlds, in everyone's colours
      if (has('cooperate')) {
        const cx = 520, cy = 270, grow = ease(age / 4);
        // every world sends its ships to the shared station
        for (const [i, b] of bodies.entries()) {
          const u = ((t * 0.09 + i * 0.17) % 1), x = b.x + (cx - b.x) * u, y = b.y + (cy - b.y) * u;
          dots(g, b.x, b.y, cx, cy, FACTION_COLS[b.owner], 11, t * 0.5, 1);
          g.drawImage(ship(FACTION_COLS[b.owner]), Math.round(x - 8), Math.round(y - 4));
        }
        // the station: a spindle and a ring in everyone's colours, still being built
        const n = Math.round(12 + grow * 36);
        for (let k = 0; k < n; k++) { const a = (k / 48) * Math.PI * 2 + t * 0.2, z = Math.sin(a); if (z >= 0) continue; g.fillStyle = FACTION_COLS[k % 5]; g.fillRect(Math.round(cx + Math.cos(a) * 58), Math.round(cy + z * 18), 3, 3); }
        g.fillStyle = K.sl1; g.fillRect(cx - 7, cy - 26, 14, 52); g.fillStyle = K.sl3; g.fillRect(cx - 7, cy - 26, 4, 52); g.fillStyle = K.sl4; g.fillRect(cx - 12, cy - 4, 24, 8);
        for (let k = 0; k < 5; k++) { g.fillStyle = Math.sin(t * 3 + k) > 0 ? FACTION_COLS[k] : K.cream; g.fillRect(cx - 1, cy - 22 + k * 10, 2, 2); }
        for (let k = 0; k < n; k++) { const a = (k / 48) * Math.PI * 2 + t * 0.2, z = Math.sin(a); if (z < 0) continue; g.fillStyle = FACTION_COLS[k % 5]; g.fillRect(Math.round(cx + Math.cos(a) * 58), Math.round(cy + z * 18), 3, 3); }
      }
      // the uprising: alarms on every world the empire holds
      if (has('uprising')) for (const [i, b] of bodies.entries()) { const ph = ((t * 0.7 + i * 0.3) % 1); g.globalAlpha = 1 - ph; ring(g, b.x, b.y, b.R + 8 + ph * 50, K.ember, 2); g.globalAlpha = 1; }
      // destroyed: the coalition's ships burning, one after another
      if (has('destroy')) for (let k = 0; k < 7; k++) { const ph = ((age * 0.45 + k * 0.37) % 1.4); burst(g, 120 + ((k * 137) % 760), 90 + ((k * 89) % 360), ph, k % 2 ? K.ember : K.amber, 50); }
      if (has('negotiate')) { const r = 10 + ease((age - 1.5) / 3) * 70; g.globalAlpha = 0.8; ring(g, 500, 270, r, K.cream, 2); ring(g, 500, 270, r * 0.6, K.mist, 3); g.globalAlpha = 1; }
      if (has('negotiate')) { const a = ease((age - 1) / 3); g.strokeStyle = K.cream; g.globalAlpha = 0.5 * a; g.setLineDash([3, 6]); g.lineDashOffset = -t * 12; g.beginPath(); g.moveTo(220, 270); g.lineTo(780, 270); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; halo(g, 500, 270, 20, K.cream, 0.12 * a, 3); }
      if (has('war')) for (let k = 0; k < 4; k++) { if (Math.sin(t * 1.9 + k * 1.7) < 0.75) continue; const b = bodies[(k * 2 + 1) % bodies.length]; halo(g, b.x - 10, b.y + 12, 12, K.ember, 0.35, 2); }
      if (has('race', 'compete', 'war')) for (let k = 0; k < 10; k++) {
        const target = bodies[k % bodies.length], from = bodies[(k * 3 + 1) % bodies.length];
        const u = ((t * (0.05 + (k % 4) * 0.012)) + k * 0.13) % 1;
        const x = from.x + (target.x - from.x) * u, y = from.y + (target.y - from.y) * u + Math.sin(u * 6 + k) * 20;
        if (has('race')) dots(g, x - 46, y + 8, x, y + 8, FACTION_COLS[k % 5], 5, t * 2, 1);
        g.drawImage(ship(FACTION_COLS[k % 5]), Math.round(x), Math.round(y));
      }
      if (has('compete')) for (let k = 0; k < 3; k++) {
        if (Math.sin(t * 2.3 + k * 2) < 0.7) continue;
        const a = bodies[k * 2], b = bodies[k * 2 + 1];
        g.strokeStyle = FACTION_COLS[(k * 2 + 1) % 5]; g.lineWidth = 2; g.beginPath(); g.moveTo(a.x + 30, a.y - 20); g.lineTo(b.x - 20, b.y + 10); g.stroke();
        halo(g, b.x - 20, b.y + 10, 10, K.ember, 0.3, 2);
      }
      void age;
      meteors(g, t, 7);
    },
  };
}
