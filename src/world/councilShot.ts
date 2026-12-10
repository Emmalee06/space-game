import { W, H, type Ctx } from '../engine/paint';
import { ditherPattern, type Scene } from '../engine/stage';
import { ALIAS } from '../art/ink/people';
import { data, drawWalker, image, type WalkerId } from './assets';

/**
 * The Council in session, in the chamber's own pixel art (art/chamber.py):
 * five high-backed chairs behind a long horseshoe table, facing us, the
 * great window behind them with Earth below and the dark above, a hologram
 * turning over the table. Layers, back to front: sky (or a scene shown
 * through the windows), the room and its chairs, the window's light in the
 * dust, the delegates, the table, the hologram, the lamps' glow, the gallery
 * rail. A seat's crest lights in its delegate's colour once they have
 * spoken; the speaker gets a spotlight; an empty chair is someone absent.
 *
 * `close` is the visual-novel camera: the room veiled, one speaker large.
 */

/** A seat at the table: a delegate (by player id) and the sprite they wear. */
export interface SeatDef { id: string; who: WalkerId; color: string }
type Speaker = string;
type FactionId = string;
const WALKERS = new Set(['varga', 'halloran', 'quill', 'oru', 'lumen', 'kite', 'ilse', 'bram', 'tamsin', 'dov', 'nim', 'pell', 'zib', 'pip', 'planet', 'fluffy', 'shroom']);
function speakerWalker(who: Speaker): WalkerId | null { const w = ALIAS[who] ?? who; return WALKERS.has(w) ? (w as WalkerId) : null; }

interface ChamberDef { w: number; h: number; seats: { x: number; top: number; chair: number }[]; holo: { x: number; y: number } }
interface Chamber { def: ChamberDef; sky: HTMLImageElement; back: HTMLImageElement; shafts: HTMLImageElement; table: HTMLImageElement; light: HTMLImageElement; fore: HTMLImageElement }

let chamber: Promise<Chamber> | null = null;
export function chamberArt(): Promise<Chamber> {
  chamber ??= (async () => {
    const def = await data<ChamberDef>('rooms/chamber/chamber.json');
    const [sky, back, shafts, table, light, fore] = await Promise.all(['sky', 'back', 'shafts', 'table', 'light', 'fore'].map((l) => image(`rooms/chamber/${l}.png`)));
    return { def, sky, back, shafts, table, light, fore };
  })();
  return chamber;
}

/** A seat's place: where the chair stands and where its delegate's head is. */
interface Place { x: number; chair: number; table: number; feet: number; head: number }
// The seated delegate's head sits a little below the chair's crest; feet hidden under the table.
const placeOf = (s: ChamberDef['seats'][number]): Place => ({ x: s.x, chair: Math.round(s.chair), table: Math.round(s.top), feet: Math.round(s.chair + 76), head: Math.round(s.chair + 14) });
/** The neon trim along a chair's crown (art/chamber.py chair()), relative to its centre and top. */
const CREST: [number, number][] = [[-18, 14], [-15, 6], [-8, 1], [0, -2], [8, 1], [15, 6], [18, 14]];
/** Who sits where: you take the seat right of centre (so the hologram never hides you). */
const ORDER = [3, 1, 4, 0, 2];

export class CouncilShot implements Scene {
  private art: Chamber | null = null;
  shot: 'wide' | 'shoulder' | 'window' = 'wide';
  me: FactionId | null = null;
  lit: Partial<Record<FactionId, number>> = {};
  /** Who is speaking (their seat glows). */
  speaker: FactionId | null = null;
  alert = false;
  absent: FactionId[] = [];
  /** Who sits at the table. */
  seats: SeatDef[] = [];
  /** The speaker in close-up is this seat (so it leaves its chair). */
  focusSeat: string | null = null;

  /** Close-up mode (the visual-novel camera): one speaker large, the crisis in the windows. */
  close = false;
  focus: { who: Speaker; mood?: string; talking: boolean; since: number } | null = null;
  /** A scene shown through the chamber's windows instead of the sky. */
  view: Scene | null = null;
  /** Epilogue: 0..1 the centuries passing; `after` how the room has fared. */
  age = 0;
  after: 'kept' | 'ruin' | null = null;
  private viewCanvas: HTMLCanvasElement | null = null;
  /** Old code addresses scene params as `scene.p.*`. */
  get p() { return this; }

  constructor(close = false) {
    this.close = close;
    void chamberArt().then((a) => { this.art = a; });
  }

  /** Seats: your delegate takes the place right of centre, the rest fill in. */
  private seating(): [FactionId, Place][] {
    const def = this.art?.def;
    if (!def) return [];
    const ids = this.seats.map((x) => x.id);
    const order = this.me && ids.includes(this.me) ? [this.me, ...ids.filter((f) => f !== this.me)] : ids;
    return order.slice(0, ORDER.length).map((f, i) => [f, placeOf(def.seats[ORDER[i]])]);
  }

  private walker(id: string): WalkerId { return this.seats.find((x) => x.id === id)?.who ?? 'kite'; }
  private seatNo(id: string) { return Math.max(0, this.seats.findIndex((x) => x.id === id)); }
  private colorOf(id: string) { return this.seats.find((x) => x.id === id)?.color ?? '#caa9f3'; }

  /** A seat's place along the table, left to right (0..4). */
  seatRank(f: FactionId): number {
    const i = this.seating().findIndex(([g]) => g === f);
    return i < 0 ? 0 : ORDER[i];
  }

  /** Where a seat's head is on screen right now (art pixels), for DOM tags and bubbles. */
  headOf(f: FactionId, t: number): [number, number] {
    const cam = this.camera(t);
    const p = this.seating().find(([g]) => g === f)?.[1];
    if (!p) return [W / 2, 110];
    return [p.x - cam, p.head];
  }

  private camera(t: number): number {
    const span = (this.art?.def.w ?? W + 40) - W;
    return span / 2 + Math.sin(t * 0.15) * (span / 2 - 4);
  }

  private sky(g: Ctx, t: number, cam: number) {
    const a = this.art!;
    if (!this.view) { g.drawImage(a.sky, -Math.round(cam * 0.6), 0); return; }
    const hd = !!this.view.hd;
    const w = hd ? 960 : W, h = hd ? 540 : H;
    if (!this.viewCanvas) this.viewCanvas = document.createElement('canvas');
    const c = this.viewCanvas;
    if (c.width !== w) { c.width = w; c.height = h; }
    const vg = c.getContext('2d')!;
    vg.imageSmoothingEnabled = false;
    vg.save(); this.view.draw(vg, t); vg.restore();
    g.drawImage(c, 0, 0, W, H);
  }

  /** The hologram over the table: the world turning, with the matter at hand around it. */
  private holo(g: Ctx, t: number, cam: number) {
    const a = this.art!;
    const x = Math.round(a.def.holo.x - cam), base = Math.round(a.def.holo.y);
    const cy = base - 11, r = 8;
    const col = this.alert ? '#ff7cc8' : '#55dcc6', hi = this.alert ? '#ffe6f4' : '#dcfff6';
    // the beam up from the emitter
    g.fillStyle = ditherPattern(g, 3, col);
    g.beginPath(); g.moveTo(x - 9, base); g.lineTo(x + 9, base); g.lineTo(x + r + 2, cy); g.lineTo(x - r - 2, cy); g.closePath(); g.fill();
    // the globe: rim, turning meridians, a latitude, flicker
    if (Math.sin(t * 23) > -0.92) {
      g.fillStyle = ditherPattern(g, 4, col);
      g.beginPath(); g.ellipse(x, cy, r, r, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = col;
      for (let i = 0; i < 40; i++) {
        const an = (i / 40) * Math.PI * 2;
        g.fillRect(Math.round(x + Math.cos(an) * r), Math.round(cy + Math.sin(an) * r), 1, 1);
      }
      for (let m = 0; m < 3; m++) {
        const ph = t * 0.9 + (m * Math.PI) / 3;
        const k = Math.cos(ph);
        if (Math.sin(ph) < 0) continue; // only the near side
        for (let i = 0; i < 18; i++) {
          const an = (i / 18) * Math.PI * 2;
          g.fillRect(Math.round(x + Math.cos(an) * r * k), Math.round(cy + Math.sin(an) * r), 1, 1);
        }
      }
      for (let i = 0; i < 16; i++) g.fillRect(Math.round(x - r + (i / 15) * r * 2), cy, 1, 1);
      // the visitors: three lights circling the world
      g.fillStyle = hi;
      for (let s = 0; s < 3; s++) {
        const an = t * 0.7 + (s * Math.PI * 2) / 3;
        const sx = Math.round(x + Math.cos(an) * (r + 5)), sy = Math.round(cy + Math.sin(an) * 3 - 1);
        if (Math.sin(an) > -0.3) g.fillRect(sx, sy, 2, 1);
      }
      g.fillRect(x - 1, cy - r - 2, 2, 1);
    }
  }

  /** The seats: chair crests lit in each delegate's colour, the speaker's spotlight, the delegates. */
  private delegates(g: Ctx, t: number, cam: number, skip: string | null = null) {
    for (const [f, p] of this.seating().sort((u, v) => u[1].feet - v[1].feet)) {
      const x = Math.round(p.x - cam);
      const color = this.colorOf(f);
      const lit = this.lit[f] !== undefined;
      if (this.speaker === f) {
        // a soft column of light from the vault onto the speaker
        g.fillStyle = ditherPattern(g, 2, '#caa9f3');
        g.beginPath(); g.moveTo(x - 6, 12); g.lineTo(x + 6, 12); g.lineTo(x + 20, p.table); g.lineTo(x - 20, p.table); g.closePath(); g.fill();
      }
      if (lit || this.speaker === f) {
        // the chair's crest wakes in the delegate's colour
        const since = t - (this.lit[f] ?? t);
        g.fillStyle = ditherPattern(g, lit && since < 0.6 ? 6 : 3, color);
        g.beginPath(); g.ellipse(x, p.chair + 4, 20, 9, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = color;
        for (let i = 0; i < CREST.length - 1; i++) {
          const [ax, ay] = CREST[i], [bx, by] = CREST[i + 1];
          const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
          for (let k = 0; k <= n; k++) g.fillRect(Math.round(x + ax + ((bx - ax) * k) / n), Math.round(p.chair + ay + ((by - ay) * k) / n), 1, 1);
        }
        g.fillRect(x - 1, p.chair - 5, 2, 3);
      }
      if (this.absent.includes(f) || f === skip) {
        // an empty chair: its seat in shadow
        g.fillStyle = ditherPattern(g, 6, '#05061a');
        g.fillRect(x - 10, p.chair + 8, 20, 56);
        continue;
      }
      // seated: whatever is below the table's edge stays under it
      g.save();
      g.beginPath(); g.rect(x - 32, 0, 64, p.table - 2); g.clip();
      drawWalker(g, this.walker(f), x, p.feet, 'd', false, t, this.seatNo(f) * 3);
      g.restore();
    }
  }

  private layers(g: Ctx, t: number, cam: number, skip: string | null = null) {
    const a = this.art!;
    this.sky(g, t, cam);
    g.drawImage(a.back, -Math.round(cam), 0);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.75 + Math.sin(t * 0.6) * 0.2;
    g.drawImage(a.shafts, -Math.round(cam), 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    this.delegates(g, t, cam, skip);
    g.drawImage(a.table, -Math.round(cam), 0);
    this.holo(g, t, cam);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (0.85 + Math.sin(t * 2.1) * 0.06) * (1 - this.age * 0.5);
    g.drawImage(a.light, -Math.round(cam), 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private drawClose(g: Ctx, t: number) {
    const a = this.art!;
    const f = this.focus;
    const wf = f ? speakerWalker(f.who) : null;
    const cam = Math.round(this.camera(t));
    this.layers(g, t, cam, this.focusSeat);
    // depth: veil the room so the speaker stands out
    g.fillStyle = ditherPattern(g, f ? 6 : 4, '#05061a'); g.fillRect(0, 0, W, H);
    if (this.after === 'ruin') { g.fillStyle = ditherPattern(g, 5 + Math.round(this.age * 3), '#05061a'); g.fillRect(0, 0, W, H); }
    if (f && wf) {
      const since = t - f.since;
      const rise = Math.min(1, since * 4);           // steps into frame
      const S = 3;
      const bob = f.talking ? Math.round(Math.abs(Math.sin(t * 7)) * 1) : 0;
      const shake = f.mood === 'alarm' && since < 0.5 ? Math.round(Math.sin(t * 60) * 2) : 0;
      const x = W / 2 + shake;
      const footY = H + 34 + Math.round((1 - rise) * 30) - bob;
      g.save();
      g.translate(x, footY); g.scale(S, S);
      drawWalker(g, wf, 0, wf === 'lumen' ? -8 : wf === 'planet' ? -14 : wf === 'fluffy' ? -10 : 0, 'd', false, t, 7);
      g.restore();
      if (f.mood === 'grave') { g.fillStyle = ditherPattern(g, 9, '#0e155e'); g.fillRect(0, 0, W, H); }
    }
    g.drawImage(a.fore, -40 - Math.round((cam - 20) * 1.25), 0);
    g.fillStyle = '#05061a'; g.fillRect(0, 0, W, 10); g.fillRect(0, H - 10, W, 10);
    if (this.alert && Math.sin(t * 5) > 0) { g.fillStyle = ditherPattern(g, 2, '#842070'); g.fillRect(0, 0, W, H); }
  }

  draw(g: Ctx, t: number) {
    const a = this.art;
    g.fillStyle = '#05061a'; g.fillRect(0, 0, W, H);
    if (!a) return;
    g.imageSmoothingEnabled = false;
    if (this.close) { this.drawClose(g, t); return; }
    const cam = Math.round(this.camera(t));
    this.layers(g, t, cam);
    g.drawImage(a.fore, -40 - Math.round((cam - 20) * 1.25), 0);
    // letterbox bars: this is a scene, not a walkabout
    g.fillStyle = '#05061a'; g.fillRect(0, 0, W, 10); g.fillRect(0, H - 10, W, 10);
    if (this.alert && Math.sin(t * 5) > 0) { g.fillStyle = ditherPattern(g, 2, '#842070'); g.fillRect(0, 0, W, H); }
  }
}
