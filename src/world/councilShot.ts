import { W, H, type Ctx } from '../engine/paint';
import { ditherPattern, type Scene } from '../engine/stage';
import { ALIAS } from '../art/ink/people';
import { drawWalker, roomArt, type RoomArt, type WalkerId } from './assets';
import type { Face } from './ship';

/**
 * Wide shots of the council in session, in the chamber's own pixel art:
 * the round table seen from the side, the envoys at it from every angle
 * (backs to the camera in the foreground, profiles at the ends, faces across
 * the table), the rose window behind. `shot` picks the camera:
 *   wide      the whole table, slow drift
 *   shoulder  low over your own envoy's shoulder, toward the others
 *   window    up at the rose window and the crisis beyond it
 * Seats light in their power's colour as votes are revealed.
 */

/** A seat at the table: a delegate (by player id) and the sprite they wear. */
export interface SeatDef { id: string; who: WalkerId; color: string }
type Speaker = string;
type FactionId = string;
const WALKERS = new Set(['varga', 'halloran', 'quill', 'oru', 'lumen', 'kite', 'ilse', 'bram', 'tamsin', 'dov', 'nim', 'pell', 'zib', 'pip', 'planet', 'fluffy', 'shroom']);
function speakerWalker(who: Speaker): WalkerId | null { const w = ALIAS[who] ?? who; return WALKERS.has(w) ? (w as WalkerId) : null; }

interface Place { x: number; y: number; face: Face }
// Five places around the table (x in room pixels): two in the foreground with their backs to us,
// one at each end in profile, one across the table facing us.
const PLACES: Place[] = [
  { x: 236, y: 252, face: 'u' },
  { x: 404, y: 252, face: 'u' },
  { x: 196, y: 214, face: 'r' },
  { x: 446, y: 214, face: 'l' },
  { x: 320, y: 206, face: 'd' },
];

export class CouncilShot implements Scene {
  private art: RoomArt | null = null;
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
    this.close = close; void roomArt('council').then((a) => { this.art = a; }); }

  /** Seats: your envoy takes the first foreground place, the rest fill in. */
  private seating(): [FactionId, Place][] {
    const ids = this.seats.map((x) => x.id);
    const order = this.me && ids.includes(this.me) ? [this.me, ...ids.filter((f) => f !== this.me)] : ids;
    return order.slice(0, PLACES.length).map((f, i) => [f, PLACES[i]]);
  }

  private walker(id: string): WalkerId { return this.seats.find((x) => x.id === id)?.who ?? 'kite'; }
  private seatNo(id: string) { return Math.max(0, this.seats.findIndex((x) => x.id === id)); }

  /** Where a seat's head is on screen right now (art pixels), for DOM tags. */
  headOf(f: FactionId, t: number): [number, number] {
    const [cam, zoomY] = this.camera(t);
    const p = this.seating().find(([g]) => g === f)?.[1] ?? PLACES[0];
    return [p.x - cam, p.y - 62 - zoomY];
  }

  private camera(t: number): [number, number] {
    if (this.shot === 'shoulder') return [this.me ? Math.max(0, Math.min(720 - W, 236 - 120)) : 80, 0];
    if (this.shot === 'window') return [300 - W / 2 + Math.sin(t * 0.2) * 6, 0];
    return [80 + Math.sin(t * 0.15) * 14, 0];
  }

  private sky(g: Ctx, t: number, cam: number) {
    const a = this.art!;
    if (!this.view) { g.drawImage(a.img.sky, -Math.round(cam * 0.15), 0); return; }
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

  private drawClose(g: Ctx, t: number) {
    const a = this.art!;
    const f = this.focus;
    const wf = f ? speakerWalker(f.who) : null;
    // the camera rests on the speaker's place at the table
    const seat = this.focusSeat ? this.seating().find(([g2]) => g2 === this.focusSeat) : undefined;
    const target = seat ? seat[1].x : 320;
    const cam = Math.round(Math.max(0, Math.min(a.def.w - W, target - W / 2 + Math.sin(t * 0.12) * 4)));
    this.sky(g, t, cam);
    g.drawImage(a.img.room, -cam, 0);
    // everyone else at the table, small and dim behind
    for (const [fa, p] of this.seating().sort((p, q) => p[1].y - q[1].y)) {
      if (this.absent.includes(fa) || fa === this.focusSeat) continue;
      drawWalker(g, this.walker(fa), p.x - cam, p.y, p.face, false, t, this.seatNo(fa) * 3);
    }
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (0.85 + Math.sin(t * 2.1) * 0.06) * (1 - this.age * 0.5);
    g.drawImage(a.img.light, -cam, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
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
    g.drawImage(a.img.fore, -Math.round(cam * 1.25), 0);
    g.fillStyle = '#05061a'; g.fillRect(0, 0, W, 10); g.fillRect(0, H - 10, W, 10);
    if (this.alert && Math.sin(t * 5) > 0) { g.fillStyle = ditherPattern(g, 2, '#842070'); g.fillRect(0, 0, W, H); }
  }

  draw(g: Ctx, t: number) {
    const a = this.art;
    g.fillStyle = '#05061a'; g.fillRect(0, 0, W, H);
    if (!a) return;
    g.imageSmoothingEnabled = false;
    if (this.close) { this.drawClose(g, t); return; }
    const [camF] = this.camera(t);
    const cam = Math.round(camF);
    this.sky(g, t, cam);
    g.drawImage(a.img.room, -cam, 0);
    const seats = this.seating().sort((p, q) => p[1].y - q[1].y);
    for (const [f, p] of seats) {
      if (this.absent.includes(f)) continue;
      const x = p.x - cam;
      const litAt = this.lit[f];
      if (litAt !== undefined || this.speaker === f) {
        g.fillStyle = ditherPattern(g, this.speaker === f ? 6 : 8, this.seats.find((x) => x.id === f)?.color ?? '#caa9f3');
        g.beginPath(); g.ellipse(x, p.y, 16, 4, 0, 0, Math.PI * 2); g.fill();
      } else {
        g.fillStyle = ditherPattern(g, 9, '#05061a');
        g.beginPath(); g.ellipse(x, p.y, 10, 3, 0, 0, Math.PI * 2); g.fill();
      }
      drawWalker(g, this.walker(f), x, p.y, p.face, false, t, this.seatNo(f) * 3);
    }
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.85 + Math.sin(t * 2.1) * 0.06;
    g.drawImage(a.img.light, -cam, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.drawImage(a.img.fore, -Math.round(cam * 1.25), 0);
    if (this.shot === 'shoulder') {
      // a dark shoulder in the immediate foreground
      g.fillStyle = '#05061a';
      g.beginPath(); g.ellipse(70, H + 40, 120, 90, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = ditherPattern(g, 8, '#05061a'); g.fillRect(0, 0, W, 14); g.fillRect(0, H - 14, W, 14);
    }
    // letterbox bars: this is a scene, not a walkabout
    g.fillStyle = '#05061a'; g.fillRect(0, 0, W, 10); g.fillRect(0, H - 10, W, 10);
    if (this.alert && Math.sin(t * 5) > 0) { g.fillStyle = ditherPattern(g, 2, '#842070'); g.fillRect(0, 0, W, H); }
  }
}
