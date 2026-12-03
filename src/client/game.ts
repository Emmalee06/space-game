import { ABILITIES, CHARACTERS, COMBOS, type AbilityId } from '../content/characters';
import { NPCS, npcPos, type NpcDef } from '../content/npcs';
import { CHAPTERS } from '../content/scenario';
import { audio } from '../engine/audio';
import { rect, type Ctx } from '../engine/paint';
import type { View } from '../engine/screen';
import { bakeNebula, Starfield } from '../art/sky';
import { R } from '../art/palette';
import { bakeLightMap, bakeShip, drawArchiveDoor, drawObjLive, objSprite } from '../art/ship';
import { CH, CW, FOOT_X, FOOT_Y, charSprite, drawBehind, drawFront, drawShadow, npcSprite, type Look } from '../art/sprites';
import type { Room } from '../net/room';
import type { GameState, PlayerState } from '../sim/types';
import {
  COUNCIL_SEATS, DOORS, MAP_H, MAP_W, OBJECTS, SECTOR, SPAWNS, TILE, dist, moveWithCollision, nearObject, roomAt,
  type ObjDef, type RoomDef, type SectorId,
} from '../world/map';
import { Hud } from '../ui/hud';

/**
 * The in-game client: your own movement (instant, local), everyone else's
 * (interpolated from the network), the camera, what you're standing next to,
 * and drawing the ship.
 */

const SPEED = 86; // px per second
const POS_HZ = 12;

export type Target =
  | { kind: 'npc'; npc: NpcDef; x: number; y: number }
  | { kind: 'obj'; obj: ObjDef; x: number; y: number }
  | { kind: 'player'; p: PlayerState; x: number; y: number }
  | { kind: 'door'; x: number; y: number };

export interface Channel {
  kind: string; // claim | repair | core | invent
  label: string;
  dur: number;
  t: number;
  hold: boolean; // cancelled when E is released
  done: () => void;
}

interface Drawable { y: number; draw: (g: Ctx) => void }

export class GameClient implements View {
  x = 0; y = 0; dir = 0; moving = false; walkT = 0;
  camX = 0; camY = 0;
  keys = new Set<string>();
  channel: Channel | null = null;
  target: Target | null = null;
  /** Input is blocked while a panel (dialogue, council, chat, journal) is open. */
  frozen = false;
  private ship = bakeShip();
  private light = bakeLightMap();
  private nebula: HTMLCanvasElement;
  private stars: Starfield;
  private lastSent = 0;
  private lastRoom: RoomDef | null = null;
  readonly hud: Hud;
  placed = false;
  private seatTaken = -1;

  constructor(readonly room: Room, uiRoot: HTMLElement) {
    this.nebula = bakeNebula({ seed: 7, w: 760, h: 180, ramp: R.deep, base: R.space, scale: 0.008, coverage: 0.42, mask: (x, y) => 0.4 + 0.8 * (1 - Math.abs(y - 0.6)) * (0.6 + 0.4 * Math.sin(x * 5)) });
    this.stars = new Starfield(11, 120, 760, 180);
    this.hud = new Hud(this, uiRoot);
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => { this.keys.clear(); this.cancelChannel(); });
  }

  get state(): GameState | null { return this.room.state; }
  get mePlayer(): PlayerState | undefined { return this.state?.players.find((p) => p.id === this.room.id); }
  hostNow() { return this.room.hostNow(); }
  npcTime() { return this.state ? (this.hostNow() - this.state.epoch) / 1000 : 0; }

  /** Place the player at their spawn (first frame) or council seat. */
  placeAtSpawn() {
    const me = this.mePlayer;
    if (!me) return;
    const [x, y] = SPAWNS[me.seat % SPAWNS.length];
    this.x = x; this.y = y; this.dir = 0;
    this.placed = true;
  }
  placeAtSeat() {
    const me = this.mePlayer;
    if (!me) return;
    const [x, y] = COUNCIL_SEATS[me.seat % COUNCIL_SEATS.length];
    this.x = x; this.y = y; this.dir = me.seat < 2 ? (me.seat === 0 ? 2 : 1) : 3;
    this.seatTaken = me.seat;
    this.sendPos(true);
  }

  // ---- input ---------------------------------------------------------------

  private onKey(e: KeyboardEvent, down: boolean) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (down) this.keys.add(k); else this.keys.delete(k);
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!down) {
      if ((k === 'e' || k === ' ') && this.channel?.hold) this.cancelChannel();
      return;
    }
    if (e.repeat) return;
    if (this.hud.handleKey(k)) return; // panels get first pick
    if (this.frozen || this.state?.phase !== 'explore') return;
    if (k === 'e' || k === ' ') this.interact();
    else if (k === '1' || k === '2' || k === '3') this.useAbility(Number(k) - 1);
    else if (k === '4') this.hud.teamMenu();
  }

  // ---- update --------------------------------------------------------------

  private update(dt: number) {
    const s = this.state;
    if (!s) return;
    if (!this.placed) this.placeAtSpawn();
    if (s.phase === 'council' && this.seatTaken !== this.mePlayer?.seat) this.placeAtSeat();
    if (s.phase !== 'council') this.seatTaken = -1;

    const canMove = s.phase === 'explore' && !this.frozen;
    let dx = 0, dy = 0;
    if (canMove) {
      if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) dx += 1;
      if (this.keys.has('w') || this.keys.has('arrowup')) dy -= 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) dy += 1;
    }
    this.moving = dx !== 0 || dy !== 0;
    if (this.moving) {
      const n = Math.hypot(dx, dy);
      [this.x, this.y] = moveWithCollision(this.x, this.y, (dx / n) * SPEED * dt, (dy / n) * SPEED * dt, this.unlocked());
      this.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
      this.walkT += dt;
      if (this.channel) this.cancelChannel();
    } else this.walkT = 0;

    // Channels (hold-to-claim etc.)
    if (this.channel) {
      this.channel.t += dt;
      if (this.channel.hold && !this.keys.has('e') && !this.keys.has(' ')) this.cancelChannel();
      else if (this.channel.t >= this.channel.dur) { const c = this.channel; this.channel = null; c.done(); audio.sfx('confirm'); }
    }

    this.sendPos(false);
    this.target = s.phase === 'explore' && !this.frozen ? this.findTarget() : null;

    // Entering a room
    const r = roomAt(this.x, this.y);
    if (r && r !== this.lastRoom && !r.id.startsWith('corridor')) this.hud.roomTitle(r);
    if (r) this.lastRoom = r;
  }

  unlocked(): Set<string> {
    const s = this.state;
    return new Set(s && s.doorOpenUntil > this.hostNow() ? ['archive'] : []);
  }

  private sendPos(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastSent < 1000 / POS_HZ) return;
    // Idle players still heartbeat twice a second.
    if (!force && !this.moving && !this.channel && now - this.lastSent < 500) return;
    this.lastSent = now;
    const c = this.channel ? [this.channel.kind, Math.min(1, this.channel.t / this.channel.dur)] as [string, number] : undefined;
    this.room.sendPos(this.x, this.y, this.dir, this.moving, c);
  }

  startChannel(c: Omit<Channel, 't'>) {
    this.channel = { ...c, t: 0 };
    audio.sfx('select');
  }
  cancelChannel() { this.channel = null; }

  // ---- targeting -----------------------------------------------------------

  private findTarget(): Target | null {
    const s = this.state!;
    let best: Target | null = null, bd = 1e9;
    const consider = (t: Target, d: number) => { if (d < bd) { bd = d; best = t; } };
    const nt = this.npcTime();
    for (const n of NPCS) {
      const [nx, ny] = npcPos(n, nt);
      const d = dist(this.x, this.y, nx, ny);
      if (d < 28) consider({ kind: 'npc', npc: n, x: nx, y: ny }, d);
    }
    for (const o of OBJECTS) {
      if (!o.label) continue;
      if (nearObject(o, this.x, this.y)) consider({ kind: 'obj', obj: o, x: o.x, y: o.y - Math.max(10, o.ch) }, dist(this.x, this.y, o.x, o.y) * (o.kind === 'console' ? 0.4 : 0.9));
    }
    for (const p of s.players) {
      if (p.id === this.room.id) continue;
      const smp = this.room.sampleOther(p.id);
      if (!smp) continue;
      const d = dist(this.x, this.y, smp.x, smp.y);
      if (d < 30) consider({ kind: 'player', p, x: smp.x, y: smp.y }, d + 4);
    }
    const door = DOORS.find((d) => d.locked)!;
    if (s.doorOpenUntil <= this.hostNow()) {
      const cx = (door.x + 1) * TILE;
      for (const yy of [door.y * TILE, (door.y + door.h) * TILE]) {
        const d = dist(this.x, this.y, cx, yy);
        if (d < 26) consider({ kind: 'door', x: cx, y: yy }, d);
      }
    }
    return best;
  }

  /** What pressing E will do, for the prompt. */
  promptFor(t: Target): string {
    const s = this.state!;
    const me = this.mePlayer!;
    switch (t.kind) {
      case 'npc': return `Talk to ${t.npc.name}`;
      case 'player': return `${t.p.disguiseUntil > this.hostNow() ? 'Someone' : t.p.name}`;
      case 'door': return me.char === 'milo' ? 'Hack the archive door' : me.keycard ? 'Swipe keycard' : 'Locked: Restricted Archive';
      case 'obj': {
        const o = t.obj;
        if (o.sector) {
          const sec = s.sectors[o.sector];
          if (o.sector === 'relay' && s.relayDown) return 'Dead console (the relay core is down)';
          if (sec.sabotagedUntil > this.hostNow()) return `Hold E: repair ${SECTOR[o.sector].name}`;
          if (sec.owner === me.id) return `You hold the ${SECTOR[o.sector].name}`;
          return sec.owner ? `Hold E: take ${SECTOR[o.sector].name}` : `Hold E: claim ${SECTOR[o.sector].name}`;
        }
        if (o.id === 'relaycore' && s.relayDown) return 'Hold E: repair the relay core';
        if (o.id === 'workbench' && me.char === 'milo' && !me.booster) return 'Hold E: build a booster (Invent)';
        return o.label ?? '';
      }
    }
  }

  private interact() {
    const t = this.target;
    const s = this.state!;
    const me = this.mePlayer!;
    if (!t) return;
    const now = this.hostNow();
    if (t.kind === 'npc') { this.hud.talkTo(t.npc); return; }
    if (t.kind === 'player') { this.hud.playerMenu(t.p); return; }
    if (t.kind === 'door') {
      if (me.char === 'milo' || me.keycard) { this.room.send({ a: 'door' }); audio.sfx('dock'); }
      else this.hud.toast('Locked. It wants a keycard, or someone who can talk to locks.');
      return;
    }
    const o = t.obj;
    if (o.sector) {
      const sid = o.sector;
      const sec = s.sectors[sid];
      if (sid === 'relay' && s.relayDown) { this.hud.toast('This console is dead until the relay core is repaired.'); return; }
      if (sec.sabotagedUntil > now) {
        const quick = me.char === 'milo';
        this.startChannel({ kind: 'repair', label: quick ? 'Repairing (fast)' : 'Repairing', dur: quick ? 1 : 6, hold: true, done: () => this.room.send({ a: 'repair', sector: sid }) });
        return;
      }
      if (sec.owner === me.id) { this.hud.toast(`You hold the ${SECTOR[sid].name}. It earns you Control every second.`); return; }
      const contested = !!sec.owner;
      this.startChannel({ kind: 'claim', label: contested ? 'Taking control' : 'Claiming', dur: contested ? 4.5 : 2, hold: true, done: () => this.room.send({ a: 'claim', sector: sid }) });
      return;
    }
    if (o.id === 'relaycore' && s.relayDown) {
      const quick = me.char === 'milo';
      this.startChannel({ kind: 'core', label: quick ? 'Re-seating the coupling' : 'Fumbling with the coupling', dur: quick ? 1.5 : 7, hold: true, done: () => this.room.send({ a: 'repair', core: true }) });
      return;
    }
    if (o.id === 'workbench' && me.char === 'milo' && !me.booster) {
      this.startChannel({ kind: 'invent', label: 'Inventing', dur: 3, hold: true, done: () => this.room.send({ a: 'invent' }) });
      return;
    }
    this.hud.useObject(o);
  }

  /** Ability keys 1–3. */
  useAbility(i: number) {
    const me = this.mePlayer;
    if (!me) return;
    const ab: AbilityId = CHARACTERS[me.char].abilities[i];
    const def = ABILITIES[ab];
    const now = this.hostNow();
    if ((me.cd[ab] ?? 0) > now) { this.hud.toast(`${def.name} is recharging.`); return; }
    const t = this.target;
    // A console counts even if someone is standing in front of it.
    const con = t?.kind === 'obj' && t.obj.sector ? t.obj : OBJECTS.find((o) => o.kind === 'console' && o.sector && nearObject(o, this.x, this.y));
    const atSector = con?.sector ? con.sector as SectorId : null;
    switch (ab) {
      case 'overpower':
      case 'sabotage': {
        if (!atSector) { this.hud.toast(`${def.name}: stand at a sector console someone else holds.`); return; }
        const sec = this.state!.sectors[atSector];
        if (!sec.owner || sec.owner === me.id) { this.hud.toast(`${def.name} needs a console someone else holds.`); return; }
        this.room.send({ a: 'ability', ability: ab, sector: atSector });
        audio.sfx(ab === 'overpower' ? 'boom' : 'glitch');
        return;
      }
      case 'repair': {
        if (atSector && this.state!.sectors[atSector].sabotagedUntil > now) { this.interact(); return; }
        if (t?.kind === 'obj' && t.obj.id === 'relaycore') { this.interact(); return; }
        this.hud.toast('Repair: stand at a sabotaged console or a broken system.');
        return;
      }
      case 'hack': {
        if (t?.kind === 'door') { this.interact(); return; }
        if (t?.kind === 'obj' && (t.obj.id === 'archive_terminal' || t.obj.id === 'cameras')) { this.hud.useObject(t.obj); return; }
        this.hud.toast('Hack: open the Restricted Archive door, or use Hack options when talking to people.');
        return;
      }
      case 'invent': {
        if (t?.kind === 'obj' && t.obj.id === 'workbench') { this.interact(); return; }
        this.hud.toast(me.booster ? 'Your booster is already running.' : 'Invent: go to the workbench in Engineering.');
        return;
      }
      case 'shield': case 'disguise':
        this.room.send({ a: 'ability', ability: ab });
        audio.sfx(ab === 'shield' ? 'chord' : 'whoosh');
        return;
      default:
        this.hud.toast(`${def.name}: ${def.howTo}`);
    }
  }

  // ---- render --------------------------------------------------------------

  draw(g: Ctx, w: number, h: number, t: number, dt: number) {
    this.update(dt);
    const s = this.state;
    if (!s) return;
    const mapW = MAP_W * TILE, mapH = MAP_H * TILE;
    // Camera: follow, clamp, and centre if the map is smaller than the view.
    const tx = w >= mapW ? (mapW - w) / 2 : Math.max(0, Math.min(mapW - w, this.x - w / 2));
    const ty = h >= mapH ? (mapH - h) / 2 : Math.max(0, Math.min(mapH - h, this.y - 12 - h / 2));
    this.camX += (tx - this.camX) * Math.min(1, dt * 10);
    this.camY += (ty - this.camY) * Math.min(1, dt * 10);
    const cx = Math.round(this.camX), cy = Math.round(this.camY);

    // Space backdrop, seen through the windows (parallax).
    const px0 = -Math.round(cx * 0.25) % 380, nebY = -Math.round(cy * 0.3) - 10;
    for (let x = px0 - 380; x < w; x += 760) g.drawImage(this.nebula, x, nebY);
    g.save(); g.translate(0, nebY); this.stars.draw(g, t, cx * 0.25, 0); g.restore();

    g.save();
    g.translate(-cx, -cy);
    g.drawImage(this.ship, 0, 0);
    const now = this.hostNow();
    const open = s.doorOpenUntil > now;
    drawArchiveDoor(g, open ? 1 : 0, t);

    // Y-sorted drawables
    const list: Drawable[] = [];
    const vis = (x: number, y: number) => x > cx - 60 && x < cx + w + 60 && y > cy - 40 && y < cy + h + 80;
    for (const o of OBJECTS) {
      if (!vis(o.x, o.y)) continue;
      const img = objSprite(o);
      const sx = Math.round(o.x - img.width / 2), sy = Math.round(o.y - img.height + (o.kind === 'table' ? 8 : 2));
      list.push({ y: o.kind === 'table' ? o.y - 14 : o.y, draw: (gg) => {
        gg.drawImage(img, sx, sy);
        const sec = o.sector ? s.sectors[o.sector] : null;
        const owner = sec?.owner ? s.players.find((p) => p.id === sec.owner) : null;
        drawObjLive(gg, o, sx, sy, t, owner ? CHARACTERS[owner.char].color : null, {
          sabotaged: !!sec && sec.sabotagedUntil > now,
          dead: (o.sector === 'relay' || o.id === 'relaycore') && s.relayDown,
        });
        if (sec && sec.fortifiedUntil > now) for (let i = 0; i < img.width; i += 3) rect(gg, sx + i, sy - 2 + Math.round(Math.sin(t * 4 + i) * 1), 1, 1, '#ffc46a');
      } });
    }
    const nt = this.npcTime();
    for (const n of NPCS) {
      const [nx, ny, face, mv] = npcPos(n, nt);
      if (!vis(nx, ny)) continue;
      const frame = mv ? Math.floor(t * 6) % 2 : 0;
      const img = npcSprite(n.id, frame);
      list.push({ y: ny, draw: (gg) => {
        const bob = n.id === 'whale' || n.id === 'bub' ? Math.round(Math.sin(t * 2 + n.home[0]) * 2) - 6 : (mv ? 0 : Math.round(Math.sin(t * 2.4 + n.home[1]) * 0.6));
        const shakeX = n.id === 'bell' && s.feed.length && now - s.feed[s.feed.length - 1].at < 2500 && s.feed[s.feed.length - 1].kind === 'alert' ? Math.round(Math.sin(t * 50)) : 0;
        if (n.id !== 'whale' && n.id !== 'bub') rect(gg, nx - img.width / 2 + 3, ny - 1, img.width - 6, 2, '#0a0a1a');
        gg.save();
        if (face < 0 && n.id !== 'e404') { gg.translate(Math.round(nx) * 2, 0); gg.scale(-1, 1); }
        gg.drawImage(img, Math.round(nx - img.width / 2) + shakeX, Math.round(ny - img.height + 1 + bob));
        gg.restore();
      } });
    }
    for (const p of s.players) {
      const mine = p.id === this.room.id;
      const smp = mine ? { x: this.x, y: this.y, d: this.dir, m: this.moving } : this.room.sampleOther(p.id);
      if (!smp || !vis(smp.x, smp.y)) continue;
      const look: Look = p.disguiseUntil > now ? 'crew' : p.char;
      const walkT = mine ? this.walkT : t;
      const frame = smp.m ? 1 + (Math.floor(walkT * 8) % 3) : 0;
      const seed = p.seat * 1.7;
      list.push({ y: smp.y, draw: (gg) => {
        const img = charSprite(look, smp.d, frame === 2 ? 0 : frame, p.alt);
        const sx = Math.round(smp.x - FOOT_X), sy = Math.round(smp.y - FOOT_Y);
        drawShadow(gg, look, Math.round(smp.x), Math.round(smp.y), t, seed);
        if (look !== 'crew') drawBehind(gg, look, smp.d, sx, sy, t, seed, p.alt);
        gg.drawImage(img, sx, sy);
        if (look !== 'crew') drawFront(gg, look, smp.d, sx, sy, t, seed, p.alt);
        if (p.shieldUntil > now) {
          for (let a = 0; a < Math.PI * 2; a += 0.2) { const k = a + t * 2; if (Math.sin(k * 3) > -0.2) rect(gg, smp.x + Math.cos(a) * 13, smp.y - 14 + Math.sin(a) * 18, 1, 1, '#ffc46a'); }
        }
      } });
    }
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.draw(g);
    g.restore();

    // Lighting: multiply the light map over the scene.
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.drawImage(this.light, cx, cy, w, h, 0, 0, w, h);
    g.restore();
    // Red pulse when tension is critical.
    if (s.tension >= 75) {
      g.save(); g.globalAlpha = 0.06 + 0.05 * Math.sin(t * 4); g.fillStyle = '#ff2a44'; g.fillRect(0, 0, w, h); g.restore();
    }

    this.hud.frame(cx, cy, t);
  }

  /** Screen position (art px) of a world point. */
  toScreen(x: number, y: number): [number, number] { return [x - Math.round(this.camX), y - Math.round(this.camY)]; }

  /** Where another player is (for labels). */
  playerPos(p: PlayerState) {
    if (p.id === this.room.id) return { x: this.x, y: this.y, c: this.channel ? [this.channel.kind, this.channel.t / this.channel.dur] as [string, number] : undefined };
    const smp = this.room.sampleOther(p.id);
    return smp ? { x: smp.x, y: smp.y, c: smp.c } : null;
  }

  chapterInfo() { return CHAPTERS[this.state?.chapter ?? 0]; }
  comboList() {
    const me = this.room.id;
    return (this.state?.alliances ?? []).filter((a) => (a.a === me || a.b === me) && a.combo && !a.used).map((a) => ({ partner: a.a === me ? a.b : a.a, combo: COMBOS[a.combo!] }));
  }
}

export { CW, CH };
