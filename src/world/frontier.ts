import { W, H, type Ctx } from '../engine/paint';
import { ditherPattern, type Scene } from '../engine/stage';
import { burst, dotLine, drift, ease, halo, letterbox, plates, ring, sprite, type Frame } from './cine';

/**
 * The frontier (art/frontier.py): the worlds humanity raced for, seen from
 * a mining moon at the edge of an asteroid field. Each world is ringed in the
 * colour of whoever holds it. Modes, as `p.mode` (with `p.eventAt`):
 *
 *   race       ships racing for the worlds, every claim contested
 *   cooperate  lanes between the worlds; a shared station built in everyone's colours
 *   compete    claims flipping; a jagged border; shots between the worlds
 *   expand     one power's colour floods outward; bases on every world it takes
 *   divided    two territories, a wall between them
 *   uprising   alarms on every world; two fleets massing
 *   unite      golden threads between all the worlds; ships of every colour together
 *   negotiate  two fleets, and rings of truce opening between them
 *   destroy    the coalition's ships burning one after another; the stars going out
 *
 * `p.power` is the faction that rises (an index into the five colours).
 */

interface FrontierJson {
  w: number; h: number; parallax: Record<string, number>;
  worlds: { x: number; y: number; R: number; kind: string }[];
  lanes: [number, number][]; factions: string[]; mast: [number, number]; frames: Frame[];
}

const WAR = new Set(['compete', 'uprising', 'destroy', 'war']);
const OWNER = [0, 2, 3, 1, 4, 3];

let loading: Promise<{ j: FrontierJson; img: Record<string, HTMLImageElement> }> | null = null;
export function frontierArt() {
  loading ??= plates<FrontierJson>('frontier', 'frontier.json', ['calm/sky', 'calm/dust', 'war/sky', 'war/dust', 'worlds', 'rocks', 'belt', 'fore', 'light', 'sprites']);
  return loading;
}

export function frontierScene() {
  let art: Awaited<ReturnType<typeof frontierArt>> | null = null;
  let frames = new Map<string, Frame>();
  void frontierArt().then((a) => { art = a; frames = new Map(a.j.frames.map((f) => [f.name, f])); });
  const p = { mode: 'race', eventAt: 0, power: 1 };
  const has = (...ms: string[]) => ms.includes(p.mode);

  return {
    p,
    draw(g: Ctx, t: number) {
      g.fillStyle = '#020310'; g.fillRect(0, 0, W, H);
      if (!art) return;
      g.imageSmoothingEnabled = false;
      const { j, img } = art;
      const F = j.factions, P = j.parallax;
      const age = t - p.eventAt;
      const cam = drift(t, j.w - W, 160);
      const at = (k: number) => -Math.round(cam * k);
      const sky = WAR.has(p.mode) ? 'war' : 'calm';
      const ship = (c: number, x: number, y: number, left = false) => sprite(g, img.sprites, frames.get(`craft${c % 5}_${Math.floor(t * 8 + x) % 2}`), x, y, left);
      const wx = at(P.worlds);
      const Wd = j.worlds.map((w) => ({ ...w, x: w.x + wx }));
      const pc = p.power % 5;

      g.drawImage(img[`${sky}/sky`], at(P.sky), 0);
      // the stars going out
      if (has('destroy')) { g.fillStyle = ditherPattern(g, Math.min(12, 4 + Math.floor(age * 1.5)), '#020310'); g.fillRect(0, 0, W, H); }
      g.drawImage(img[`${sky}/dust`], at(P.dust), 0);

      // territories behind the worlds
      if (has('divided')) {
        g.fillStyle = ditherPattern(g, 1, F[0]); g.fillRect(0, 0, 236, H);
        g.fillStyle = ditherPattern(g, 1, F[pc]); g.fillRect(256, 0, W - 256, H);
        for (let y = 10; y < H - 10; y += 5) {
          const x = Math.round(246 + Math.sin(y * 0.04) * 10);
          g.fillStyle = '#434b88'; g.fillRect(x - 1, y, 3, 4);
          g.fillStyle = '#7880b8'; g.fillRect(x - 1, y, 1, 4);
          if ((y / 5) % 7 === 0 && Math.sin(t * 3 + y) > 0) { g.fillStyle = '#f6b468'; g.fillRect(x, y + 1, 1, 2); }
        }
      }
      if (has('expand')) {
        const cap = Wd[1], r = Math.min(520, 18 + age * 48);
        g.fillStyle = ditherPattern(g, 2, F[pc]);
        g.beginPath(); g.ellipse(cap.x, cap.y, r, r * 0.8, 0, 0, Math.PI * 2); g.fill();
        ring(g, cap.x, cap.y, r, F[pc], 0.8, 2);
      }

      // lanes between held worlds
      const ordered = has('cooperate', 'divided', 'unite', 'negotiate');
      if (ordered) for (const [i, [a, b]] of j.lanes.entries()) {
        const A = Wd[a], B = Wd[b];
        dotLine(g, A.x, A.y, B.x, B.y, '#7997e6', 3, t * 10 + i);
        const u = (t * 0.07 + i * 0.21) % 1;
        g.fillStyle = '#fff3e2'; g.fillRect(Math.round(A.x + (B.x - A.x) * u), Math.round(A.y + (B.y - A.y) * u), 2, 1);
      }
      if (has('compete')) {
        let px = 232, py = 12;
        for (let y = 30; y <= H - 40; y += 18) { const x = 232 + Math.sin(y * 0.05 + 1) * 22 + ((y * 7) % 13); dotLine(g, px, py, x, y, '#ff5fb4', 3, t * 6); px = x; py = y; }
      }

      g.drawImage(img.worlds, wx, 0);

      // who holds each world: a ring of pixels in their colour
      const holder = (i: number) => {
        const own = OWNER[i];
        if (own === pc) return pc;
        if (has('expand')) return age > 1 + i * 0.8 ? pc : own;
        if (has('uprising', 'negotiate')) return i % 3 === 2 ? own : pc;
        if (has('destroy')) return pc;
        if (has('divided')) return Wd[i].x < 246 ? 0 : pc;
        return own;
      };
      for (const [i, w] of Wd.entries()) {
        if (has('race')) {
          for (let k = 0; k < 3; k++) if (Math.sin(t * 3 + k * 2 + i) > -0.2) ring(g, w.x, w.y, w.R + 5 + k * 3, F[(OWNER[i] + k) % 5], 0.9, 3);
          continue;
        }
        const own = has('compete') ? (OWNER[i] + Math.floor((t + i * 1.7) / 3)) % 5 : holder(i);
        ring(g, w.x, w.y, w.R + 6, F[own], 0.9, has('divided', 'unite') ? 0 : 1);
        if (has('expand', 'uprising', 'destroy') && own === pc && OWNER[i] !== pc) {
          // a garrison on a taken world
          const bx = Math.round(w.x - w.R - 8), by = Math.round(w.y + w.R * 0.5);
          g.fillStyle = '#313872'; g.fillRect(bx, by, 6, 3); g.fillStyle = '#7880b8'; g.fillRect(bx, by, 6, 1);
          g.fillStyle = F[pc]; g.fillRect(bx + 2, by - 3, 1, 3); g.fillRect(bx + 3, by - 3, 2, 1);
        }
      }

      g.drawImage(img.rocks, at(P.rocks), 0);

      // ships
      if (has('race', 'compete')) for (let k = 0; k < 10; k++) {
        const to = Wd[k % Wd.length], from = Wd[(k * 3 + 1) % Wd.length];
        const u = (t * (0.04 + (k % 4) * 0.01) + k * 0.13) % 1;
        const x = from.x + (to.x - from.x) * u, y = from.y + (to.y - from.y) * u + Math.sin(u * 6 + k) * 10;
        if (has('race')) dotLine(g, x - (to.x - from.x) * 0.08, y - (to.y - from.y) * 0.08, x, y, F[k % 5], 2, t * 20);
        ship(k, x, y, to.x < from.x);
      }
      if (has('compete')) for (let k = 0; k < 3; k++) {
        if (Math.sin(t * 2.3 + k * 2) < 0.6) continue;
        const a = Wd[k * 2], b = Wd[k * 2 + 1];
        dotLine(g, a.x + a.R, a.y - 4, b.x - b.R * 0.6, b.y + 4, F[(k * 2 + 1) % 5], 1);
        burst(g, b.x - b.R * 0.6, b.y + 4, (t * 1.5 + k) % 1, '#e0844a', 10);
      }
      if (has('cooperate')) {
        const cx = 240, cy = 112;
        for (const [i, w] of Wd.entries()) {
          const u = (t * 0.08 + i * 0.17) % 1;
          dotLine(g, w.x, w.y, cx, cy, F[OWNER[i]], 6, t * 8);
          ship(OWNER[i], w.x + (cx - w.x) * u, w.y + (cy - w.y) * u, cx < w.x);
        }
        halo(g, cx, cy, 22, '#f6b468', 1, 0.6);
        sprite(g, img.sprites, frames.get(`station${Math.min(2, Math.floor(age / 2.2))}`), cx, cy);
        for (let k = 0; k < 5; k++) if (Math.sin(t * 3 + k) > 0.3) { g.fillStyle = F[k]; g.fillRect(cx - 1, cy - 11 + k * 5, 1, 1); }
      }
      if (has('unite')) {
        for (let i = 0; i < Wd.length; i++) for (let k = i + 1; k < Wd.length; k++) dotLine(g, Wd[i].x, Wd[i].y, Wd[k].x, Wd[k].y, (i + k) % 2 ? '#f6b468' : '#fff3e2', 6, t * 4);
        for (let k = 0; k < 10; k++) {
          const w = Wd[k % Wd.length], a = k * 0.8 + t * 0.4, rr = w.R + 12;
          ship(k, w.x + Math.cos(a) * rr, w.y + Math.sin(a) * rr * 0.6, Math.sin(a) > 0);
        }
      }
      if (has('uprising', 'destroy', 'negotiate')) for (let k = 0; k < 12; k++) {
        const rebel = k % 2 === 0;
        if (has('destroy') && rebel && age > 1.6 + k * 0.25) continue;
        const k2 = has('uprising') ? ease(age / 4) : 1;
        const x = rebel ? 40 + (k % 4) * 14 + k2 * 40 : 440 - (k % 4) * 14 - k2 * 40;
        const y = 60 + Math.floor(k / 4) * 46 + Math.sin(t + k) * 3;
        ship(rebel ? pc + 1 + (k % 4) : pc, x, y, !rebel);
        if (has('destroy') && rebel) burst(g, x, y, (age - 1.2 - k * 0.25) / 0.8, k % 4 ? '#e0844a' : '#f6b468', 16);
      }
      if (has('uprising')) for (const [i, w] of Wd.entries()) {
        const ph = (t * 0.7 + i * 0.3) % 1;
        g.globalAlpha = 1 - ph;
        ring(g, w.x, w.y, w.R + 6 + ph * 26, '#e0844a', 0.9, 1);
        g.globalAlpha = 1;
      }
      if (has('negotiate')) {
        const a = ease((age - 1) / 3);
        if (a > 0) dotLine(g, 120, 130, 360, 130, '#fff3e2', 4, t * 6);
        for (let k = 0; k < 3; k++) { const r = (8 + ((age * 10 + k * 22) % 66)) * a; if (r > 1) ring(g, 240, 130, r, k ? '#a6b8f2' : '#fff3e2', 0.7, 1); }
      }

      g.drawImage(img.belt, at(P.belt), 0);
      const fx = at(P.fore);
      g.drawImage(img.fore, fx, 0);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.85 + Math.sin(t * 1.4) * 0.1;
      g.drawImage(img.light, fx, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      if (Math.sin(t * 2.2) > 0.3) { g.fillStyle = '#ff5fb4'; g.fillRect(j.mast[0] + fx, j.mast[1], 1, 1); halo(g, j.mast[0] + fx, j.mast[1], 3, '#ff5fb4', 4); }
      letterbox(g);
    },
  } satisfies Scene & { p: typeof p };
}
