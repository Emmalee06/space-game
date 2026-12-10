import { W, H, type Ctx } from '../engine/paint';
import { ditherPattern, type Scene } from '../engine/stage';
import { Rain, burst, dotLine, drift, ease, fire, halo, letterbox, lanterns, lighten, plates, smoke, sprite, tinted, wrapX, type Frame } from './cine';

/**
 * The city (art/city.py): a human city the visitors came to live in, painted
 * in plates that drift past each other, fog between them. One place, told
 * differently for each beat of the story (`p.mode`, `p.eventAt` as in the
 * other cinematic scenes):
 *
 *   mixed      rain, people in the street, the visitors' domes breathing
 *   protest    a march with signs; a line of shields; police lights
 *   equal      a festival: pennants over the street, lanterns going up
 *   attack     the diplomatic centre is hit; fire and smoke on its crown
 *   control    the district wall, watchtowers, drones with searchlights
 *   punish     the tribunal: every searchlight in the city turned on the hall
 *   flourish   the good years at sunrise: sky-bridges, gardens, traffic
 *   peace      the sun coming up; lanterns; candles at the embassy door
 *   occupied   the visitors' warships over the city; fires; embers
 *   rebellion  the warships come in; beams, fires, the flagship hit
 */

interface MoodJson {
  air: string; rim: string;
  blink: { x: number; y: number; layer: string }[];
  signs: { x: number; y: number; w: number; h: number; layer: string; c: string }[];
  domes: { x: number; y: number; r: number; layer: string; bulb: [number, number] }[];
  embassy: { x: number; y: number; top: number; door: [number, number] };
}
interface CityJson {
  w: number; h: number; ground: number; parallax: Record<string, number>;
  moods: Record<string, MoodJson>; lamps: number[];
  wall: { towers: [number, number][]; gate: [number, number]; top: number };
  bridges: [number, number, number][]; frames: Frame[];
}

const MOODS = ['night', 'dawn', 'ember', 'cold'] as const;
const MOOD_OF: Record<string, (typeof MOODS)[number]> = {
  mixed: 'night', overflow: 'night', protest: 'night', equal: 'night', attack: 'night',
  flourish: 'dawn', peace: 'dawn', occupied: 'ember', rebellion: 'ember', control: 'cold', punish: 'cold',
};
const RAINY = new Set(['mixed', 'protest', 'attack', 'control', 'punish']);
const SIGN_COL: Record<string, string> = { pink: '#ff7cc8', teal: '#55dcc6', warm: '#f6b468', blue: '#a6b8f2' };

let loading: Promise<{ j: CityJson; img: Record<string, HTMLImageElement> }> | null = null;
export function cityArt() {
  loading ??= plates<CityJson>('city', 'city.json', [
    ...MOODS.flatMap((m) => ['sky', 'far', 'mid', 'near', 'light'].map((l) => `${m}/${l}`)),
    'fore', 'mist', 'mist2', 'wall', 'bloom', 'sprites',
  ]);
  return loading;
}

interface Walker { x: number; v: number; kind: string; y: number; ph: number }

export function cityScene() {
  let art: Awaited<ReturnType<typeof cityArt>> | null = null;
  let frames = new Map<string, Frame>();
  void cityArt().then((a) => { art = a; frames = new Map(a.j.frames.map((f) => [f.name, f])); });
  const p = { mode: 'mixed', eventAt: 0 };
  const rain = new Rain(170, 7);
  const walkers: Walker[] = Array.from({ length: 20 }, (_, i) => {
    const h = ((i * 7919) % 1000) / 1000;
    return { x: h * 560, v: (i % 2 ? 1 : -1) * (7 + (i % 5) * 2), kind: i % 4 === 3 ? 'sela' : 'abcd'[i % 4], y: 0, ph: i * 0.37 };
  });
  walkers.forEach((w, i) => { w.y = 203 + ((i * 5) % 13); });
  const has = (...ms: string[]) => ms.includes(p.mode);

  return {
    p,
    draw(g: Ctx, t: number) {
      g.fillStyle = '#05061a'; g.fillRect(0, 0, W, H);
      if (!art) return;
      g.imageSmoothingEnabled = false;
      const { j, img } = art;
      const mood = MOOD_OF[p.mode] ?? 'night';
      const M = j.moods[mood];
      const P = j.parallax;
      const G = j.ground;
      const age = t - p.eventAt;
      const cam = drift(t, j.w - W, 150);
      const at = (k: number) => -Math.round(cam * k);
      const sp = (name: string, x: number, y: number, flip = false) => sprite(g, img.sprites, frames.get(name), x, y, flip);
      const mist = lighten(M.air, 0.18);

      // the sky, and in the good years the sun coming up behind the towers
      g.drawImage(img[`${mood}/sky`], at(P.sky), 0);
      if (mood === 'dawn') {
        const sy = has('peace') ? 196 - ease(age / 10) * 90 : 104;
        sp('sun', 360 + at(0.2), sy);
      }
      g.drawImage(img[`${mood}/far`], at(P.far), 0);
      blink(g, t, M, 'far', at(P.far), mood);
      wrapX(g, tinted(img.mist, mist), at(0.45) - t * 2.2);

      // the middle distance
      g.drawImage(img[`${mood}/mid`], at(P.mid), 0);
      if (has('flourish')) g.drawImage(img.bloom, at(P.mid), 0);
      blink(g, t, M, 'mid', at(P.mid), mood);
      if (mood !== 'cold') for (const [i, d] of M.domes.entries()) {
        const k = 0.5 + 0.5 * Math.sin(t * 1.1 + i * 1.7);
        halo(g, d.bulb[0] + at(P.mid), d.bulb[1], 3 + k * 2, '#ffb4e0', 3 + Math.round(k * 4));
        if (k > 0.6) halo(g, d.x + at(P.mid), d.y + d.r * 0.3, d.r * 0.35, '#ff7cc8', 1, 0.5);
      }
      // sky traffic in the good years
      if (has('flourish', 'equal')) for (let k = 0; k < 7; k++) {
        const u = (t * (0.025 + (k % 3) * 0.008) + k / 7) % 1;
        const x = -20 + u * (W + 40), y = 52 + k * 13 + Math.sin(u * 6 + k) * 2;
        g.fillStyle = '#434b88'; g.fillRect(Math.round(x), Math.round(y), 4, 1);
        g.fillStyle = k % 2 ? '#ff7cc8' : '#fff6dc'; g.fillRect(Math.round(x) + (k % 2 ? 4 : -1), Math.round(y), 1, 1);
      }
      // the visitors' warships over the city
      if (mood === 'ember') {
        const k = has('rebellion') ? ease(age / 5) : 1;
        const fx = 300 + at(P.mid) + (1 - k) * 320, fy = 66 + Math.sin(t * 0.4) * 2;
        sp(`sela1_${Math.floor(t * 4) % 3}`, 150 + at(P.mid) + (1 - k) * 420, 104 + Math.sin(t * 0.7) * 2);
        sp(`sela2_${Math.floor(t * 4 + 1) % 3}`, 470 + at(P.mid) + (1 - k) * 200, 120 + Math.sin(t * 0.9) * 2);
        halo(g, fx - 36, fy, 14, '#e04aae', 3);
        sp(`war_${Math.floor(t * 3) % 2}`, fx, fy);
        if (has('rebellion') && age > 5) {
          // the beams, then fire along the flagship's hull
          if (Math.sin(t * 3) > 0.55) for (const tx of [140, 260, 380]) dotLine(g, fx - 20, fy + 14, tx + at(1) + Math.sin(t * 7) * 30, G - 4, '#ff7cc8', 1);
          for (let i = 0; i < 3; i++) burst(g, fx - 30 + i * 24, fy - 4 + i * 3, ((age - 5 + i * 0.5) % 1.6) / 1.6, '#e0844a', 18);
        }
      }

      // control: the district wall, its watchtowers, the drones
      if (has('control')) {
        const wx = at(0.8);
        g.drawImage(img.wall, wx, 0);
        for (const [i, [x, y]] of j.wall.towers.entries()) {
          if (Math.sin(t * 2.2 + i * 1.3) > 0) { g.fillStyle = '#ff5fb4'; g.fillRect(x + wx - 1, y - 3, 3, 2); }
          // the tower's lamp sweeping the street
          const a = Math.sin(t * 0.5 + i * 2.1) * 70;
          g.fillStyle = ditherPattern(g, 2, '#d6e0ff');
          g.beginPath(); g.moveTo(x + wx, y); g.lineTo(x + wx + a - 16, G + 20); g.lineTo(x + wx + a + 16, G + 20); g.fill();
        }
        for (let k = 0; k < 3; k++) {
          const x = ((t * (18 + k * 6) + k * 190) % (W + 60)) - 30, y = 70 + k * 26 + Math.sin(t * 1.3 + k) * 3;
          g.fillStyle = ditherPattern(g, 2, '#a6b8f2');
          g.beginPath(); g.moveTo(Math.round(x), Math.round(y) + 2); g.lineTo(Math.round(x) - 14, G); g.lineTo(Math.round(x) + 14, G); g.fill();
          g.fillStyle = '#11153a'; g.fillRect(Math.round(x) - 4, Math.round(y) - 1, 9, 3); g.fillRect(Math.round(x) - 1, Math.round(y) - 3, 3, 2);
          g.fillStyle = Math.sin(t * 6 + k) > 0 ? '#ff5fb4' : '#561454'; g.fillRect(Math.round(x), Math.round(y) + 1, 1, 1);
        }
      }
      wrapX(g, tinted(img.mist2, mist), at(0.8) - t * 4);

      // the street
      const nx = at(1);
      g.drawImage(img[`${mood}/near`], nx, 0);
      blink(g, t, M, 'near', nx, mood);
      const E = M.embassy;
      // the tribunal: every searchlight in the city turned on the hall
      if (has('punish')) for (const [i, sx] of [20, 120, 420, 540].entries()) {
        g.fillStyle = ditherPattern(g, 2 + (i % 2), '#d6e0ff');
        g.beginPath(); g.moveTo(sx + at(0.6) - 10, 0); g.lineTo(sx + at(0.6) + 10, 0); g.lineTo(E.x + nx + 14, E.y); g.lineTo(E.x + nx - 14, E.y); g.fill();
      }
      // searchlights over the occupied city
      if (has('occupied', 'rebellion')) for (let k = 0; k < 3; k++) {
        const a = Math.sin(t * 0.5 + k * 2) * 0.6, x = 120 + k * 150 + nx;
        g.fillStyle = ditherPattern(g, 1, '#ff7cc8');
        g.beginPath(); g.moveTo(x, G); g.lineTo(x + Math.sin(a) * 260 - 16, 10); g.lineTo(x + Math.sin(a) * 260 + 16, 10); g.fill();
      }
      // fires and smoke
      const fires: [number, number, number][] = has('attack') ? (age > 1.1 ? [[E.x + nx - 8, E.top + 34, 7], [E.x + nx + 14, E.top + 40, 5]] : [])
        : mood === 'ember' ? [[150 + at(P.mid), 150, 5], [330 + at(P.mid), 132, 6], [470 + at(P.mid), 160, 4], [60 + nx, 120, 6]] : [];
      for (const [x, y, s] of fires) { smoke(g, t, x, y - s, 110, '#241a3a', 7, 0.35); fire(g, t, x, y, s); }
      if (has('attack') && age > 0.8 && age < 3.2) {
        const k = (age - 0.8) / 2.4;
        burst(g, E.x + nx, E.top + 36, k, '#e0844a', 70);
        halo(g, E.x + nx, E.top + 36, 10 + k * 50, '#e0844a', Math.round((1 - k) * 5) + 1);
      }

      // people: humans walking, the visitors floating; fewer under curfew, none under occupation
      if (mood !== 'ember') for (const [i, w] of walkers.entries()) {
        if (has('control', 'punish') && (w.kind === 'sela' || i % 2)) continue;
        if (has('protest') && i % 2) continue;
        const run = has('attack') && age > 1 ? 3 : 1;
        const x = ((((w.x + w.v * run * t) % 580) + 580) % 580) - 10 + nx;
        if (x < -10 || x > W + 10) continue;
        const f = Math.floor(t * (w.kind === 'sela' ? 2 : 4 * run) + w.ph) % 2;
        const bob = w.kind === 'sela' ? Math.round(Math.sin(t * 2 + w.ph) * 1.5) - 3 : 0;
        sp(`p_${w.kind}_${f}`, x, w.y - 5 + bob, w.v < 0);
      }
      // the march, and the line of shields facing it
      if (has('protest', 'punish')) {
        const cx = has('protest') ? 96 + Math.min(70, age * 5) : E.x - 70;
        for (let i = 0; i < 34; i++) {
          const x = Math.round(cx + ((i * 37) % 140) + nx), y = 204 + ((i * 11) % 14), bob = Math.round(Math.sin(t * 5 + i) * 0.6);
          sp(`p_${'abcd'[i % 4]}_${Math.floor(t * 3 + i) % 2}`, x, y - 5 + bob, false);
          if (i % 3 === 0) { g.fillStyle = '#7880b8'; g.fillRect(x, y - 15 + bob, 1, 6); g.fillStyle = has('punish') ? '#f6b468' : i % 2 ? '#ff7cc8' : '#fff3e2'; g.fillRect(x - 3, y - 19 + bob, 7, 4); }
        }
      }
      if (has('protest')) {
        const blue = Math.sin(t * 9) > 0;
        for (const [x, b] of [[300, blue], [460, !blue]] as [number, boolean][]) halo(g, x + nx, 214, 26, b ? '#4a86d4' : '#ff5fb4', 2, 0.3);
        for (let k = 0; k < 10; k++) {
          const x = 330 + k * 9 + nx, y = 214 + (k % 2) * 4;
          g.fillStyle = '#05061a'; g.fillRect(x, y - 11, 4, 11); g.fillRect(x + 1, y - 14, 2, 3);
          g.fillStyle = '#313872'; g.fillRect(x - 2, y - 10, 2, 9);
          g.fillStyle = (k + Math.floor(t * 3)) % 4 ? '#7880b8' : '#a6b8f2'; g.fillRect(x - 2, y - 10, 1, 1);
        }
      }
      if (has('punish')) for (let k = 0; k < 5; k++) if (Math.sin(t * 7 + k * 2.4) > 0.85) { g.fillStyle = '#ffffff'; g.fillRect(E.x - 60 + k * 26 + nx, 196, 1, 1); g.fillRect(E.x - 61 + k * 26 + nx, 197, 3, 1); g.fillRect(E.x - 60 + k * 26 + nx, 198, 1, 1); }
      // the festival: pennants strung between the lamps
      if (has('equal')) {
        for (let li = 0; li < j.lamps.length - 1; li++) {
          const x0 = j.lamps[li], x1 = j.lamps[li + 1];
          for (let k = 0; k <= 14; k++) {
            const u = k / 14, x = Math.round(x0 + (x1 - x0) * u + nx), y = Math.round(G - 42 + Math.sin(u * Math.PI) * 10);
            g.fillStyle = ['#ff7cc8', '#55dcc6', '#f6b468'][(k + li) % 3]; g.fillRect(x, y + 1, 2, 2 + (k % 2));
            g.fillStyle = '#7880b8'; g.fillRect(x, y, 3, 1);
          }
        }
      }
      if (has('equal')) lanterns(g, t, 22, 12, ['#ff7cc8', '#f6b468', '#55dcc6'], nx + 20, nx + 540, G, 0.05);
      if (has('flourish')) lanterns(g, t, 10, 31, ['#fff6dc', '#ff7cc8', '#55dcc6'], nx + 40, nx + 520, G, 0.035);
      if (has('peace')) {
        lanterns(g, t, 34, 57, ['#f6b468', '#ff7cc8', '#fff6dc', '#55dcc6'], nx, nx + 560, G, 0.04);
        for (let i = 0; i < 16; i++) if (Math.sin(t * 6 + i * 2) > -0.6) { g.fillStyle = i % 3 ? '#f6b468' : '#ffe0a0'; g.fillRect(E.door[0] - 24 + i * 3 + nx, E.door[1] + 8 + (i % 2), 1, 2); }
      }
      // embers rising from the burning city
      if (mood === 'ember') for (let i = 0; i < 26; i++) {
        const ph = (t * 0.12 + i / 26) % 1;
        g.fillStyle = i % 3 ? '#f6b468' : '#e0844a';
        g.fillRect(Math.round((i * 41) % W + Math.sin(t + i) * 6 + ph * 20), Math.round(G - ph * 200), 1, 1);
      }

      // the lamps' and windows' light
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.85 + Math.sin(t * 1.7) * 0.08;
      g.drawImage(img[`${mood}/light`], nx, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      if (RAINY.has(p.mode)) {
        const far = lighten(M.air, 0.3), near = lighten(M.air, 0.55);
        rain.draw(g, t, false, far, near, G);
        rain.draw(g, t, true, far, near, G);
      }
      g.drawImage(img.fore, at(P.fore), 0);
      letterbox(g);
    },
  } satisfies Scene & { p: typeof p };
}

/** Aircraft lights on the masts, and the signs breathing. */
function blink(g: Ctx, t: number, M: MoodJson, layer: string, ox: number, mood: string) {
  for (const [i, b] of M.blink.entries()) {
    if (b.layer !== layer || Math.sin(t * 2.4 + i * 1.9) < 0.4) continue;
    g.fillStyle = mood === 'cold' ? '#a6b8f2' : '#ff5fb4';
    g.fillRect(b.x + ox, b.y, 1, 1);
    if (layer !== 'far') halo(g, b.x + ox, b.y, 3, g.fillStyle as string, 4);
  }
  for (const [i, s] of M.signs.entries()) {
    if (s.layer !== layer || s.h < 3) continue;
    const k = Math.sin(t * 1.3 + i * 2.2);
    if (k > 0.97) { g.fillStyle = '#11153a'; g.fillRect(s.x + ox, s.y, s.w, s.h); continue; }  // a flicker
    if (k > 0.3) { g.fillStyle = SIGN_COL[s.c] ?? '#ff7cc8'; g.fillRect(s.x + ox + 1, s.y + Math.floor(((t * 6 + i) % 1) * s.h), 1, 2); }
  }
}
