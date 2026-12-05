import { drawArea, type AnimState } from '../art/ink/ship';
import { WALKER_INFO, frameAt, walker, type WalkerId } from '../art/ink/walkers';
import { audio } from '../engine/audio';
import type { Ctx } from '../engine/paint';
import type { Scene } from '../engine/stage';
import { el } from '../ui/dom';
import { AREAS, FLOOR, type AreaId, type DoorDef, type SpotDef } from './layout';

/**
 * Walking around the ark. One player character in a side-on lane: A/D or
 * the arrow keys to walk (Shift to run), E / W / Up / Enter / Space to talk,
 * use and go through doors. Doors slide open as anyone approaches; walking
 * off the end of a hall continues into the next room. NPCs wander, walk
 * between rooms by the doors, and stop to face you when you talk. Other
 * players appear as their envoys with their names over their heads.
 *
 * The controller only moves and draws people. What talking to someone or
 * using something *does* is up to the owner, through `onUse`.
 */

export interface Npc {
  key: string;
  who: WalkerId;
  area: AreaId;
  x: number;
  dir: 1 | -1;
  /** Where they like to stand in their current area. */
  range: [number, number];
  /** Where they are heading (another room, perhaps). */
  goal: { area: AreaId; range: [number, number] } | null;
  speed: number;
  /** Seconds left standing still before choosing a new spot. */
  wait: number;
  target: number;
  /** Talking to the player: stands and faces them. */
  busy: boolean;
  /** Name shown in the interaction prompt. */
  label: string;
  verb: string;
}

export interface Avatar { id: string; who: WalkerId; name: string; color: string; area: AreaId; x: number; dir: 1 | -1; moving: boolean; shownX: number }

export type Target =
  | { kind: 'npc'; npc: Npc }
  | { kind: 'spot'; spot: SpotDef }
  | { kind: 'door'; door: DoorDef };

interface Bubble { text: string; until: number }

const WALK = 150, RUN = 270, REACH = 64;
const NPC_REACH = 78;

export class Explore implements Scene {
  hd = true;
  area: AreaId = 'concourse';
  x = 1200;
  dir: 1 | -1 = 1;
  moving = false;
  running = false;
  camX = 0;
  /** No movement or interaction (a conversation or cutscene is running). */
  locked = false;
  npcs: Npc[] = [];
  avatars = new Map<string, Avatar>();
  /** Strings the rooms show on their screens. */
  data: Record<string, string> = {};
  alert = 0;
  /** Doors that will not open (e.g. the council doors before a session). */
  sealed = new Set<string>();
  onUse: ((t: Target) => void) | null = null;
  onArea: ((a: AreaId) => void) | null = null;
  onMove: (() => void) | null = null;
  private bubbles = new Map<string, Bubble>();
  private doors: Record<string, number> = {};
  private held = { left: false, right: false, run: false };
  private fade = 0;
  private transit: { door: DoorDef; t: number; switched: boolean } | null = null;
  private last = -1;
  private now = 0;
  private walkT = 0;
  private banner = { text: '', sub: '', at: -10 };
  private target: Target | null = null;
  private touch = el('div', 'touchpad no-advance');
  private disposers: (() => void)[] = [];

  constructor(public me: WalkerId, hudRoot: HTMLElement) {
    const key = (down: boolean) => (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT')) return;
      switch (e.code) {
        case 'KeyA': case 'ArrowLeft': this.held.left = down; break;
        case 'KeyD': case 'ArrowRight': this.held.right = down; break;
        case 'ShiftLeft': case 'ShiftRight': this.held.run = down; break;
        case 'KeyE': case 'KeyW': case 'ArrowUp': case 'Enter': case 'Space':
          if (down && !e.repeat && this.use()) e.preventDefault();
          return;
        default: return;
      }
      if (!this.locked) e.preventDefault();
    };
    const kd = key(true), ku = key(false);
    const blur = () => { this.held.left = this.held.right = this.held.run = false; };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    this.disposers.push(() => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); });
    // Touch: hold ◀ ▶ to walk, tap ● to use.
    const pad = (cls: string, label: string, on: (d: boolean) => void) => {
      const b = el('button', `pad ${cls}`, label);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); on(true); });
      const up = () => on(false);
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
      return b;
    };
    this.touch.append(
      pad('pad-l', '◀', (d) => { this.held.left = d; }),
      pad('pad-r', '▶', (d) => { this.held.right = d; }),
      pad('pad-use', 'USE', (d) => { if (d) this.use(); }),
    );
    hudRoot.appendChild(this.touch);
  }

  dispose() { this.disposers.forEach((d) => d()); this.touch.remove(); }

  /** Show or hide the walking controls (hidden during conversations and cutscenes). */
  set controls(on: boolean) { this.touch.classList.toggle('hidden', !on); }

  /** Put the player somewhere, facing into the room. */
  place(area: AreaId, x: number, dir: 1 | -1 = 1) {
    this.area = area; this.x = x; this.dir = dir;
    this.camX = this.camFor(x);
    this.doors = {};
    this.showBanner();
    this.onArea?.(area);
  }

  say(key: string, text: string, secs = 4) { this.bubbles.set(key, { text, until: clock() + secs }); }

  private showBanner() { const a = AREAS[this.area]; this.banner = { text: a.name, sub: a.deck, at: clock() }; }

  private camFor(x: number) { return Math.max(0, Math.min(AREAS[this.area].w - 960, x - 480 + this.dir * 70)); }

  /** Use whatever is in front of the player. Returns true if something happened. */
  use(): boolean {
    if (this.locked || this.transit || !this.target) return false;
    const t = this.target;
    if (t.kind === 'door') { this.enter(t.door); return true; }
    if (t.kind === 'npc') { t.npc.dir = this.x < t.npc.x ? -1 : 1; this.dir = this.x < t.npc.x ? 1 : -1; }
    this.held.left = this.held.right = false;
    this.onUse?.(t);
    return true;
  }

  private enter(d: DoorDef) {
    if (this.sealed.has(`${this.area}.${d.id}`)) { audio.sfx('glitch'); this.say('me', 'Sealed.', 1.5); return; }
    audio.sfx('whoosh');
    this.transit = { door: d, t: 0, switched: false };
  }

  // ---- simulation ------------------------------------------------------------

  private step(dt: number) {
    const a = AREAS[this.area];
    // transitions: fade out, switch rooms, fade in
    if (this.transit) {
      const tr = this.transit;
      tr.t += dt;
      this.fade = tr.switched ? Math.max(0, 1 - (tr.t - 0.3) / 0.3) : Math.min(1, tr.t / 0.3);
      if (!tr.switched && tr.t >= 0.3) {
        const dest = AREAS[tr.door.to], door = dest.doors.find((d) => d.id === tr.door.toDoor)!;
        const inward: 1 | -1 = door.x < dest.w / 2 ? 1 : -1;
        tr.switched = true;
        this.place(tr.door.to, door.kind === 'edge' ? door.x + inward * 70 : door.x, door.kind === 'edge' ? inward : this.dir);
        if (door.kind !== 'edge') this.doors[door.id] = 1;
      }
      if (tr.switched && tr.t >= 0.6) { this.transit = null; this.fade = 0; }
    }
    // the player
    const dirIn = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0);
    const can = !this.locked && !this.transit;
    this.moving = can && dirIn !== 0;
    this.running = this.moving && this.held.run;
    if (this.moving) {
      this.dir = dirIn > 0 ? 1 : -1;
      const nx = this.x + dirIn * (this.running ? RUN : WALK) * dt;
      const left = a.doors.find((d) => d.kind === 'edge' && d.x < a.w / 2);
      const right = a.doors.find((d) => d.kind === 'edge' && d.x > a.w / 2);
      const lo = left ? left.x : 50, hi = right ? right.x : a.w - 50;
      if (nx <= lo && left) { this.x = lo; this.enter(left); }
      else if (nx >= hi && right) { this.x = hi; this.enter(right); }
      else this.x = Math.max(lo, Math.min(hi, nx));
      this.walkT += dt * (this.running ? 1.6 : 1);
      this.onMove?.();
    }
    const cam = this.camFor(this.x);
    this.camX += (cam - this.camX) * Math.min(1, dt * 6);
    // NPCs
    for (const n of this.npcs) this.stepNpc(n, dt);
    // remote players glide to where they were last heard
    for (const av of this.avatars.values()) av.shownX += (av.x - av.shownX) * Math.min(1, dt * 8);
    // doors open for whoever is near
    for (const d of a.doors) {
      if (d.kind === 'edge') continue;
      const near = !this.sealed.has(`${this.area}.${d.id}`) && (Math.abs(this.x - d.x) < 120
        || this.npcs.some((n) => n.area === this.area && Math.abs(n.x - d.x) < 90)
        || [...this.avatars.values()].some((v) => v.area === this.area && Math.abs(v.shownX - d.x) < 90));
      const o = this.doors[d.id] ?? 0;
      const to = near ? 1 : 0;
      if (o !== to) { this.doors[d.id] = to > o ? Math.min(1, o + dt * 2.6) : Math.max(0, o - dt * 2); }
    }
    // what's in front of us?
    this.target = can ? this.findTarget() : null;
  }

  private findTarget(): Target | null {
    const a = AREAS[this.area];
    let best: Target | null = null, bd = 1e9;
    const consider = (t: Target, x: number, reach: number) => {
      const d = Math.abs(x - this.x);
      const facing = (x - this.x) * this.dir >= -12;
      // People come first: talking beats reading a terminal at the same distance.
      const score = d + (facing ? 0 : 40) - (t.kind === 'npc' ? 30 : 0);
      if (d < reach && score < bd) { bd = score; best = t; }
    };
    for (const n of this.npcs) if (n.area === this.area) consider({ kind: 'npc', npc: n }, n.x, NPC_REACH);
    for (const s of a.spots) consider({ kind: 'spot', spot: s }, s.x, REACH);
    for (const d of a.doors) if (d.kind !== 'edge') consider({ kind: 'door', door: d }, d.x, d.kind === 'grand' ? 90 : 60);
    return best;
  }

  private stepNpc(n: Npc, dt: number) {
    if (n.busy) return;
    // heading somewhere else: walk to the door that leads there
    if (n.goal && n.goal.area !== n.area) {
      const door = route(n.area, n.goal.area);
      if (!door) { n.area = n.goal.area; n.x = (n.goal.range[0] + n.goal.range[1]) / 2; return; }
      const visible = n.area === this.area;
      if (!visible) {
        // off-screen: they get there a little faster
        n.x += Math.sign(door.x - n.x) * n.speed * 1.6 * dt;
        if (Math.abs(n.x - door.x) < 8) this.arrive(n, door);
        return;
      }
      n.dir = door.x > n.x ? 1 : -1;
      n.x += n.dir * n.speed * dt;
      if (Math.abs(n.x - door.x) < 6) this.arrive(n, door);
      return;
    }
    if (n.goal) { n.range = n.goal.range; n.goal = null; n.wait = 0; n.target = n.x; }
    if (Math.abs(n.target - n.x) > 3) {
      n.dir = n.target > n.x ? 1 : -1;
      n.x += n.dir * n.speed * dt;
      if ((n.target - n.x) * n.dir < 0) n.x = n.target;
      return;
    }
    n.wait -= dt;
    if (n.wait <= 0) {
      n.target = n.range[0] + Math.random() * (n.range[1] - n.range[0]);
      n.wait = 3 + Math.random() * 7;
      // sometimes, just turn and look the other way
      if (Math.random() < 0.3) { n.target = n.x; n.dir = n.dir === 1 ? -1 : 1; }
    }
  }

  private arrive(n: Npc, door: DoorDef) {
    const dest = AREAS[door.to], to = dest.doors.find((d) => d.id === door.toDoor)!;
    n.area = door.to;
    n.x = to.kind === 'edge' ? to.x + (to.x < dest.w / 2 ? 40 : -40) : to.x;
    n.target = n.x;
  }

  /** Send an NPC somewhere (they walk there through the doors). */
  send(n: Npc, area: AreaId, range: [number, number]) {
    if (n.area === area) { n.range = range; n.target = range[0] + Math.random() * (range[1] - range[0]); n.wait = 2; return; }
    n.goal = { area, range };
  }

  // ---- drawing ---------------------------------------------------------------

  draw(g: Ctx, t: number) {
    // The scene clock restarts whenever the ship is shown again: never step backwards.
    const dt = this.last < 0 || t < this.last ? 0 : Math.min(0.05, t - this.last);
    this.last = t; this.now = clock();
    this.step(dt);
    const anim: AnimState = { doors: this.doors, alert: this.alert, data: this.data };
    drawArea(g, t, { id: this.area, camX: this.camX, anim, actors: (gg) => this.actors(gg, t) });
    this.overlay(g);
  }

  private actors(g: Ctx, t: number) {
    const draws: { x: number; z: number; fn: () => void }[] = [];
    for (const n of this.npcs) {
      if (n.area !== this.area) continue;
      const moving = !n.busy && (Math.abs(n.target - n.x) > 3 || (!!n.goal && n.goal.area !== n.area));
      draws.push({ x: n.x, z: 0, fn: () => this.person(g, n.who, n.x, n.dir, moving, t, hashSeed(n.key)) });
    }
    for (const av of this.avatars.values()) {
      if (av.area !== this.area) continue;
      draws.push({ x: av.shownX, z: 1, fn: () => { this.person(g, av.who, av.shownX, av.dir, av.moving, t, hashSeed(av.id)); this.nameTag(g, av.name, av.color, av.shownX, av.who); } });
    }
    draws.push({ x: this.x, z: 2, fn: () => this.person(g, this.me, this.x, this.dir, this.moving, this.moving ? this.walkT : t, 0) });
    draws.sort((a, b) => a.z - b.z);
    for (const d of draws) d.fn();
    // speech bubbles and the prompt sit over everyone
    for (const [key, b] of this.bubbles) {
      if (b.until < this.now) { this.bubbles.delete(key); continue; }
      const x = key === 'me' ? this.x : this.npcs.find((n) => n.key === key && n.area === this.area)?.x ?? (this.avatars.get(key)?.area === this.area ? this.avatars.get(key)!.shownX : null);
      const who = key === 'me' ? this.me : this.npcs.find((n) => n.key === key)?.who ?? this.avatars.get(key)?.who;
      if (x == null || !who) continue;
      this.bubble(g, b.text, x, headY(who) - 22, Math.min(1, (b.until - this.now) * 3));
    }
    if (this.target && !this.locked) this.prompt(g, this.target, t);
  }

  private person(g: Ctx, who: WalkerId, x: number, dir: 1 | -1, moving: boolean, t: number, seed: number) {
    const fr = walker(who, frameAt(t, moving, seed));
    const floats = WALKER_INFO[who].floats;
    const bob = floats ? Math.round(Math.sin(t * 2 + seed) * 4) - 14 : 0;
    // contact shadow
    g.fillStyle = 'rgba(5,6,26,0.45)';
    g.beginPath(); g.ellipse(Math.round(x), FLOOR + 2, floats ? 22 : 30, 6, 0, 0, Math.PI * 2); g.fill();
    g.save();
    g.translate(Math.round(x), 0);
    if (dir < 0) g.scale(-1, 1);
    g.drawImage(fr, -Math.round(fr.width / 2), FLOOR - fr.height + 4 + bob);
    g.restore();
  }

  private nameTag(g: Ctx, name: string, color: string, x: number, who: WalkerId) {
    g.font = '600 13px "Pixelify Sans", monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(name).width + 14, y = headY(who) - 8;
    g.fillStyle = 'rgba(10,12,46,0.85)'; roundRect(g, x - w / 2, y - 9, w, 18, 5); g.fill();
    g.strokeStyle = color; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#f4ecff'; g.fillText(name, x, y + 1);
  }

  private bubble(g: Ctx, text: string, x: number, y: number, a: number) {
    g.save(); g.globalAlpha = a;
    g.font = '14px "Pixelify Sans", monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines = wrap(g, text, 220);
    const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 20, h = lines.length * 17 + 10;
    const bx = Math.max(this.camX + 8 + w / 2, Math.min(this.camX + 952 - w / 2, x));
    g.fillStyle = '#f4ecff'; roundRect(g, bx - w / 2, y - h, w, h, 7); g.fill();
    g.beginPath(); g.moveTo(x - 6, y - 1); g.lineTo(x + 6, y - 1); g.lineTo(x, y + 8); g.fill();
    g.fillStyle = '#0e155e';
    lines.forEach((l, i) => g.fillText(l, bx, y - h + 14 + i * 17));
    g.restore();
  }

  private prompt(g: Ctx, tg: Target, t: number) {
    const x = tg.kind === 'npc' ? tg.npc.x : tg.kind === 'spot' ? tg.spot.x : tg.door.x;
    const y = tg.kind === 'npc' ? headY(tg.npc.who) - 30 : tg.kind === 'door' ? FLOOR - (tg.door.kind === 'grand' ? 300 : 224) : FLOOR - 210;
    const verb = tg.kind === 'npc' ? `${tg.npc.verb} · ${tg.npc.label}` : tg.kind === 'spot' ? `${tg.spot.verb} · ${tg.spot.label}` : `${tg.door.kind === 'lift' ? 'Ride the lift' : 'Enter'} · ${AREAS[tg.door.to].name}`;
    g.font = '600 14px "Pixelify Sans", monospace';
    g.textAlign = 'left'; g.textBaseline = 'middle';
    const tw = g.measureText(verb).width, w = tw + 44, bob = Math.round(Math.sin(t * 4) * 2);
    const bx = Math.round(Math.max(this.camX + 8, Math.min(this.camX + 952 - w, x - w / 2))), by = Math.round(y + bob);
    g.fillStyle = 'rgba(10,12,46,0.9)'; roundRect(g, bx, by - 13, w, 26, 13); g.fill();
    g.strokeStyle = '#caa9f3'; g.lineWidth = 1.5; g.stroke();
    // the key cap
    g.fillStyle = '#caa9f3'; roundRect(g, bx + 5, by - 9, 20, 18, 4); g.fill();
    g.fillStyle = '#0e155e'; g.font = '700 12px Silkscreen, monospace'; g.textAlign = 'center';
    g.fillText(this.touchy ? '●' : 'E', bx + 15, by + 1);
    g.fillStyle = '#f4ecff'; g.font = '600 14px "Pixelify Sans", monospace'; g.textAlign = 'left';
    g.fillText(verb, bx + 32, by + 1);
  }

  private get touchy() { return matchMedia('(pointer: coarse)').matches; }

  private overlay(g: Ctx) {
    // room name as you walk in
    const age = this.now - this.banner.at;
    if (age < 3) {
      const a = age < 0.4 ? age / 0.4 : age > 2.3 ? Math.max(0, (3 - age) / 0.7) : 1;
      g.save(); g.globalAlpha = a;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '700 13px Silkscreen, monospace'; g.fillStyle = '#caa9f3';
      g.fillText(this.banner.sub, 480, 92);
      g.font = '600 34px "Pixelify Sans", monospace';
      g.fillStyle = '#0e155e'; g.fillText(this.banner.text, 482, 124);
      g.fillStyle = '#f4ecff'; g.fillText(this.banner.text, 480, 122);
      g.fillStyle = '#b37ad4'; g.fillRect(480 - 60, 146, 120, 2);
      g.restore();
    }
    if (this.fade > 0) { g.fillStyle = `rgba(5,6,26,${this.fade})`; g.fillRect(0, 0, 960, 540); }
  }
}

// ---------------------------------------------------------------------------

/** The first door to take from one area toward another (breadth-first over the ark). */
export function route(from: AreaId, to: AreaId): DoorDef | null {
  if (from === to) return null;
  const prev = new Map<AreaId, { area: AreaId; door: DoorDef }>();
  const q: AreaId[] = [from];
  const seen = new Set<AreaId>([from]);
  while (q.length) {
    const a = q.shift()!;
    for (const d of AREAS[a].doors) {
      if (seen.has(d.to)) continue;
      seen.add(d.to); prev.set(d.to, { area: a, door: d }); q.push(d.to);
      if (d.to === to) {
        let cur: AreaId = to, step = prev.get(cur)!;
        while (step.area !== from) { cur = step.area; step = prev.get(cur)!; }
        return step.door;
      }
    }
  }
  return null;
}

/** Wall-clock seconds (bubbles and banners outlive scene changes). */
const clock = () => performance.now() / 1000;

const headY = (who: WalkerId) => FLOOR - (WALKER_INFO[who].floats ? 196 : who === 'oru' ? 150 : 176);
const hashSeed = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 997; return h / 97; };

function roundRect(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function wrap(g: Ctx, text: string, max: number) {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (g.measureText(t).width > max && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out.slice(0, 4);
}
