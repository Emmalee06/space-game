import { ABILITIES, CHARACTERS, COMBOS, type AbilityId } from '../content/characters';
import { CREATURES, NPC, TERMINAL_FOR, npcPos, type NpcDef, type NpcId } from '../content/npcs';
import { CHAPTERS, npcVariant } from '../content/scenario';
import { audio } from '../engine/audio';
import { glow, line, rect, type Ctx } from '../engine/paint';
import type { View } from '../engine/screen';
import { bakeNebula, Starfield } from '../art/sky';
import { R } from '../art/palette';
import { burst } from '../art/fx';
import { bakeLightMap, bakeShip, drawArchiveDoor, drawObjLive, objSprite } from '../art/ship';
import { drawCharacter, type Look } from '../art/chars';
import { drawLamp, drawMopTrail, drawNpc } from '../art/sprites';
import { AXIS_COLOR, drawChair, drawGuide, drawHologram, drawLockedDoor, drawWindowView, drawWorldDecor } from '../art/chamber';
import type { Room } from '../net/room';
import type { Alliance, Fx, GameState, Mood, PlayerState } from '../sim/types';
import {
  COUNCIL_SEATS, DOOR, MAP_H, MAP_W, OBJECTS, SECTOR, SPAWNS, TILE, dist, inCouncil, moveWithCollision, nearObject, roomAt,
  type ObjDef, type RoomDef, type SectorId,
} from '../world/map';
import { Hud } from '../ui/hud';

/**
 * The in-game client: your own movement (instant, local), everyone else's
 * (interpolated from the network), the camera, what you're standing next to,
 * and drawing the ship, including the council chamber scene.
 */

const SPEED = 86; // px per second
const POS_HZ = 12;
const T = (n: number) => n * TILE;

export type Target =
  | { kind: 'npc'; npc: NpcDef; x: number; y: number }
  | { kind: 'obj'; obj: ObjDef; x: number; y: number }
  | { kind: 'player'; p: PlayerState; x: number; y: number }
  | { kind: 'door'; door: string; x: number; y: number };

export interface Channel {
  kind: string; // claim | repair | pump | invent
  label: string;
  dur: number;
  t: number;
  hold: boolean; // cancelled when E is released
  done: () => void;
}

interface Drawable { y: number; draw: (g: Ctx) => void }

/** Where the council regulars stand in the chamber. */
export const CAST: Record<string, [number, number]> = {
  bread: [T(30) + 10, T(20) + 6],
  miso: [T(34) + 6, T(20) + 6],
  tank: [T(32), T(25) + 4],
  bell: [T(36), T(25) + 8],
};
/** Where the hologram stands (on the table). */
export const HOLO: [number, number] = [T(32), T(21) + 14];
/** Where Tank drives in from (the east passage). */
const TANK_FROM: [number, number] = [T(44), T(22)];
const CAST_IDS = new Set(['bread', 'miso', 'tank', 'bell']);

/** Which way each seat faces the table by default. */
const SEAT_DIR = [2, 1, 2, 1];

export class GameClient implements View {
  x = 0; y = 0; dir = 0; moving = false; walkT = 0;
  camX = 0; camY = 0;
  keys = new Set<string>();
  channel: Channel | null = null;
  target: Target | null = null;
  /** Input is blocked while a panel (dialogue, menus, chat, journal) is open. */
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
  private sitSent = false;
  private spawnedFor = '';
  private gatherFor = '';
  /** Your own progress through the council script (everyone reads at their own pace). */
  private reader = { key: '', idx: 0, at: [] as number[], sent: false };
  /** Your progress through the chamber's reactions after a vote. */
  private react = { key: '', idx: 0 };
  /** Called once you've read the reactions (the app then plays the cinematic). */
  onReacted: (() => void) | null = null;
  /** A cinematic is showing over the game: keys go to it. */
  cine = false;
  /** Seated (council) — the client glides to its chair. */
  private sitting = false;
  // NPC animation state
  private tankFace = 1;
  private tankTurnAt = -9;
  private still = new Map<string, number>();
  private mop: { x: number; y: number; at: number }[] = [];
  private lastMop = 0;
  private seenFx = 0;

  constructor(readonly room: Room, uiRoot: HTMLElement) {
    this.nebula = bakeNebula({ seed: 7, w: 760, h: 180, ramp: R.deep, base: R.space, scale: 0.008, coverage: 0.42, mask: (x, y) => 0.4 + 0.8 * (1 - Math.abs(y - 0.6)) * (0.6 + 0.4 * Math.sin(x * 5)) });
    this.stars = new Starfield(11, 120, 760, 180);
    this.hud = new Hud(this, uiRoot);
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
    window.addEventListener('blur', this.bl);
  }
  private kd = (e: KeyboardEvent) => this.onKey(e, true);
  private ku = (e: KeyboardEvent) => this.onKey(e, false);
  private bl = () => { this.keys.clear(); this.cancelChannel(); };

  /** Stop listening (before a replay builds a fresh client). */
  destroy() {
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
    window.removeEventListener('blur', this.bl);
    this.hud.destroy();
  }

  get state(): GameState | null { return this.room.state; }
  get mePlayer(): PlayerState | undefined { return this.state?.players.find((p) => p.id === this.room.id); }
  hostNow() { return this.room.hostNow(); }
  npcTime() { return this.state ? (this.hostNow() - this.state.epoch) / 1000 : 0; }

  /** Place the player at their spawn (start of a chapter). */
  placeAtSpawn() {
    const me = this.mePlayer;
    if (!me) return;
    const [x, y] = SPAWNS[me.seat % SPAWNS.length];
    this.x = x; this.y = y; this.dir = 0;
    this.placed = true;
    this.sitting = false;
    this.sitSent = false;
    this.seatTaken = -1;
    this.sendPos(true);
  }
  /** Latecomers are walked in by the ushers (teleported to their seat). */
  placeAtSeat() {
    const me = this.mePlayer;
    if (!me) return;
    const [x, y] = COUNCIL_SEATS[me.seat % COUNCIL_SEATS.length];
    this.x = x; this.y = y; this.dir = SEAT_DIR[me.seat % 4];
    this.seatTaken = me.seat;
    this.sitting = true;
    this.placed = true;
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
    if (this.cine) return; // a cinematic is on top
    if (this.hud.handleKey(k)) return; // panels get first pick
    if (k === 'c' && !this.frozen) { this.hud.onCall(); return; }
    if (this.frozen || this.state?.phase !== 'explore') return;
    if (k === 'e' || k === ' ') this.interact();
    else if (k === '1' || k === '2' || k === '3') this.useAbility(Number(k) - 1);
    else if (k === '4') this.hud.teamMenu();
  }

  /** A new gathering: you're standing, wherever you were. */
  private freshGather() {
    const s = this.state!;
    const key = `${s.epoch}:${s.chapter}`;
    if (this.gatherFor === key) return;
    this.gatherFor = key;
    if (!this.mePlayer?.seated) { this.sitSent = false; this.sitting = false; this.seatTaken = -1; }
  }

  /** Gather: skip the walk and be shown to your seat. */
  goToSeat() {
    const s = this.state, me = this.mePlayer;
    if (s?.phase !== 'gather' || !me) return;
    this.freshGather();
    if (this.sitSent) return;
    const [x, y] = COUNCIL_SEATS[me.seat % COUNCIL_SEATS.length];
    this.x = x + 0.5; this.y = y + 0.5;
    this.sitSent = true; this.sitting = true;
    this.sendPos(true);
    this.room.send({ a: 'sit' });
    audio.sfx('select');
  }

  /** Ready to call the council (explore). The council meets once everyone is. */
  toggleReady() {
    if (this.state?.phase !== 'explore') return;
    const me = this.mePlayer;
    this.room.send({ a: 'call', on: !(me && this.state.ready.includes(me.id)) });
    audio.sfx('select');
  }

  // ---- update --------------------------------------------------------------

  private update(dt: number) {
    const s = this.state;
    const me = this.mePlayer;
    if (!s || !me) return;
    // A new chapter: everyone starts at their spawn.
    const chapterKey = `${s.epoch}:${s.chapter}`;
    if (s.phase === 'explore' && this.spawnedFor !== chapterKey) { this.spawnedFor = chapterKey; this.placeAtSpawn(); }
    if (!this.placed) this.placeAtSpawn();
    const seatedPhase = s.phase === 'council' || s.phase === 'result';
    if (seatedPhase && this.seatTaken !== me.seat) this.placeAtSeat();
    if (s.phase === 'explore' && (this.sitting || this.seatTaken >= 0)) { this.sitting = false; this.seatTaken = -1; this.sitSent = false; }

    // Gathering: walk in, and you're shown to your seat.
    if (s.phase === 'gather') {
      this.freshGather();
      if (!this.sitSent && inCouncil(this.x, this.y)) { this.sitSent = true; this.room.send({ a: 'sit' }); audio.sfx('select'); }
      if (this.sitSent) this.sitting = true;
    }

    const canMove = (s.phase === 'explore' || (s.phase === 'gather' && !this.sitting)) && !this.frozen;
    let dx = 0, dy = 0;
    if (canMove) {
      if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= 1;
      if (this.keys.has('d') || this.keys.has('arrowright')) dx += 1;
      if (this.keys.has('w') || this.keys.has('arrowup')) dy -= 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) dy += 1;
    }
    if (this.sitting && s.phase === 'gather') {
      // Glide to the chair.
      const [sx, sy] = COUNCIL_SEATS[me.seat % 4];
      const d = dist(this.x, this.y, sx, sy);
      if (d > 1.5) {
        const k = Math.min(1, (SPEED * 1.2 * dt) / d);
        const ddx = (sx - this.x) * k, ddy = (sy - this.y) * k;
        this.x += ddx; this.y += ddy;
        this.dir = Math.abs(ddx) > Math.abs(ddy) ? (ddx < 0 ? 1 : 2) : ddy < 0 ? 3 : 0;
        this.moving = true;
        this.walkT += dt;
      } else { this.x = sx; this.y = sy; this.dir = SEAT_DIR[me.seat % 4]; this.moving = false; this.walkT = 0; }
    } else {
      this.moving = dx !== 0 || dy !== 0;
      if (this.moving) {
        const n = Math.hypot(dx, dy);
        [this.x, this.y] = moveWithCollision(this.x, this.y, (dx / n) * SPEED * dt, (dy / n) * SPEED * dt, this.openDoors(), this.lockedDoors());
        this.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
        this.walkT += dt;
        if (this.channel) this.cancelChannel();
      } else this.walkT = 0;
    }

    // Channels (hold-to-claim etc.)
    if (this.channel) {
      this.channel.t += dt;
      if (this.channel.hold && !this.keys.has('e') && !this.keys.has(' ')) this.cancelChannel();
      else if (this.channel.t >= this.channel.dur) { const c = this.channel; this.channel = null; c.done(); audio.sfx('confirm'); }
    }
    if (s.phase !== 'explore' && this.channel) this.cancelChannel();

    this.sendPos(false);
    this.target = s.phase === 'explore' && !this.frozen ? this.findTarget() : null;

    // Entering a room
    const r = roomAt(this.x, this.y);
    if (r && r !== this.lastRoom && !r.id.startsWith('corridor') && s.phase === 'explore') this.hud.roomTitle(r);
    if (r) this.lastRoom = r;
  }

  /** Doors open right now (for everyone). */
  openDoors(): Set<string> {
    const s = this.state, now = this.hostNow();
    return new Set(s ? Object.keys(s.doors).filter((k) => s.doors[k] > now) : []);
  }
  lockedDoors(): Set<string> { return new Set(this.state?.locks ?? []); }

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
    for (const n of CREATURES) {
      if (n.id === 'box' && npcVariant('box', s.chapter, s.world, s.flags) === 'gone') continue;
      const [nx, ny] = npcPos(n, nt);
      const d = dist(this.x, this.y, nx, ny);
      if (d < 28) consider({ kind: 'npc', npc: n, x: nx, y: ny }, d);
    }
    for (const o of OBJECTS) {
      if (!o.label) continue;
      if (nearObject(o, this.x, this.y)) consider({ kind: 'obj', obj: o, x: o.x, y: o.y - Math.max(10, o.ch) }, dist(this.x, this.y, o.x, o.y) * (o.kind === 'console' || o.kind === 'helm' ? 0.4 : 0.9));
    }
    for (const p of s.players) {
      if (p.id === this.room.id) continue;
      const smp = this.room.sampleOther(p.id);
      if (!smp) continue;
      const d = dist(this.x, this.y, smp.x, smp.y);
      if (d < 30) consider({ kind: 'player', p, x: smp.x, y: smp.y }, d + 4);
    }
    const open = this.openDoors();
    for (const id of ['archive', ...s.locks]) {
      if (open.has(id)) continue;
      const d0 = DOOR[id];
      const cx = (d0.x + 1) * TILE;
      for (const yy of [d0.y * TILE - 4, (d0.y + d0.h) * TILE + 6]) {
        const d = dist(this.x, this.y, cx, yy);
        if (d < 28) consider({ kind: 'door', door: id, x: cx, y: yy - 8 }, d);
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
      case 'player': return `${t.p.disguiseUntil > this.hostNow() ? 'Someone in grey' : t.p.name}`;
      case 'door': {
        if (me.char === 'mimi') return 'Hack the lock';
        if (me.keycard) return 'Swipe keycard';
        if (me.items.includes('pass')) return 'Show the forged pass';
        if (t.door === 'ta2') return me.char === 'vera' ? 'Intimidate the guard post' : 'Security zone: clearance only';
        if (t.door === 'am2') return 'Members only: pay the fee (3)';
        return 'Locked: Restricted Archive';
      }
      case 'obj': {
        const o = t.obj;
        if (o.sector) {
          const sec = s.sectors[o.sector];
          if (o.sector === 'relay' && s.pumpDown) return 'Dead console (the pump relay is down)';
          if (sec.sabotagedUntil > this.hostNow()) return `Hold E: repair ${SECTOR[o.sector].name}`;
          if (sec.owner === me.id) return `You hold the ${SECTOR[o.sector].name}`;
          return sec.owner ? `Hold E: take ${SECTOR[o.sector].name}` : `Hold E: claim ${SECTOR[o.sector].name}`;
        }
        if (o.id === 'relaycore' && s.pumpDown) return 'Hold E: repair the pump relay';
        if (o.id === 'workbench' && me.char === 'mimi' && !me.booster) return 'Hold E: build a booster (Invent)';
        if (TERMINAL_FOR[o.id]) return `Use the ${o.label}`;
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
      const canTry = me.char === 'mimi' || me.keycard || me.items.includes('pass') || (t.door === 'ta2' && me.char === 'vera') || (t.door === 'am2' && me.influence >= 3);
      if (canTry) { this.room.send({ a: 'door', door: t.door }); audio.sfx('dock'); }
      else this.hud.toast(t.door === 'archive' ? 'Locked. It wants a keycard, someone who can talk to locks, or Box to look the other way.'
        : t.door === 'ta2' ? 'Security zone. Clearance only: a keycard, a pass, or someone who can talk to locks.' : 'Members only. The fee is 3 Influence.');
      return;
    }
    const o = t.obj;
    if (o.sector) {
      const sid = o.sector;
      const sec = s.sectors[sid];
      if (sid === 'relay' && s.pumpDown) { this.hud.toast('This console is dead until the pump relay is repaired.'); return; }
      if (sec.sabotagedUntil > now) {
        const quick = me.char === 'mimi';
        this.startChannel({ kind: 'repair', label: quick ? 'Repairing (fast)' : 'Repairing', dur: quick ? 1 : 6, hold: true, done: () => this.room.send({ a: 'repair', sector: sid }) });
        return;
      }
      if (sec.owner === me.id) { this.hud.toast(`You hold the ${SECTOR[sid].name}. It earns you Influence every second.`); return; }
      const contested = !!sec.owner;
      this.startChannel({ kind: 'claim', label: contested ? 'Taking control' : 'Claiming', dur: contested ? 4.5 : 2, hold: true, done: () => this.room.send({ a: 'claim', sector: sid }) });
      return;
    }
    if (o.id === 'relaycore' && s.pumpDown) {
      const quick = me.char === 'mimi';
      this.startChannel({ kind: 'pump', label: quick ? 'Re-seating the coupling' : 'Fumbling with the coupling', dur: quick ? 1.5 : 7, hold: true, done: () => this.room.send({ a: 'repair', pump: true }) });
      return;
    }
    if (o.id === 'workbench' && me.char === 'mimi' && !me.booster) {
      this.startChannel({ kind: 'invent', label: 'Inventing', dur: 3, hold: true, done: () => this.room.send({ a: 'invent' }) });
      return;
    }
    const term = TERMINAL_FOR[o.id];
    if (term) { this.hud.talkTo(term); return; }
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
    const con = t?.kind === 'obj' && t.obj.sector ? t.obj : OBJECTS.find((o) => o.sector && nearObject(o, this.x, this.y));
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
        if (t?.kind === 'obj' && t.obj.id === 'lab') { this.interact(); return; }
        this.hud.toast('Repair: stand at a sabotaged console, the pump relay, or a failed project in the lab.');
        return;
      }
      case 'hack': {
        if (t?.kind === 'door') { this.interact(); return; }
        if (t?.kind === 'obj' && (t.obj.id === 'archive_terminal' || t.obj.id === 'cameras' || t.obj.id === 'lab')) { this.interact(); return; }
        this.hud.toast('Hack: open a locked door, the camera wall, or HACK options when talking to people.');
        return;
      }
      case 'invent': {
        if (t?.kind === 'obj' && (t.obj.id === 'workbench' || t.obj.id === 'lab')) { this.interact(); return; }
        this.hud.toast(me.booster ? 'Your booster is running. Start a research project at the lab.' : 'Invent: the workbench in Engineering, or a project at the Research terminal.');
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

  // ---- council scene helpers ---------------------------------------------------

  /** Where you are in the council script. */
  script(): { idx: number; len: number; done: boolean } | null {
    const s = this.state, m = s?.meeting;
    if (!s || !m || s.phase !== 'council') return null;
    const key = `${s.epoch}:${m.chapter}`;
    if (this.reader.key !== key) this.reader = { key, idx: 0, at: [this.hostNow()], sent: false };
    const done = m.heard.includes(this.room.id) || this.reader.idx >= m.script.length;
    return { idx: Math.min(this.reader.idx, m.script.length - 1), len: m.script.length, done };
  }
  /** Next line (click / E). Past the last line your ballot opens. */
  advanceScript(all = false) {
    const r = this.script(), m = this.state?.meeting;
    if (!r || !m || r.done) return;
    this.reader.idx = all ? m.script.length : this.reader.idx + 1;
    this.reader.at[this.reader.idx] = this.hostNow();
    if (this.reader.idx >= m.script.length && !this.reader.sent) { this.reader.sent = true; this.room.send({ a: 'heard' }); }
  }
  /** When script line i appeared for you (Infinity if not yet; 0 if long ago). */
  private lineAt(i: number) {
    const r = this.script();
    if (!r) return 0;
    if (r.done) return this.reader.at[i] ?? 0;
    return i <= this.reader.idx ? this.reader.at[i] ?? 0 : Infinity;
  }
  /** Your ballot is open once you've read the script. */
  ballotOpen() { return !!this.script()?.done; }

  /** Who is speaking right now in the chamber, and what they're saying. */
  speaker(): { who: string; text: string; npc: boolean; act?: string; at?: number } | null {
    const s = this.state, m = s?.meeting;
    const r = this.script();
    if (!s || !m || !r) return null;
    if (!r.done) {
      const l = m.script[r.idx];
      return { who: l.who, text: l.text, npc: true, act: l.act };
    }
    const st = m.statements[m.statements.length - 1];
    if (!st) return null;
    return { who: st.by, text: this.statementText(st.by, st.kind, st.opt, st.target, st.evidence), npc: false, at: st.at };
  }

  /** What the chamber says after a vote, one line per click. */
  reactions(): { who: string; text: string }[] {
    const s = this.state;
    if (!s || s.phase !== 'result') return [];
    const res = s.council[s.council.length - 1];
    if (!res) return [];
    const out = [{ who: res.react[0], text: res.react[1] }];
    if (res.accused) {
      const p = s.players.find((x) => x.id === res.accused!.id);
      out.push({ who: 'bread', text: res.accused.guilty ? `The evidence against ${p?.name} holds. Noted, and not forgotten.` : `Nothing sticks to ${p?.name}. The accusers should apologise.` });
    }
    return out;
  }
  reaction(): { who: string; text: string } | null {
    const s = this.state;
    if (!s || s.phase !== 'result') return null;
    const key = `${s.epoch}:${s.chapter}`;
    if (this.react.key !== key) this.react = { key, idx: 0 };
    return this.reactions()[this.react.idx] ?? null;
  }
  advanceReaction(all = false) {
    const list = this.reactions();
    if (!this.reaction() || this.react.idx >= list.length) return;
    this.react.idx = all ? list.length : this.react.idx + 1;
    if (this.react.idx >= list.length) this.onReacted?.();
  }

  statementText(by: string, kind: string, opt?: string, target?: string, evidence?: boolean) {
    const s = this.state!;
    const ch = CHAPTERS[s.chapter];
    const name = (id?: string) => s.players.find((p) => p.id === id)?.name ?? 'them';
    const o = ch.ballot.find((b) => b.id === opt);
    switch (kind) {
      case 'propose': return `I propose we ${o ? o.label.charAt(0).toLowerCase() + o.label.slice(1) : 'do something'}.`;
      case 'support': return o ? `I'm with ${name(target)}. ${o.label}.` : `I'm with ${name(target)}.`;
      case 'oppose': return `No. ${name(target)} is wrong about this.`;
      case 'accuse': return evidence ? `${name(target)} has been scheming. I have proof.` : `I think ${name(target)} has been scheming.`;
      case 'defend': return CHARACTERS[s.players.find((p) => p.id === by)?.char ?? 'vera'].id === 'nix' ? 'Me? I was in plain sight the whole time.' : "That isn't true, and you know it.";
      default: return '(Says nothing.)';
    }
  }

  /** Stage position of a speaker id (NPC cast or player). */
  stagePos(who: string): [number, number] | null {
    if (CAST[who]) return CAST[who];
    const p = this.state?.players.find((x) => x.id === who);
    return p ? COUNCIL_SEATS[p.seat % 4] : null;
  }

  private castPos(id: string, now: number): [number, number, number, boolean] | null {
    const s = this.state!;
    const m = s.meeting;
    if (!CAST_IDS.has(id)) return null;
    const inChamber = s.phase === 'council' || s.phase === 'result' || (s.phase === 'gather' && id !== 'tank');
    if (!inChamber) return null;
    const [cx, cy] = CAST[id];
    if (id === 'tank' && s.phase === 'council' && m) {
      // Tank arrives late, on cue.
      const k0 = m.script.findIndex((l) => l.who === 'tank' && l.act === 'enter');
      const arrive = this.lineAt(k0 >= 0 ? k0 : 0);
      const k = Math.min(1, Math.max(0, (now - arrive + 2200) / 2200));
      if (k <= 0) return [TANK_FROM[0], TANK_FROM[1], -1, false];
      const midX = cx + 40;
      if (k < 0.5) { const q = k / 0.5; return [TANK_FROM[0] + (midX - TANK_FROM[0]) * q, TANK_FROM[1] + (cy - TANK_FROM[1]) * q, -1, true]; }
      const q = (k - 0.5) / 0.5;
      return [midX + (cx - midX) * q, cy, -1, q < 1];
    }
    return [cx, cy, id === 'miso' ? -1 : 1, false];
  }

  // ---- render --------------------------------------------------------------

  draw(g: Ctx, w: number, h: number, t: number, dt: number) {
    this.update(dt);
    const s = this.state;
    if (!s) return;
    const now = this.hostNow();
    const chamber = s.phase === 'council' || s.phase === 'result' || (s.phase === 'gather' && this.sitting);
    const mapW = MAP_W * TILE, mapH = MAP_H * TILE;
    // Camera: follow, clamp, and centre if the map is smaller than the view.
    // With the ballot open (a panel on the right) the stage slides left.
    const ballot = s.phase === 'council' && this.ballotOpen();
    const fx0 = chamber ? T(32) + (ballot ? Math.min(120, Math.max(0, (w - 360) / 2)) : 0) : this.x, fy0 = chamber ? T(21) + 6 : this.y - 12;
    const tx = w >= mapW ? (mapW - w) / 2 : Math.max(0, Math.min(mapW - w, fx0 - w / 2));
    const ty = h >= mapH ? (mapH - h) / 2 : Math.max(0, Math.min(mapH - h, fy0 - h / 2));
    this.camX += (tx - this.camX) * Math.min(1, dt * (chamber ? 4 : 10));
    this.camY += (ty - this.camY) * Math.min(1, dt * (chamber ? 4 : 10));
    const cx = Math.round(this.camX), cy = Math.round(this.camY);

    // Space backdrop, seen through the windows (parallax).
    const px0 = -Math.round(cx * 0.25) % 380, nebY = -Math.round(cy * 0.3) - 10;
    for (let x = px0 - 380; x < w; x += 760) g.drawImage(this.nebula, x, nebY);
    g.save(); g.translate(0, nebY); this.stars.draw(g, t, cx * 0.25, 0); g.restore();
    drawWindowView(g, s.world, s.chapter, t, cx, cy, w);

    g.save();
    g.translate(-cx, -cy);
    g.drawImage(this.ship, 0, 0);
    const open = this.openDoors();
    drawArchiveDoor(g, open.has('archive') ? 1 : 0, t);
    for (const id of s.locks) if (!open.has(id)) drawLockedDoor(g, id, id === 'ta2' ? 'military' : 'corporate', t);
    drawWorldDecor(g, s.world, s.chapter, t);
    this.trackMop(now);
    drawMopTrail(g, this.mop, now);
    for (const lx of [T(47), T(51), T(56), T(60)]) drawLamp(g, lx, T(9) + 12, t, !(s.world.military >= 3 && lx > T(55)));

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
        const hidden = owner && owner.disguiseUntil > now;
        drawObjLive(gg, o, sx, sy, t, owner && !hidden ? CHARACTERS[owner.char].color : owner ? '#9aa8e0' : null, {
          sabotaged: !!sec && sec.sabotagedUntil > now,
          dead: (o.sector === 'relay' || o.id === 'relaycore') && s.pumpDown,
        });
        if (sec && sec.fortifiedUntil > now) for (let i = 0; i < img.width; i += 3) rect(gg, sx + i, sy - 2 + Math.round(Math.sin(t * 4 + i) * 1), 1, 1, '#ffc46a');
        if (o.id === 'table') this.drawTableTop(gg, t, now);
        if (o.id === 'lab') this.drawProjects(gg, sx, sy, t, now);
      } });
    }

    // NPCs
    const nt = this.npcTime();
    for (const n of CREATURES) {
      const staged = this.castPos(n.id, now);
      const [nx, ny, face, mv] = staged ?? npcPos(n, nt);
      if (!vis(nx, ny)) continue;
      const variant = npcVariant(n.id, s.chapter, s.world, s.flags);
      if (n.id === 'box' && variant === 'gone') continue;
      if (mv) this.still.set(n.id, t);
      let turn: number | undefined;
      if (n.id === 'tank') {
        if (face !== this.tankFace) { this.tankFace = face; this.tankTurnAt = t; }
        const k = (t - this.tankTurnAt) / 0.9;
        if (k >= 0 && k < 1) turn = k;
      }
      const grow = s.phase === 'explore' ? Math.min(1, (now - s.phaseStart) / 90_000) : 1;
      const talking = this.speaker();
      const hl = !!talking && talking.npc && talking.who === n.id;
      list.push({ y: ny, draw: (gg) => {
        drawNpc(gg, n.id as NpcId, nx, ny, { t, moving: mv, face, variant, turn, grow, still: t - (this.still.get(n.id) ?? 0), highlight: hl || (this.target?.kind === 'npc' && this.target.npc.id === n.id) });
      } });
    }

    // Seats in the chamber.
    if (chamber || s.phase === 'gather') {
      for (const p of s.players) {
        const [sx, sy] = COUNCIL_SEATS[p.seat % 4];
        const col = CHARACTERS[p.char].color;
        const d = SEAT_DIR[p.seat % 4];
        list.push({ y: sy - 1, draw: (gg) => drawChair(gg, sx, sy, d, col, false) });
        list.push({ y: sy + 1, draw: (gg) => drawChair(gg, sx, sy, d, col, true) });
        if (s.phase === 'gather' && !p.seated) {
          const k = 0.5 + 0.5 * Math.sin(t * 4 + p.seat);
          list.push({ y: sy - 2, draw: (gg) => glow(gg, sx, sy - 3, 2, 10 + k * 3, col, 0.35, 0.5) });
        }
      }
    }

    // Players
    const spk = this.speaker();
    const fxs = s.fx;
    for (const p of s.players) {
      const mine = p.id === this.room.id;
      const seated = chamber || (s.phase === 'gather' && p.seated && (!mine || this.sitting));
      let smp = mine ? { x: this.x, y: this.y, d: this.dir, m: this.moving } : this.room.sampleOther(p.id);
      if (seated && !(mine && this.moving)) {
        const [sx, sy] = COUNCIL_SEATS[p.seat % 4];
        if (!mine || chamber) smp = { x: sx, y: sy, d: SEAT_DIR[p.seat % 4], m: false };
      }
      if (!smp || !vis(smp.x, smp.y)) continue;
      const pos = smp;
      const look: Look = p.char;
      const walkT = mine ? this.walkT : t;
      const sitNow = seated && !pos.m;
      const frame = sitNow ? 5 : pos.m ? 1 + (Math.floor(walkT * 8) % 4) : 0;
      // Turn to whoever is speaking.
      let dir = pos.d;
      if (sitNow && spk) {
        const sp = this.stagePos(spk.who);
        if (sp && spk.who !== p.id) dir = sp[0] < pos.x - 4 ? 1 : sp[0] > pos.x + 4 ? 2 : dir;
      }
      const ab = latestFx(fxs, (f) => f.a === p.id && f.kind.startsWith('ab:'), now, 2600);
      const talking = !!spk && !spk.npc && spk.who === p.id;
      const mood: Mood = now - p.moodAt < 9000 ? p.mood : 'neutral';
      const reach = look === 'mimi' ? this.reachFor(pos.x, pos.y, p, sitNow) : null;
      list.push({ y: pos.y, draw: (gg) => {
        drawCharacter(gg, look, pos.x, pos.y, {
          dir, frame, t, seed: p.seat * 1.7,
          ability: ab ? { id: ab.kind.slice(3) as AbilityId, age: (now - ab.at) / 1000 } : null,
          mood, talking, reach, disguised: p.disguiseUntil > now,
        });
        if (p.shieldUntil > now) {
          for (let a = 0; a < Math.PI * 2; a += 0.2) { const k = a + t * 2; if (Math.sin(k * 3) > -0.2) rect(gg, pos.x + Math.cos(a) * 13, pos.y - 16 + Math.sin(a) * 20, 1, 1, '#ffc46a'); }
        }
        if (p.exposed && chamber) { if (Math.sin(t * 3) > 0) rect(gg, pos.x - 1, pos.y - 50, 2, 4, '#ff4a5a'); }
      } });
    }
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.draw(g);

    this.drawFx(g, s, now, t);

    // Gather guidance: an arrow toward the chamber.
    if (s.phase === 'gather' && !inCouncil(this.x, this.y)) drawGuide(g, this.x, this.y, T(32), T(22), t, '#ffd27a');
    g.restore();

    // Lighting: multiply the light map over the scene.
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.drawImage(this.light, cx, cy, w, h, 0, 0, w, h);
    g.restore();

    if (chamber) this.drawChamberFrame(g, w, h, cx, cy, t);
    // Red pulse when tension is critical.
    if (s.tension >= 75 && !chamber) {
      g.save(); g.globalAlpha = 0.06 + 0.05 * Math.sin(t * 4); g.fillStyle = '#ff2a44'; g.fillRect(0, 0, w, h); g.restore();
    }
    this.hud.frame(cx, cy, t);
  }

  /** The hologram and papers on the council table. */
  private drawTableTop(g: Ctx, t: number, now: number) {
    const s = this.state!;
    const m = s.meeting;
    const ch = CHAPTERS[s.chapter];
    let k = 0.25 + 0.1 * Math.sin(t * 2);
    let tint: string | null = null;
    if (s.phase === 'council' && m) {
      const holoAt = m.script.findIndex((l) => l.act === 'holo');
      const at = holoAt >= 0 ? this.lineAt(holoAt) : this.ballotOpen() ? 0 : Infinity;
      k = now >= at ? Math.min(1, 0.3 + (now - at) / 900) : 0.3;
    } else if (s.phase === 'result') {
      k = 1;
      const res = s.council[s.council.length - 1];
      const win = res?.winner ? ch.ballot.find((b) => b.id === res.winner) : null;
      if (win) {
        const ax = Object.entries(win.axis).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0];
        tint = ax ? AXIS_COLOR[ax] : null;
      } else tint = AXIS_COLOR.divided;
    } else if (s.phase === 'explore') k = 0.6;
    drawHologram(g, HOLO[0], HOLO[1], t, ch.holo, k, tint, s.world);
    // Bread's papers after his line.
    if (s.phase === 'council' && m) {
      const pi = m.script.findIndex((l) => l.act === 'paper' || l.act === 'letters');
      if (pi >= 0 && now >= this.lineAt(pi)) {
        for (let i = 0; i < 3; i++) rect(g, HOLO[0] - 26 + i * 5, HOLO[1] + 2 - i, 8, 5, i % 2 ? '#e8e0d0' : '#f8f0e0');
        if (m.script.some((l, j) => l.act === 'letters' && now >= this.lineAt(j))) for (let i = 0; i < 4; i++) rect(g, HOLO[0] + 16 + i * 3, HOLO[1] + 1 - i, 7, 5, ['#f0d8a8', '#e8c8f0', '#c8e8f0', '#f8f0e0'][i]);
      }
    }
  }

  /** Research projects ticking on the lab terminal. */
  private drawProjects(g: Ctx, sx: number, sy: number, t: number, now: number) {
    const s = this.state!;
    const running = s.projects.filter((p) => p.state === 'running');
    running.forEach((p, i) => {
      const k = Math.min(1, (now - p.start) / Math.max(1, p.done - p.start));
      const owner = s.players.find((x) => x.id === p.owner);
      rect(g, sx - 2, sy - 6 - i * 4, 28, 3, '#1a1e36');
      rect(g, sx - 1, sy - 5 - i * 4, Math.round(26 * k), 1, owner ? CHARACTERS[owner.char].colorHi : '#8cf0c8');
    });
    if (s.projects.some((p) => p.state === 'failed') && Math.sin(t * 6) > 0) rect(g, sx + 18, sy + 2, 3, 3, '#ff4a5a');
  }

  /** Mimi's hands reach for whatever he's working on. */
  private reachFor(x: number, y: number, p: PlayerState, seated: boolean): [number, number] | null {
    if (seated) { return [HOLO[0] - x, HOLO[1] - 6 - y]; }
    if (p.id === this.room.id && this.channel) {
      const o = OBJECTS.find((q) => q.label && nearObject(q, x, y));
      if (o) return [o.x - x, o.y - Math.max(8, o.ch) - y];
    }
    if (p.id === this.room.id && this.target && this.target.kind !== 'player') return [this.target.x - x, this.target.y - y];
    const o = OBJECTS.find((q) => (q.kind === 'console' || q.kind === 'terminal' || q.kind === 'helm' || q.kind === 'workbench' || q.kind === 'relaycore') && nearObject(q, x, y, -6));
    return o ? [o.x - x, o.y - Math.max(8, o.ch) - y] : null;
  }

  private trackMop(now: number) {
    if (now - this.lastMop < 120) return;
    this.lastMop = now;
    const [x, y, , mv] = npcPos(NPC.mop, this.npcTime());
    if (mv) {
      for (let i = -3; i <= 3; i++) this.mop.push({ x: x + i * 2, y: y + 1, at: now });
    }
    while (this.mop.length > 260) this.mop.shift();
  }

  /** Short animations for what just happened. */
  private drawFx(g: Ctx, s: GameState, now: number, t: number) {
    const where = (id: string): [number, number] | null => {
      if (CAST[id]) return CAST[id];
      const p = s.players.find((x) => x.id === id);
      if (!p) return null;
      if (s.phase === 'council' || s.phase === 'result') return COUNCIL_SEATS[p.seat % 4];
      if (id === this.room.id) return [this.x, this.y];
      const smp = this.room.sampleOther(id);
      return smp ? [smp.x, smp.y] : null;
    };
    for (const f of s.fx) {
      const age = (now - f.at) / 1000;
      if (age < 0 || age > 3) continue;
      if (f.id > this.seenFx) { this.seenFx = f.id; this.fxSound(f); }
      const a = where(f.a);
      const b = f.b ? where(f.b) : null;
      if (f.kind.startsWith('combo:')) {
        if (a && b) {
          const def = COMBOS[f.kind.slice(6) as keyof typeof COMBOS];
          const ca = CHARACTERS[s.players.find((p) => p.id === f.a)!.char].colorHi;
          const cb = CHARACTERS[s.players.find((p) => p.id === f.b)!.char].colorHi;
          if (age < 2) line(g, a[0], a[1] - 18, b[0], b[1] - 18, Math.floor(t * 10) % 2 ? ca : cb, 2, Math.floor(t * 20));
          const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - 20;
          burst(g, mx, my, age, f.id, 1.1, def?.id === 'war_machine' ? R.warm : def?.id === 'ghost_network' || def?.id === 'inside_job' ? R.violet : R.cyan);
          for (let r = 0; r < 3; r++) { const rr = (age * 40 + r * 8) % 40; glow(g, mx, my, rr, rr + 2, r % 2 ? ca : cb, 0.3 * (1 - age / 3), 0.6); }
        }
        continue;
      }
      if (!a) continue;
      switch (f.kind) {
        case 'ally':
          if (b && age < 2.5) {
            for (let i = 0; i < 6; i++) {
              const k = (age * 0.8 + i / 6) % 1;
              const x = a[0] + (b[0] - a[0]) * k, y = a[1] - 24 + (b[1] - a[1]) * k - Math.sin(k * Math.PI) * 14;
              rect(g, x - 1, y, 3, 1, '#ff8ac8'); rect(g, x, y - 1, 1, 3, '#ff8ac8');
            }
          }
          break;
        case 'repair': case 'invent': case 'project_done':
          for (let i = 0; i < 8; i++) {
            const ang = i * 0.785 + age * 3, r = 6 + age * 14;
            if (age < 1.6) rect(g, a[0] + Math.cos(ang) * r, a[1] - 18 + Math.sin(ang) * r * 0.6, 2, 2, i % 2 ? '#ffd27a' : '#8cf0c8');
          }
          break;
        case 'door': case 'box_away':
          if (age < 1.2) for (let i = 0; i < 6; i++) rect(g, a[0] - 8 + ((i * 5 + age * 30) % 16), a[1] - 30 + i * 3, 1, 1, '#5ee8f0');
          break;
        case 'shield_ally':
          if (b && age < 1.5) line(g, a[0], a[1] - 18, b[0], b[1] - 18, '#ffc46a', 3, Math.floor(t * 16));
          break;
        case 'expose':
          if (age < 3) { glow(g, a[0], a[1] - 18, 4, 22, '#ff4a5a', 0.45 * (1 - age / 3)); }
          break;
        case 'bell': {
          const bp = where('bell') ?? [T(36), T(25) + 8];
          const [bx, by] = npcPos(NPC.bell, this.npcTime());
          const x = CAST.bell && (s.phase === 'gather' || s.phase === 'council') ? bp[0] : bx, y = CAST.bell && (s.phase === 'gather' || s.phase === 'council') ? bp[1] : by;
          for (let r = 0; r < 3; r++) { const rr = (age * 50 + r * 12) % 48; glow(g, x, y - 14, rr, rr + 1.5, '#ffd27a', 0.4 * (1 - rr / 48), 0.7); }
          break;
        }
      }
    }
  }

  private fxSound(f: Fx) {
    if (f.kind === 'bell') audio.sfx('alarm');
    else if (f.kind.startsWith('combo:')) audio.sfx('reveal');
    else if (f.kind === 'expose') audio.sfx('boom');
    else if (f.kind === 'ally') audio.sfx('chord');
  }

  /** Letterbox and spotlight: the chamber becomes a stage. */
  private drawChamberFrame(g: Ctx, w: number, h: number, cx: number, cy: number, t: number) {
    const rx0 = T(21) - cx, ry0 = T(18) - cy, rx1 = T(43) - cx, ry1 = T(26) - cy;
    g.save();
    g.fillStyle = 'rgba(5,4,12,0.72)';
    g.fillRect(0, 0, w, Math.max(0, ry0 - 26));
    g.fillRect(0, ry1 + 4, w, h);
    g.fillRect(0, 0, Math.max(0, rx0 - 4), h);
    g.fillRect(rx1 + 4, 0, w, h);
    g.restore();
    const bar = Math.round(h * 0.08);
    rect(g, 0, 0, w, bar, '#05040c');
    rect(g, 0, h - bar, w, bar, '#05040c');
    void t;
  }

  /** Screen position (art px) of a world point. */
  toScreen(x: number, y: number): [number, number] { return [x - Math.round(this.camX), y - Math.round(this.camY)]; }

  /** Where a player is drawn (for labels). */
  playerPos(p: PlayerState) {
    const s = this.state;
    if (s && (s.phase === 'council' || s.phase === 'result')) { const [x, y] = COUNCIL_SEATS[p.seat % 4]; return { x, y: y + 5, c: undefined }; }
    if (p.id === this.room.id) return { x: this.x, y: this.y, c: this.channel ? [this.channel.kind, this.channel.t / this.channel.dur] as [string, number] : undefined };
    const smp = this.room.sampleOther(p.id);
    return smp ? { x: smp.x, y: smp.y, c: smp.c } : null;
  }

  chapterInfo() { return CHAPTERS[this.state?.chapter ?? 0]; }

  /** Your alliances, with what's possible on each. */
  deals(): { al: Alliance; partner: string; canCombo: boolean; canRenege: boolean }[] {
    const me = this.room.id;
    return (this.state?.alliances ?? []).filter((a) => a.a === me || a.b === me).map((al) => ({
      al, partner: al.a === me ? al.b : al.a,
      canCombo: !!al.combo && !al.used,
      canRenege: al.used && !al.settled && al.pot > 0,
    }));
  }
}

function latestFx(list: Fx[], pred: (f: Fx) => boolean, now: number, maxAge: number): Fx | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i];
    if (now - f.at > maxAge) continue;
    if (pred(f)) return f;
  }
  return null;
}
