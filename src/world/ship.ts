import { W, H, type Ctx } from '../engine/paint';
import { ditherPattern, type Scene } from '../engine/stage';
import { drawWalker, roomArt, type RoomArt, type WalkerId } from './assets';
import { drawGlint, drawSign, type Sign } from './signs';
import LAYOUT from './layout.json';

/**
 * The ark Elysium as a place you walk through. Each room is a painted pixel
 * set (sky, room, light, foreground layers from art/rooms.py) a few screens
 * wide; the camera follows you. Feet move freely over the floor band, so
 * people pass in front of and behind each other. Doors in the back wall lead
 * to other rooms; the ends of a hall lead on along the deck.
 */

export type Face = 'l' | 'r' | 'u' | 'd';
export interface DoorDef { id: string; x: number; to: string; toDoor: string; kind: 'edge' | 'door' | 'grand' | 'lift'; label: string }
export interface SpotDef { id: string; x: number; label: string; verb: string; /** Glimmers now and then (something to find). */ glint?: boolean; /** Floor-level (the glimmer sits low). */ low?: boolean }
export interface AreaDef { name: string; deck: string; w: number; doors: DoorDef[]; spots: SpotDef[] }
export const AREAS = LAYOUT.areas as unknown as Record<string, AreaDef>;
export const FLOOR = LAYOUT.floor as [number, number];
export type AreaId = keyof typeof LAYOUT.areas;

export interface Actor {
  key: string;
  who: WalkerId;
  area: string;
  x: number;
  y: number;
  face: Face;
  moving: boolean;
  name: string;
  color: string;
  /** A remote player (shown with a name tag). */
  peer?: boolean;
  /** NPC wandering. */
  range?: [number, number];
  wait?: number;
  goal?: { x: number; y: number } | null;
  speed?: number;
  /** Stop and face the player while talking. */
  hold?: boolean;
  bubble?: { text: string; until: number };
  seed?: number;
}

export type Target =
  | { kind: 'door'; x: number; label: string; verb: string; door: DoorDef }
  | { kind: 'spot'; x: number; label: string; verb: string; spot: SpotDef }
  | { kind: 'actor'; x: number; label: string; verb: string; actor: Actor };

const REACH = 22;
/** Floating sprites hover above their shadow. */
const FLOAT: Record<string, number> = { lumen: -6, kite: -6, planet: -16, fluffy: -12 };

/** What drifts in each room's air: dust in the lamplight, fireflies among the plants, sparks off the core. */
const AIR: Record<string, { n: number; cols: string[]; rise: number; size: number }> = {
  garden: { n: 26, cols: ['#d8f08a', '#a8f0a0', '#f6e6a0'], rise: -3, size: 2 },
  engineering: { n: 30, cols: ['#7ff2e0', '#c8fff4', '#55dcc6'], rise: 9, size: 1 },
};
const DUST = { n: 34, cols: ['#e8dcff', '#ffe8c0', '#c9b8f0'], rise: 2, size: 1 };

/** Motes for one room, seeded by its name so each room keeps its own. */
function motes(area: string, w: number) {
  let h = [...area].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 17);
  const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
  const air = AIR[area] ?? DUST;
  return { air, list: Array.from({ length: Math.round((air.n * w) / 640) }, () => ({ x: r() * w, y: 40 + r() * 170, ph: r() * 6.28, sp: 0.5 + r(), c: air.cols[Math.floor(r() * air.cols.length)], near: r() > 0.8 })) };
}

export class ShipScene implements Scene {
  area = 'concourse';
  private art: RoomArt | null = null;
  private loading = '';
  cam = 0;
  me: Actor;
  actors: Actor[] = [];
  /** No walking (dialogue open, menus). */
  locked = false;
  target: Target | null = null;
  /** Called when you arrive in a room. */
  onArea: ((area: string) => void) | null = null;
  /** Called when the target under you changes. */
  onTarget: ((t: Target | null) => void) | null = null;
  /** Called when you press E / click a target that is not a door. */
  onUse: ((t: Target) => void) | null = null;
  /** The usable spots of a hall (defaults to the layout's own). */
  spotsOf: ((area: string) => SpotDef[]) | null = null;
  /** A reason a door is shut, or null when it opens. */
  doorGuard: ((door: DoorDef) => string | null) | null = null;
  /** Called when a door refuses you. */
  onRefused: ((why: string) => void) | null = null;
  /** The mood of the ship: alarms, darkness. */
  mood: 'calm' | 'alert' | 'dark' = 'calm';
  /** Wayfinding signs in a hall (to the Council Chamber). */
  signsOf: ((area: string) => Sign[]) | null = null;
  private keys = new Set<string>();
  private walkTo: { x: number; y: number } | null = null;
  private fade = 0;
  private fadeDir = 0;
  private pending: (() => void) | null = null;
  private last = 0;
  private air: { area: string; m: ReturnType<typeof motes> } | null = null;

  constructor(me: Omit<Actor, 'area' | 'x' | 'y' | 'face' | 'moving'>) {
    this.me = { ...me, area: this.area, x: 300, y: 222, face: 'd', moving: false };
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.keys.clear());
  }

  get def() { return AREAS[this.area]; }

  private key(e: KeyboardEvent, down: boolean) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'ShiftLeft', 'ShiftRight'].includes(k)) {
      if (down) this.keys.add(k); else this.keys.delete(k);
      if (down && k.startsWith('Arrow') && !this.locked) e.preventDefault();
      if (down) this.walkTo = null;
    }
    if (down && k === 'KeyE' && !this.locked && !e.repeat) { if (this.target) { e.preventDefault(); this.use(this.target); } }
  }

  /** Let go of every key (the chat box took the keyboard): nobody keeps walking on their own. */
  releaseKeys() { this.keys.clear(); this.walkTo = null; this.me.moving = false; }

  /** Click/tap on the art: walk there (or to the thing clicked). */
  click(ax: number, ay: number) {
    if (this.locked) return;
    const wx = ax + this.cam;
    if (this.target && Math.abs(this.target.x - wx) < 14) { this.use(this.target); return; }
    this.walkTo = { x: wx, y: Math.max(FLOOR[0], Math.min(FLOOR[1], ay)) };
  }

  use(t: Target) {
    if (t.kind === 'door') this.through(t.door);
    else this.onUse?.(t);
  }

  /** Go to a room, arriving at one of its doors (or at x). */
  place(area: string, at: string | number, face: Face = 'd') {
    this.area = area;
    const d = AREAS[area];
    const door = typeof at === 'string' ? d.doors.find((q) => q.id === at) : null;
    let x = typeof at === 'number' ? at : door ? door.x : d.w / 2;
    if (door?.kind === 'edge') x = door.x < 100 ? 40 : d.w - 40;
    this.me.area = area;
    this.me.x = Math.max(20, Math.min(d.w - 20, x));
    this.me.y = door ? FLOOR[0] + 8 : 222;
    this.me.face = door?.kind === 'edge' ? (door.x < 100 ? 'r' : 'l') : face;
    this.cam = this.clampCam(this.me.x - W / 2);
    this.walkTo = null;
    void this.load();
    this.onArea?.(area);
  }

  private through(door: DoorDef) {
    if (this.fadeDir) return;
    const why = this.doorGuard?.(door);
    if (why) { this.onRefused?.(why); this.me.x += this.me.x < 100 ? 14 : this.me.x > this.def.w - 100 ? -14 : 0; return; }
    this.fadeDir = 1;
    this.pending = () => this.place(door.to, door.toDoor, 'd');
  }

  private async load() {
    const id = this.area;
    if (this.loading === id && this.art) return;
    this.loading = id;
    const art = await roomArt(id);
    if (this.area === id) this.art = art;
  }

  private clampCam(c: number) { return Math.max(0, Math.min(this.def.w - W, c)); }

  // ------------------------------------------------------------------ simulation

  private update(dt: number, t: number) {
    const me = this.me, d = this.def;
    let vx = 0, vy = 0;
    if (!this.locked && !this.fadeDir) {
      const k = this.keys;
      if (k.has('ArrowLeft') || k.has('KeyA')) vx -= 1;
      if (k.has('ArrowRight') || k.has('KeyD')) vx += 1;
      if (k.has('ArrowUp') || k.has('KeyW')) vy -= 1;
      if (k.has('ArrowDown') || k.has('KeyS')) vy += 1;
      if (!vx && !vy && this.walkTo) {
        const dx = this.walkTo.x - me.x, dy = this.walkTo.y - me.y;
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) this.walkTo = null;
        else { const L = Math.hypot(dx, dy); vx = dx / L; vy = dy / L * 0.9; }
      }
    }
    const run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const sp = run ? 120 : 68;
    if (vx || vy) {
      const L = Math.hypot(vx, vy);
      me.x += (vx / L) * sp * dt;
      me.y += (vy / L) * sp * dt * 0.55;
      me.face = Math.abs(vx) >= Math.abs(vy) * 0.8 ? (vx < 0 ? 'l' : 'r') : vy < 0 ? 'u' : 'd';
      me.moving = true;
    } else me.moving = false;
    me.y = Math.max(FLOOR[0], Math.min(FLOOR[1], me.y));
    // the ends of a hall lead on
    const edgeL = d.doors.find((q) => q.kind === 'edge' && q.x < 100);
    const edgeR = d.doors.find((q) => q.kind === 'edge' && q.x >= 100);
    if (me.x < 10 && edgeL && vx < 0) this.through(edgeL);
    if (me.x > d.w - 10 && edgeR && vx > 0) this.through(edgeR);
    me.x = Math.max(8, Math.min(d.w - 8, me.x));
    // camera eases toward you, a little ahead of where you face
    const ahead = me.face === 'l' ? -40 : me.face === 'r' ? 40 : 0;
    this.cam += (this.clampCam(me.x - W / 2 + ahead) - this.cam) * Math.min(1, dt * 4);
    // NPCs
    for (const a of this.actors) if (!a.peer) this.wander(a, dt, t);
    // what's in reach
    let best: Target | null = null, bd = REACH;
    // other players are easy to crowd around doors and seats: those come first
    const consider = (tg: Target) => {
      const dd = Math.abs(tg.x - me.x) + (tg.kind === 'actor' && tg.actor.peer ? 12 : 0);
      if (dd < bd) { bd = dd; best = tg; }
    };
    for (const a of this.actors) if (a.area === this.area && Math.abs(a.y - me.y) < 26) consider({ kind: 'actor', x: a.x, label: a.name, verb: a.peer ? 'Talk' : 'Talk', actor: a });
    for (const s of this.spotsOf ? this.spotsOf(this.area) : d.spots) consider({ kind: 'spot', x: s.x, label: s.label, verb: s.verb, spot: s });
    for (const q of d.doors) if (q.kind !== 'edge' && me.y < FLOOR[0] + 18) consider({ kind: 'door', x: q.x, label: q.label, verb: 'Enter', door: q });
    const tk = (x: Target | null) => (x ? `${x.kind}:${x.label}:${x.kind === 'actor' ? x.actor.key : ''}` : '');
    if (tk(best) !== tk(this.target)) { this.target = best; this.onTarget?.(best); }
    else this.target = best;
    // fades between rooms
    if (this.fadeDir) {
      this.fade += this.fadeDir * dt * 4;
      if (this.fade >= 1 && this.fadeDir > 0) { this.fade = 1; this.pending?.(); this.pending = null; this.fadeDir = -1; }
      if (this.fade <= 0 && this.fadeDir < 0) { this.fade = 0; this.fadeDir = 0; }
    }
  }

  private wander(a: Actor, dt: number, t: number) {
    if (a.hold) { a.moving = false; a.face = this.me.x < a.x ? 'l' : 'r'; return; }
    if (!a.range) return;
    if (!a.goal) {
      a.wait = (a.wait ?? 0) - dt;
      a.moving = false;
      if (a.wait <= 0) {
        const r = Math.abs(Math.sin(t * 13.7 + (a.seed ?? 0)));
        const r2 = Math.abs(Math.sin(t * 7.1 + (a.seed ?? 0) * 3));
        a.goal = { x: a.range[0] + r * (a.range[1] - a.range[0]), y: FLOOR[0] + 4 + r2 * (FLOOR[1] - FLOOR[0] - 8) };
      }
      return;
    }
    const dx = a.goal.x - a.x, dy = a.goal.y - a.y, L = Math.hypot(dx, dy);
    if (L < 2) { a.goal = null; a.wait = 2 + Math.abs(Math.sin(t + (a.seed ?? 1))) * 5; a.moving = false; a.face = 'd'; return; }
    const sp = a.speed ?? 40;
    a.x += (dx / L) * sp * dt; a.y += (dy / L) * sp * dt * 0.55;
    a.face = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'l' : 'r') : dy < 0 ? 'u' : 'd';
    a.moving = true;
  }

  // ------------------------------------------------------------------ drawing

  draw(g: Ctx, t: number) {
    const dt = Math.min(0.05, this.last ? t - this.last : 0.016);
    this.last = t;
    this.update(dt, t);
    if (this.loading !== this.area || !this.art) void this.load();
    const art = this.art;
    g.fillStyle = '#05061a';
    g.fillRect(0, 0, W, H);
    if (!art || art.def.id !== this.area) return;
    const cam = Math.round(this.cam);
    g.imageSmoothingEnabled = false;
    g.drawImage(art.img.sky, -Math.round(cam * 0.15), 0);
    g.drawImage(art.img.room, -cam, 0);
    for (const sg of this.signsOf?.(this.area) ?? []) { const sx = sg.x - cam; if (sx > -40 && sx < W + 40) drawSign(g, sx, 30, sg, t); }
    // people, back to front, each with a soft dithered shadow
    const here = [...this.actors.filter((a) => a.area === this.area), this.me].sort((a, b) => a.y - b.y);
    for (const a of here) {
      const sx = Math.round(a.x - cam), sy = Math.round(a.y);
      if (sx < -40 || sx > W + 40) continue;
      g.fillStyle = ditherPattern(g, 9, '#05061a');
      g.beginPath(); g.ellipse(sx, sy, 9, 2.5, 0, 0, Math.PI * 2); g.fill();
      drawWalker(g, a.who, sx, sy + (FLOAT[a.who] ?? 0), a.face, a.moving, t, a.seed ?? 0);
    }
    // the room's own light, breathing
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.85 + Math.sin(t * 2.3) * 0.05 + (Math.sin(t * 17) > 0.97 ? -0.15 : 0);
    g.drawImage(art.img.light, -cam, 0);
    // the air of the room: whole pixels drifting through the light
    if (this.air?.area !== this.area) this.air = { area: this.area, m: motes(this.area, this.def.w) };
    const { air, list } = this.air.m;
    for (const m of list) {
      const par = m.near ? 1.25 : 1, span = this.def.w * par;
      const x = Math.round(((((m.x + Math.sin(t * 0.3 * m.sp + m.ph) * 14 - cam * par) % span) + span) % span));
      const y = Math.round(40 + ((((m.y - 40 - t * air.rise * m.sp + Math.cos(t * 0.5 + m.ph) * 4) % 170) + 170) % 170));
      if (x > W) continue;
      const tw = Math.sin(t * (air === DUST ? 0.9 : 2.2) * m.sp + m.ph);
      if (tw < -0.2) continue;
      g.globalAlpha = 0.25 + 0.55 * tw;
      g.fillStyle = m.c;
      const sz = m.near ? air.size + 1 : air.size;
      g.fillRect(x, y, sz, sz);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.drawImage(art.img.fore, -Math.round(cam * 1.25), 0);
    // mood
    if (this.mood === 'alert') { g.fillStyle = ditherPattern(g, 2 + Math.round((Math.sin(t * 4) + 1) * 1.5), '#842070'); g.fillRect(0, 0, W, H); }
    if (this.mood === 'dark') { g.fillStyle = ditherPattern(g, 6, '#020310'); g.fillRect(0, 0, W, H); }
    // something worth a closer look glimmers, briefly, every few seconds
    for (const sp of this.spotsOf ? this.spotsOf(this.area) : []) {
      if (!sp.glint) continue;
      const h = [...sp.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
      const period = 5.5 + (h % 30) / 10;
      const k = ((t + (h % 97) / 13) % period) / 0.9;
      if (k < 1) drawGlint(g, Math.round(sp.x - cam + ((h >> 3) % 11) - 5), sp.low ? 196 + ((h >> 5) % 6) : 132 + ((h >> 5) % 40), k);
    }
    // the room fade
    if (this.fade > 0) {
      const k = Math.round(this.fade * 16);
      g.fillStyle = ditherPattern(g, k, '#05061a');
      g.fillRect(0, 0, W, H);
    }
  }

  /** Where an actor's head is on screen, in art pixels (for DOM name tags). */
  screenOf(a: Actor): [number, number] { return [a.x - this.cam, a.y - 64]; }
}


